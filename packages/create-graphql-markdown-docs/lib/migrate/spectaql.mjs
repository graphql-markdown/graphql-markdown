import fs from "node:fs";
import path from "node:path";

import { parse } from "yaml";

import { toProjectPath } from "./paths.mjs";
import { findInvocation, firstPositional, flagValues } from "./scripts.mjs";

const EXAMPLES_NOTE =
  "Examples: see https://graphql-markdown.dev/docs/guides/examples";
const SETTINGS_URL = "https://graphql-markdown.dev/docs/reference/settings";

/** Flags of the spectaql/dociql CLI that consume the next word. */
const VALUE_FLAGS = [
  "-t",
  "--target-dir",
  "-f",
  "--target-file",
  "-p",
  "--port",
];

const asList = (value) => {
  if (value === undefined || value === null) return [];
  return (Array.isArray(value) ? value : [value]).filter(
    (item) => typeof item === "string" && item !== "",
  );
};

/** Finds the config file: explicit, from a package.json script, or by name. */
function findConfig({ projectDir, configPath, packageJson, binary, names }) {
  if (configPath) return path.resolve(projectDir, configPath);
  const args = findInvocation(packageJson, binary);
  if (args) {
    const fromScript =
      flagValues(args, ["-c", "--config"])[0] ??
      firstPositional(args, VALUE_FLAGS);
    if (fromScript) return path.resolve(projectDir, fromScript);
  }
  return names
    .map((name) => path.join(projectDir, name))
    .find(
      (file) =>
        fs.existsSync(file) && /^introspection\s*:/m.test(readText(file)),
    );
}

const readText = (file) => fs.readFileSync(file, "utf8");

/** Notes about settings that have no direct import. */
function collectNotes(config, text, isDociql) {
  const notes = [];
  if (/@spectaql|metadataFile|dynamicExamplesProcessingModule/.test(text)) {
    notes.push(EXAMPLES_NOTE);
  }
  if (/DocumentedDefault|hideUnusedTypes/.test(text)) {
    notes.push(
      `Hide undocumented types: use onlyDocDirective / skipDocDirective (${SETTINGS_URL})`,
    );
  }
  if (config.info?.description || /x-introItems/.test(text)) {
    notes.push("Intro content: move it to a page of your docs site");
  }
  if (config.servers) {
    notes.push("servers have no equivalent: document endpoints on a page");
  }
  if (isDociql && config.domains) {
    notes.push("Use cases (domains): move them to pages of your docs site");
  }
  if (/^\s*[\w-]*(logo|favicon|themeDir)[\w-]*\s*:/im.test(text)) {
    notes.push("Branding: use your docs framework's theme settings");
  }
  return notes;
}

/**
 * Shared reader for SpectaQL and DociQL (both are YAML configs with an
 * `introspection` section).
 */
async function readYamlConfig(projectDir, configPath, packageJson, variant) {
  const { tool, label, binary, names } = variant;
  const file = findConfig({
    projectDir,
    configPath,
    packageJson,
    binary,
    names,
  });
  if (!file || !fs.existsSync(file)) {
    throw new Error(
      `${label} config not found — pass --from ${tool}:<config path>.`,
    );
  }
  const rel = path.relative(projectDir, file) || file;
  const text = readText(file);
  const config = parse(text) ?? {};
  const configDir = path.dirname(file);
  const toRef = (value) => toProjectPath(projectDir, configDir, value);

  const introspection = config.introspection;
  const isUrlString = typeof introspection === "string";
  const section = isUrlString ? { url: introspection } : (introspection ?? {});

  const schema = [
    ...asList(section.schemaFile).map(toRef),
    ...asList(section.introspectionFile).map(toRef),
    ...asList(section.url),
  ];
  if (schema.length === 0) {
    throw new Error(
      `${label} config ${rel} has no schema source (introspection.schemaFile, introspectionFile or url) — pass --schema.`,
    );
  }

  const headers =
    section.headers && typeof section.headers === "object"
      ? Object.fromEntries(
          Object.entries(section.headers).map(([k, v]) => [k, String(v)]),
        )
      : undefined;
  const targetDir = config.spectaql?.targetDir ?? "public";

  return {
    tool,
    label,
    schema,
    ...(headers && Object.keys(headers).length > 0 && { headers }),
    ...(typeof config.info?.title === "string" && { title: config.info.title }),
    outputHint: toRef(targetDir),
    notes: collectNotes(config, text, tool === "dociql"),
  };
}

export const readSpectaql = (projectDir, configPath, packageJson) =>
  readYamlConfig(projectDir, configPath, packageJson, {
    tool: "spectaql",
    label: "SpectaQL",
    binary: "spectaql",
    names: ["spectaql.yml", "spectaql.yaml", "config.yml"],
  });

export const readDociql = (projectDir, configPath, packageJson) =>
  readYamlConfig(projectDir, configPath, packageJson, {
    tool: "dociql",
    label: "DociQL",
    binary: "dociql",
    names: ["dociql.yml", "dociql.yaml", "config.yml"],
  });
