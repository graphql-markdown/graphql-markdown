import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { toProjectPath } from "./paths.mjs";

const LABEL = "Magidoc";

/** The schema source and request headers of a Magidoc introspection section. */
function readIntrospection(introspection, toRef) {
  if (introspection.type === "url" && introspection.url) {
    const headers =
      introspection.headers && typeof introspection.headers === "object"
        ? Object.fromEntries(
            Object.entries(introspection.headers).map(([k, v]) => [
              k,
              String(v),
            ]),
          )
        : undefined;
    return { schema: [introspection.url], headers };
  }
  if (introspection.type === "sdl" && Array.isArray(introspection.paths)) {
    return { schema: introspection.paths.map(toRef) };
  }
  if (
    introspection.type === "file" &&
    typeof introspection.location === "string" &&
    introspection.location
  ) {
    return { schema: [toRef(introspection.location)] };
  }
  return { schema: [] };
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
    throw new Error(
      `${LABEL} config not found${configPath ? `: ${file}` : ""} — pass --from magidoc:<config path>.`,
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
