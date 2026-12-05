import fs from "node:fs";
import path from "node:path";

import {
  isTypeSystemDefinitionNode,
  isTypeSystemExtensionNode,
  parse as parseGraphql,
} from "graphql";
import { parse } from "yaml";

import { toProjectPath } from "./paths.mjs";

// The config is only ever parsed as YAML: nothing from the project is run.
const LABEL = "Redocly";
const CONFIG_NAME = "redocly.yaml";
const PACKAGES = ["@redocly/realm", "@redocly/reunite", "@redocly/revel"];
const SDL = /\.(?:graphql|gql)$/i;
const SKIPPED = new Set(["node_modules", "dist", "build", ".cache", "@l10n"]);
const MAX_DEPTH = 6;
const MAX_SCHEMA_BYTES = 4 * 1024 * 1024;

const isObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/** Whether a directory is skipped by the fallback walk. */
const isSkipped = (name) => SKIPPED.has(name) || name.startsWith(".");

/** The `apis` entries that point to a GraphQL SDL root. */
function graphqlApis(config) {
  if (!isObject(config?.apis)) return [];
  return Object.values(config.apis).filter(
    (api) =>
      isObject(api) && typeof api.root === "string" && SDL.test(api.root),
  );
}

/** Whether a parsed redocly.yaml describes GraphQL docs. */
export const hasGraphql = (config) =>
  graphqlApis(config).length > 0 || Object.hasOwn(config ?? {}, "graphql");

/** Parses a YAML file, or undefined when missing or invalid. */
export function readYaml(file) {
  try {
    const config = parse(fs.readFileSync(file, "utf8"));
    return isObject(config) ? config : {};
  } catch {
    return undefined;
  }
}

/** Finds `.graphql`/`.gql` files below a folder (bounded, skipping noise). */
function walk(dir, depth = 0) {
  if (depth > MAX_DEPTH) return [];
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries
    .toSorted((a, b) => a.name.localeCompare(b.name))
    .flatMap((entry) => {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        return isSkipped(entry.name) ? [] : walk(file, depth + 1);
      }
      return entry.isFile() && SDL.test(entry.name) ? [file] : [];
    });
}

/** Whether a file defines schema (types or extensions), not only operations. */
function definesSchema(file) {
  try {
    if (fs.statSync(file).size > MAX_SCHEMA_BYTES) return false;
    const { definitions } = parseGraphql(fs.readFileSync(file, "utf8"), {
      noLocation: true,
    });
    return definitions.some(
      (def) =>
        isTypeSystemDefinitionNode(def) || isTypeSystemExtensionNode(def),
    );
  } catch {
    return false;
  }
}

/** Notes about settings that have no direct import. */
function collectNotes(config, folder) {
  const options = [
    config.graphql,
    ...graphqlApis(config).map((a) => a.graphql),
  ].filter(isObject);
  const has = (...keys) =>
    options.some((o) => keys.some((key) => o[key] !== undefined));
  const info = options.map((o) => o.info).find(isObject);
  return [
    [
      Boolean(info?.description || info?.contact || info?.license),
      "Overview page (info): move it to a page of your docs site",
    ],
    [
      fs.existsSync(path.join(folder, "sidebars.yaml")),
      "Sidebars: rebuild them with your docs framework's sidebar settings",
    ],
    [
      has("mockServer", "servers", "hideReplay", "corsProxyUrl"),
      "Mock server and Replay have no equivalent: document endpoints on a page",
    ],
    [
      true,
      "Redocly also renders Markdown: you can keep Redocly and generate the GraphQL pages into its content folder with --framework generic",
    ],
  ]
    .filter(([applies]) => applies)
    .map(([, note]) => note);
}

/**
 * Reads a Redocly (Realm / Reunite) redocly.yaml. Paths are relative to the
 * folder of the config file.
 */
export async function readRedocly(projectDir, configPath, packageJson) {
  const file = path.resolve(projectDir, configPath ?? CONFIG_NAME);
  const config = fs.existsSync(file) ? readYaml(file) : undefined;
  if (!config) {
    throw new Error(
      `${LABEL} config not found — pass --from redocly:<redocly.yaml path>.`,
    );
  }
  const folder = path.dirname(file);
  const toRef = (value) => toProjectPath(projectDir, folder, value);

  const apis = graphqlApis(config);
  const roots = apis.length > 0 ? apis.map((api) => api.root) : undefined;
  const schema = (
    roots ??
    walk(folder)
      .filter(definesSchema)
      .map((found) => path.relative(folder, found))
  ).map(toRef);

  const title =
    apis
      .map((api) => api.graphql?.info?.title)
      .find((t) => typeof t === "string") ??
    (typeof config.graphql?.info?.title === "string"
      ? config.graphql.info.title
      : undefined);
  const route = schema[0] && path.posix.dirname(schema[0].replace(/^\.\//, ""));
  const pkg = PACKAGES.find(
    (name) =>
      packageJson?.dependencies?.[name] ?? packageJson?.devDependencies?.[name],
  );

  return {
    tool: "redocly",
    label: LABEL,
    schema,
    ...(schema.length === 0 && {
      schemaHint: `No GraphQL schema found for ${LABEL} (no .graphql apis root or .graphql file) — pass --schema.`,
    }),
    ...(pkg && { package: pkg }),
    ...(title && { title }),
    ...(route && route !== "." && { outputHint: route }),
    notes: collectNotes(config, folder),
  };
}
