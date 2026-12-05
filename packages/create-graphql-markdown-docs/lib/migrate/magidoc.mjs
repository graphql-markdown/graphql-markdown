import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { configNotFound, toProjectPath } from "./paths.mjs";

const LABEL = "Magidoc";

/** Header values as strings; undefined when there is no headers object. */
const stringHeaders = (headers) =>
  headers && typeof headers === "object"
    ? Object.fromEntries(
        Object.entries(headers).map(([name, value]) => [name, String(value)]),
      )
    : undefined;

const isText = (value) => typeof value === "string" && value !== "";

/** Readers per introspection type; each returns undefined when its fields are missing. */
const INTROSPECTION_READERS = {
  url: ({ url, headers }) =>
    url ? { schema: [url], headers: stringHeaders(headers) } : undefined,
  sdl: ({ paths }, toRef) =>
    Array.isArray(paths)
      ? { schema: paths.map((value) => toRef(value)) }
      : undefined,
  file: ({ location }, toRef) =>
    isText(location) ? { schema: [toRef(location)] } : undefined,
};

/** The schema source and request headers of a Magidoc introspection section. */
function readIntrospection(introspection, toRef) {
  const read = Object.hasOwn(INTROSPECTION_READERS, introspection.type)
    ? INTROSPECTION_READERS[introspection.type]
    : undefined;
  return read?.(introspection, toRef) ?? { schema: [] };
}

/** Notes about website settings that have no direct import. */
function collectNotes(website) {
  return [
    [
      Boolean(website.options?.pages),
      "Custom pages: move them to pages of your docs site",
    ],
    [
      Boolean(website.template),
      "Branding: use your docs framework's theme settings",
    ],
  ]
    .filter(([applies]) => applies)
    .map(([, note]) => note);
}

/**
 * Reads magidoc.mjs (it is code, so it is imported). Relative paths are
 * relative to the folder magidoc runs from (the project), not to the config.
 */
export async function readMagidoc(projectDir, configPath) {
  const file = path.resolve(projectDir, configPath ?? "magidoc.mjs");
  if (!fs.existsSync(file)) {
    throw configNotFound(
      LABEL,
      file,
      configPath,
      "--from magidoc:<config path>",
    );
  }
  const loaded = await import(pathToFileURL(file).href);
  const config = loaded.default ?? {};
  const toRef = (value) => toProjectPath(projectDir, projectDir, value);

  const introspection = config.introspection ?? {};
  const { schema, headers } = readIntrospection(introspection, toRef);
  const website = config.website ?? {};
  return {
    tool: "magidoc",
    label: LABEL,
    schema,
    ...(schema.length === 0 && {
      schemaHint: `Magidoc introspection type "${introspection.type}" has no schema source to import — pass --schema`,
    }),
    ...(headers && Object.keys(headers).length > 0 && { headers }),
    ...(typeof website.options?.appTitle === "string" && {
      title: website.options.appTitle,
    }),
    outputHint: toRef(website.output ?? "./docs"),
    notes: collectNotes(website),
  };
}
