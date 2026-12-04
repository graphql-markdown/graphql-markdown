import fs from "node:fs";
import path from "node:path";

const LABEL = "docusaurus-graphql-plugin";
const CONFIG_NAMES = [
  "docusaurus.config.ts",
  "docusaurus.config.mjs",
  "docusaurus.config.js",
  "docusaurus.config.cjs",
];
const DEFAULT_ROUTE = "/docs/api/";

/** The `{ ... }` block starting at the first brace of `text`, or undefined. */
function firstObject(text) {
  const start = text.indexOf("{");
  if (start === -1) return undefined;
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}" && --depth === 0) return text.slice(start, i + 1);
  }
  return undefined;
}

const stringOption = (block, key) =>
  new RegExp(`\\b${key}\\s*:\\s*(["'\`])(.*?)\\1`).exec(block)?.[2];

/** Reads the plugin options from docusaurus.config as text (never imported). */
export async function readDocusaurusGraphqlPlugin(projectDir) {
  const file = CONFIG_NAMES.map((name) => path.join(projectDir, name)).find(
    (candidate) => fs.existsSync(candidate),
  );
  if (!file) {
    throw new Error(`docusaurus.config not found in ${projectDir}.`);
  }
  const text = fs.readFileSync(file, "utf8");
  const entry = /["']docusaurus-graphql-plugin["']/.exec(text);
  if (!entry) {
    throw new Error(
      `${path.basename(file)} has no "docusaurus-graphql-plugin" entry.`,
    );
  }
  const block = firstObject(text.slice(entry.index + entry[0].length)) ?? "";
  const schema = stringOption(block, "schema");
  if (!schema) {
    throw new Error(
      `No schema option found for ${LABEL} in ${path.basename(file)} — pass --schema.`,
    );
  }
  const route = stringOption(block, "routeBasePath") ?? DEFAULT_ROUTE;
  return {
    tool: "docusaurus-graphql-plugin",
    label: LABEL,
    schema: [
      /^\.{0,2}\//.test(schema) || /^https?:/i.test(schema)
        ? schema
        : `./${schema}`,
    ],
    framework: "docusaurus",
    outputHint: route.replaceAll(/^\/+|\/+$/g, ""),
    notes: [
      "Remove the docusaurus-graphql-plugin entry from docusaurus.config and its docs:generate:graphql script",
    ],
  };
}
