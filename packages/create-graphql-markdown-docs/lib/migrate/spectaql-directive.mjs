import fs from "node:fs";
import path from "node:path";

const SETTINGS_URL = "https://graphql-markdown.dev/docs/reference/settings";
const EXAMPLES_URL = "https://graphql-markdown.dev/docs/guides/examples";
const MAX_BYTES = 4 * 1024 * 1024;
const DEFAULT_NAME = "spectaql";

const escapeRegExp = (text) =>
  text.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);

/** The `spectaqlDirective` section of a config (under `spectaql:` or top-level). */
const directiveSection = (config) => {
  const section =
    config.spectaql?.spectaqlDirective ?? config.spectaqlDirective;
  return section && typeof section === "object" ? section : {};
};

/** Expands the schema file entries (paths or globs) into existing files. */
function expandFiles(projectDir, patterns) {
  const files = new Set();
  for (const pattern of patterns) {
    try {
      const matches = /[*?[{]/.test(pattern)
        ? fs.globSync(pattern, { cwd: projectDir })
        : [pattern];
      for (const match of matches) files.add(path.resolve(projectDir, match));
    } catch {
      // unreadable pattern: skipped
    }
  }
  return [...files];
}

/** Reads the SDL files, skipping unreadable ones, up to a size cap. */
function readSources(projectDir, patterns) {
  let total = 0;
  const texts = [];
  for (const file of expandFiles(projectDir, patterns)) {
    try {
      const text = fs.readFileSync(file, "utf8");
      total += text.length;
      if (total > MAX_BYTES) break;
      texts.push(text);
    } catch {
      // unreadable file: skipped
    }
  }
  return texts.join("\n");
}

const countKey = (text, keys, value) => {
  const pattern = new RegExp(
    String.raw`key\s*:\s*["'](?:${keys})["']\s*,\s*value\s*:\s*${value}`,
    "g",
  );
  return [...text.matchAll(pattern)].length;
};

/**
 * Scans the SDL of a SpectaQL project for its injected directive.
 * @param {string} projectDir
 * @param {object} config Parsed SpectaQL YAML.
 * @param {string[]} patterns SDL file paths or globs (relative to projectDir).
 * @returns {{ loaderOptions?: object, notes: string[], warnings: string[] }}
 */
export function scanSpectaqlDirective(projectDir, config, patterns) {
  const result = { notes: [], warnings: [] };
  const section = directiveSection(config);
  if (section.enable === false) return result;
  const name = String(section.directiveName ?? DEFAULT_NAME).replace(/^@/, "");
  const token = escapeRegExp(name);
  const text = readSources(projectDir, patterns);
  const defined = new RegExp(String.raw`\bdirective\s+@${token}\b`);
  const used = new RegExp(String.raw`@${token}\b`);
  if (!used.test(text.replaceAll(new RegExp(defined, "g"), ""))) return result;

  if (!defined.test(text)) {
    result.loaderOptions = { assumeValidSDL: true };
    result.notes.push(
      `\`@${name}\` is used in the schema but not defined (SpectaQL adds it at build time): the schema is loaded with \`assumeValidSDL\`, so the directive is ignored.`,
    );
  }
  const hidden = countKey(text, "undocumented", String.raw`["']true["']`);
  if (hidden > 0) {
    result.warnings.push(
      `${hidden} schema item(s) marked \`undocumented\` with @${name} will be published. Mark them with your own directive and list it in \`skipDocDirective\`: ${SETTINGS_URL}#skipdocdirective`,
    );
  }
  if (countKey(text, "examples?", String.raw`\S`) > 0) {
    result.notes.push(
      `Examples from @${name} are not shown by default: see ${EXAMPLES_URL}#advanced-options`,
    );
  }
  return result;
}
