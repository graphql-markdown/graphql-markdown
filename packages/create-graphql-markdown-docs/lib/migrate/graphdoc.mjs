import fs from "node:fs";
import path from "node:path";

import { findInvocation, flagValues } from "./scripts.mjs";

const LABEL = "graphdoc";

/** Parses "Name: value" header flags. */
function parseHeaders(values) {
  const headers = {};
  for (const value of values) {
    const colon = value.indexOf(":");
    if (colon > 0)
      headers[value.slice(0, colon).trim()] = value.slice(colon + 1).trim();
  }
  return headers;
}

/** Reads the `graphdoc` key of package.json merged with a script's flags (flags win). */
export async function readGraphdoc(projectDir, _configPath, packageJson) {
  const fromPackage = packageJson?.graphdoc ?? {};
  const args = findInvocation(packageJson, "graphdoc") ?? [];
  const endpoint =
    flagValues(args, ["-e", "--endpoint"])[0] ?? fromPackage.endpoint;
  let schemaFile =
    flagValues(args, ["-s", "--schema", "--schema-file"])[0] ??
    fromPackage.schemaFile;
  const output = flagValues(args, ["-o", "--output"])[0] ?? fromPackage.output;
  const headers = {
    ...parseHeaders(
      Object.entries(fromPackage.headers ?? {}).map(([k, v]) => `${k}: ${v}`),
    ),
    ...parseHeaders(flagValues(args, ["-x", "--header"])),
  };

  if (!endpoint && !schemaFile) {
    if (fs.existsSync(path.join(projectDir, "schema.json"))) {
      schemaFile = "./schema.json";
    } else {
      throw new Error(
        `${LABEL} has no endpoint or schema file in package.json or scripts, and no schema.json — pass --schema.`,
      );
    }
  }
  const schema = [];
  if (schemaFile) {
    schema.push(/^\.{0,2}\//.test(schemaFile) ? schemaFile : `./${schemaFile}`);
  }
  if (endpoint) schema.push(endpoint);
  return {
    tool: "graphdoc",
    label: LABEL,
    schema,
    ...(Object.keys(headers).length > 0 && { headers }),
    ...(output && { outputHint: output }),
    notes: [],
  };
}
