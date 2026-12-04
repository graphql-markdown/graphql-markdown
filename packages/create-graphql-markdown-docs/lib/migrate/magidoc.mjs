import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { toProjectPath } from "./paths.mjs";

const LABEL = "Magidoc";

/** Reads magidoc.mjs (it is code, so it is imported). */
export async function readMagidoc(projectDir, configPath) {
  const file = path.resolve(projectDir, configPath ?? "magidoc.mjs");
  if (!fs.existsSync(file)) {
    throw new Error(
      `${LABEL} config not found (${path.relative(projectDir, file) || file}) — pass --from magidoc:<config path>.`,
    );
  }
  const loaded = await import(pathToFileURL(file).href);
  const config = loaded.default ?? {};
  const configDir = path.dirname(file);
  const toRef = (value) => toProjectPath(projectDir, configDir, value);

  const introspection = config.introspection ?? {};
  let schema;
  let headers;
  if (introspection.type === "url" && introspection.url) {
    schema = [introspection.url];
    if (introspection.headers && typeof introspection.headers === "object") {
      headers = Object.fromEntries(
        Object.entries(introspection.headers).map(([k, v]) => [k, String(v)]),
      );
    }
  } else if (
    introspection.type === "sdl" &&
    Array.isArray(introspection.paths)
  ) {
    schema = introspection.paths.map(toRef);
  }
  if (!schema || schema.length === 0) {
    throw new Error(
      `Magidoc introspection type "${introspection.type}" has no schema source to import — pass --schema`,
    );
  }

  const website = config.website ?? {};
  const notes = [];
  if (website.options?.pages) {
    notes.push("Custom pages: move them to pages of your docs site");
  }
  if (website.template) {
    notes.push("Branding: use your docs framework's theme settings");
  }
  return {
    tool: "magidoc",
    label: LABEL,
    schema,
    ...(headers && Object.keys(headers).length > 0 && { headers }),
    ...(typeof website.options?.appTitle === "string" && {
      title: website.options.appTitle,
    }),
    outputHint: toRef(website.output ?? "./docs"),
    notes,
  };
}
