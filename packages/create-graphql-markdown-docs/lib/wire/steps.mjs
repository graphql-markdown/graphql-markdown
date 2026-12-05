import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

import * as prompts from "@clack/prompts";

import { FRAMEWORK_ALIASES, WIRE_FRAMEWORKS } from "../frameworks/index.mjs";
import { normalizeOutput, suggestLinkRoot } from "../frameworks/links.mjs";
import {
  DOCS_URL,
  fail,
  failureNote,
  resolvePackageManager,
  unlessCancelled,
  validateSchemaSource,
} from "../helpers.mjs";
import { migratedLoaderSettings, readSourceOrFail } from "../migrate/apply.mjs";
import {
  detectSources,
  formatMigration,
  parseFromFlag,
  runCodeWarning,
  sourceLabel,
} from "../migrate/index.mjs";
import { reportTelemetry } from "../telemetry.mjs";
import { detectLoader, isRemoteSchemaSource } from "../schema.mjs";
import { addDevCommand, addDevDependencies } from "../tasks.mjs";
import { detectFrameworks, toSchemaRef } from "../target.mjs";
import { requiredPackages } from "./deps.mjs";
import {
  applyWirePlan,
  DEFAULT_SCRIPT_NAME,
  formatWirePlan,
  inspectProject,
  planWire,
  validateOutput,
} from "./plan.mjs";

const labelOf = (id) => WIRE_FRAMEWORKS[id].label;

/** Whether wire mode has dependencies to add: a package.json and packages not yet listed. */
const needsInstall = (ctx) => {
  return Boolean(ctx.project.packageJson) && ctx.packages.length > 0;
};

/** The single detected tool, once the user confirms importing it; else undefined. */
async function confirmDetectedSource(ctx) {
  const found = detectSources(ctx.projectDir, ctx.project.packageJson);
  if (found.length > 1) {
    prompts.log.info(
      `Detected ${found.map(sourceLabel).join(", ")} — rerun with --from <tool> to import settings.`,
    );
    return undefined;
  }
  if (found.length !== 1) return undefined;
  const [tool] = found;
  const label = sourceLabel(tool);
  if (runCodeWarning(tool)) {
    // Never offer to run a detected config file: it may not be trusted.
    prompts.log.info(
      `${label} detected — rerun with --from ${tool} to import its settings.`,
    );
    return undefined;
  }
  const answer = unlessCancelled(
    await prompts.confirm({
      message: `Import the schema settings from ${label}?`,
      initialValue: true,
    }),
  );
  return answer ? { tool } : undefined;
}

/** The tool to read: --from, or a detected one the user confirms. */
async function requestedSource(ctx) {
  const { args } = ctx;
  if (args.from) {
    try {
      return parseFromFlag(args.from);
    } catch (error) {
      fail(error.message);
    }
  }
  if (args.yes || args.schema) return undefined;
  return confirmDetectedSource(ctx);
}

/** Reads the other docs generator's config named by --from (or the one detected and confirmed). */
async function resolveSource(ctx) {
  const { args, projectDir } = ctx;
  const request = await requestedSource(ctx);
  if (!request) return;
  ctx.source = await readSourceOrFail(
    request.tool,
    projectDir,
    request.configPath,
    args,
  );
}

/** Flags that --yes needs because their value cannot be guessed. */
function missingFlags({ args, source, detected }) {
  return [
    !args.schema && !source && "--schema",
    !args.output && "--output",
    !args.framework && detected.length !== 1 && "--framework",
  ].filter(Boolean);
}

/** Hint about detected frameworks for the missing-flags error. */
function detectedHint(detected) {
  if (detected.length > 1) {
    return ` Detected: ${detected.map(labelOf).join(", ")}.`;
  }
  return detected.length === 0
    ? " Use --framework generic for an unlisted framework."
    : "";
}

/** With --yes, everything that cannot be guessed must be passed as a flag. */
function preflight(ctx) {
  if (!ctx.args.yes) return;
  const missing = missingFlags(ctx);
  if (missing.length === 0) return;
  fail(
    `Missing required options to add GraphQL-Markdown without prompts: ${missing.join(", ")}.${detectedHint(ctx.detected)}`,
  );
}

function frameworkOptions(ids) {
  return ids.map((id) => ({
    value: id,
    label: WIRE_FRAMEWORKS[id].label,
    hint: WIRE_FRAMEWORKS[id].hint,
  }));
}

async function resolveWireFramework(ctx) {
  const { args, detected } = ctx;
  const requested = args.framework || undefined;
  if (requested) {
    const aliases = FRAMEWORK_ALIASES.wire;
    if (Object.hasOwn(aliases, requested)) return aliases[requested];
    if (!Object.hasOwn(WIRE_FRAMEWORKS, requested)) {
      fail(
        `Invalid --framework "${requested}" — expected one of: ${Object.keys(WIRE_FRAMEWORKS).join(", ")}.`,
      );
    }
    return requested;
  }
  if (detected.length === 1 && args.yes) {
    prompts.log.info(`Detected ${labelOf(detected[0])}`);
    return detected[0];
  }
  const all = Object.keys(WIRE_FRAMEWORKS);
  const select = (options, initialValue) =>
    prompts.select({
      message: "Which framework does this project use?",
      options,
      initialValue,
    });
  if (detected.length === 1) {
    return unlessCancelled(await select(frameworkOptions(all), detected[0]));
  }
  if (detected.length > 1) {
    return unlessCancelled(await select(frameworkOptions(detected)));
  }
  return unlessCancelled(await select(frameworkOptions(all), "generic"));
}

/** The loader shared by every schema source of a migrated tool; fails when they differ. */
function singleLoader({ label, schema }) {
  const loaders = schema.map((entry) => detectLoader(entry));
  const kinds = [...new Set(loaders.map((loader) => loader.id))];
  if (kinds.length > 1) {
    fail(
      `${label} lists schema sources of different kinds (${kinds.join(", ")}) — pass --schema with one of them.`,
    );
  }
  return loaders[0];
}

/** Warns about imported local schema files that do not exist (globs are not checked). */
function warnMissingSchemaFiles({ source, projectDir }) {
  for (const entry of source.schema) {
    if (isRemoteSchemaSource(entry) || /[*?[{]/.test(entry)) continue;
    if (!fs.existsSync(path.resolve(projectDir, entry))) {
      prompts.log.warn(
        `${source.label} schema file not found: ${entry} — check it before generating the docs.`,
      );
    }
  }
}

async function resolveWireSchema(ctx) {
  const { args, projectDir } = ctx;
  let source = args.schema?.trim();
  if (!source && ctx.source) {
    const list = ctx.source.schema;
    ctx.schemaRef = list.length === 1 ? list[0] : list;
    ctx.loader = singleLoader(ctx.source);
    warnMissingSchemaFiles(ctx);
    applySourceSettings(ctx);
    return;
  }
  if (source) {
    const problem = validateSchemaSource(source);
    if (problem) fail(problem);
  } else {
    source = unlessCancelled(
      await prompts.text({
        message: "Schema source (path, glob or URL)",
        validate: validateSchemaSource,
      }),
    ).trim();
  }
  ctx.schemaRef = toSchemaRef(source, projectDir);
  ctx.loader = detectLoader(source);
  applySourceSettings(ctx);
}

/** Merges the migrated loader options and headers into ctx.loader (an explicit --schema replaces the source, so nothing is imported). */
function applySourceSettings(ctx) {
  const { options, headers, envVars, warnings } = migratedLoaderSettings(
    ctx.source,
    ctx.loader,
    { schemaOverride: Boolean(ctx.args.schema?.trim()) },
  );
  for (const warning of warnings) prompts.log.warn(warning);
  if (options) {
    ctx.loader = {
      ...ctx.loader,
      options: { ...ctx.loader.options, ...options },
    };
  }
  if (headers) ctx.loaderHeaders = headers;
  if (envVars.length > 0) ctx.envVars = envVars;
}

async function resolveWireOutput(ctx) {
  const { args, projectDir, descriptor } = ctx;
  let output = args.output;
  if (output === undefined) {
    const used = ctx.source?.outputHint
      ? `${ctx.source.label} used ${ctx.source.outputHint}`
      : "";
    const detail = [descriptor.outputHint, used].filter(Boolean).join(" — ");
    const hint = detail ? ` (${detail})` : "";
    output = unlessCancelled(
      await prompts.text({
        message: `Output folder for the generated docs${hint}`,
        validate: (value) => validateOutput(projectDir, value).error,
      }),
    );
  }
  const { error, warning } = validateOutput(projectDir, output);
  if (error) fail(error);
  if (warning) prompts.log.warn(warning);
  ctx.output = output.trim();
}

async function resolveSiteBase(ctx) {
  const { args } = ctx;
  if (args["site-base"] !== undefined) return args["site-base"];
  if (args.yes) return "/";
  const answer = unlessCancelled(
    await prompts.text({
      message: "Base path the site is served from",
      placeholder: "/",
      defaultValue: "/",
    }),
  );
  return answer.trim() || "/";
}

async function resolveLinkRoot(ctx) {
  const { args } = ctx;
  if (args["link-root"] !== undefined) {
    return args["link-root"].trim() || null;
  }
  const suggestion = suggestLinkRoot(ctx.descriptor, ctx.output, {
    siteBase: ctx.siteBase,
  });
  if (args.yes) return suggestion;
  const answer = unlessCancelled(
    await prompts.text({
      message: "Link root (route of the generated docs, blank for none)",
      initialValue: suggestion,
    }),
  );
  return answer.trim() || null;
}

async function resolveWireLinks(ctx) {
  const { links } = ctx.descriptor;
  if (links === "relative") return;
  if (links === "absolute") ctx.siteBase = await resolveSiteBase(ctx);
  ctx.linkRoot = await resolveLinkRoot(ctx);
}

/** Warns when the requested formatter cannot be found yet. */
function checkFormatter(ctx) {
  const name = ctx.args.formatter;
  if (!name) return;
  if (name.startsWith(".") || name.startsWith("/")) {
    if (!fs.existsSync(path.resolve(ctx.projectDir, name))) {
      prompts.log.warn(`${name} does not exist.`);
    }
    return;
  }
  try {
    createRequire(path.join(ctx.projectDir, "package.json")).resolve(name);
  } catch {
    prompts.log.warn(`${name} is not installed in the project yet.`);
  }
}

/** Works out the packages wire mode needs and warns when --install has no package.json to use. */
function planDependencies(ctx) {
  const { args, project, descriptor, loader } = ctx;
  ctx.packages = requiredPackages({
    descriptor,
    loader,
    formatter: args.formatter,
    packageJson: project.packageJson,
  });
  if (args.install && !project.packageJson) {
    prompts.log.warn(
      "--install ignored: there is no package.json — run the generator with npx instead.",
    );
  }
}

async function writePlan(ctx) {
  await reportTelemetry(ctx);
  const { args, projectDir, project, descriptor } = ctx;
  const plan = planWire(
    {
      descriptor,
      schema: ctx.schemaRef,
      loader: ctx.loader,
      output: ctx.output,
      linkRoot: ctx.linkRoot,
      siteBase: ctx.siteBase,
      formatter: args.formatter,
      headers: ctx.loaderHeaders,
    },
    project,
    { scriptName: ctx.scriptName },
  );
  ctx.plan = plan;
  checkFormatter(ctx);
  planDependencies(ctx);
  if (args["dry-run"]) {
    prompts.note(formatWirePlan(plan), "Dry run — nothing written");
    return;
  }
  for (const file of applyWirePlan(projectDir, plan, project)) {
    prompts.log.success(`Wrote ${file}`);
  }
  for (const warning of plan.warnings) prompts.log.warn(warning);
  if (plan.mergeBlock) {
    prompts.note(plan.mergeBlock, "Merge into your existing GraphQL config");
  }
}

/** Ordered steps that add GraphQL-Markdown to an existing project. */
export const WIRE_STEPS = [
  {
    id: "inspect",
    title: "Inspect project",
    async run(ctx) {
      ctx.project = inspectProject(ctx.projectDir);
      ctx.detected = detectFrameworks(ctx.project.packageJson);
      ctx.scriptName = ctx.args.script || DEFAULT_SCRIPT_NAME;
      await resolveSource(ctx);
      preflight(ctx);
    },
  },
  {
    id: "framework",
    title: "Choose framework",
    async run(ctx) {
      ctx.framework = await resolveWireFramework(ctx);
      ctx.descriptor = WIRE_FRAMEWORKS[ctx.framework];
    },
  },
  { id: "schema", title: "Choose schema", run: resolveWireSchema },
  { id: "output", title: "Choose output folder", run: resolveWireOutput },
  { id: "links", title: "Configure links", run: resolveWireLinks },
  { id: "write", title: "Write configuration", run: writePlan },
  {
    id: "packageManager",
    title: "Choose package manager",
    when: (ctx) =>
      Boolean(ctx.project.packageJson) &&
      (!ctx.args["dry-run"] || ctx.packages.length > 0),
    async run(ctx) {
      ctx.packageManager = await resolvePackageManager(
        ctx.args,
        ctx.projectDir,
      );
    },
  },
  {
    id: "install",
    title: "Install dev dependencies",
    optional: true,
    when: (ctx) =>
      Boolean(ctx.args.install) && !ctx.args["dry-run"] && needsInstall(ctx),
    run: (ctx) =>
      addDevDependencies(
        ctx.packageManager,
        ctx.projectDir,
        ctx.packages,
        addDevOptions(ctx),
      ),
    catchUp: (ctx) =>
      needsInstall(ctx)
        ? [addDevCommand(ctx.packageManager, ctx.packages, addDevOptions(ctx))]
        : [],
  },
];

/** Options for adding dev deps; yarn berry has no -W workspace-root flag. */
function addDevOptions(ctx) {
  const { project, packageManager } = ctx;
  const workspaceRoot =
    packageManager === "pnpm"
      ? Boolean(project.pnpmWorkspace)
      : packageManager === "yarn"
        ? Boolean(project.packageJson?.workspaces) && !project.yarnBerry
        : false;
  return { workspaceRoot };
}

/** The "Migrated from" block for the outro, or an empty string. */
export function migrationNote(ctx) {
  if (!ctx.source) return "";
  return `\n${formatMigration(ctx.source, ctx.envVars ?? [], ctx.packageManager ?? "npm")}\n`;
}

/** Prints the closing summary for wire mode; `outcomes` are the step results. */
export function printWireOutro(ctx, outcomes = []) {
  if (ctx.args["dry-run"]) {
    const note = migrationNote(ctx).trim();
    if (note) prompts.log.info(note);
    if (needsInstall(ctx)) {
      const command = addDevCommand(
        ctx.packageManager,
        ctx.packages,
        addDevOptions(ctx),
      );
      prompts.log.info(
        ctx.args.install
          ? `Would install: ${command}`
          : `Install with: ${command}`,
      );
    }
    prompts.outro("Dry run complete — nothing was written.");
    return;
  }
  const { plan, scriptName, descriptor } = ctx;
  const hasScript = plan.script.name || plan.script.skipped?.includes("exists");
  const generate = hasScript
    ? `${ctx.packageManager} run ${scriptName}`
    : "npx -p @graphql-markdown/cli@latest gqlmd graphql-to-doc";
  // Commands for steps that did not finish (e.g. the install), then the generate step.
  const catchUp = outcomes
    .filter((outcome) => outcome.status !== "done" && outcome.catchUp)
    .flatMap(({ step }) => step.catchUp?.(ctx) ?? []);
  const steps = [
    ...catchUp,
    generate,
    descriptor.nextSteps({
      outputDir: normalizeOutput(ctx.output),
      route: ctx.linkRoot,
    }),
  ];
  const { tokenEnvVar } = ctx.loader;
  const tokenHint = tokenEnvVar
    ? `\nNote: set the ${tokenEnvVar} environment variable so the GitHub schema can be loaded.\n`
    : "";
  const list = steps.map((step, i) => `  ${i + 1}. ${step}`).join("\n");
  prompts.outro(`
${failureNote(outcomes)}Next steps:
${list}
${tokenHint}${migrationNote(ctx)}
Documentation: ${DOCS_URL}
    `);
}
