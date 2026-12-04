/**
 * Splits a shell command into words, honoring single and double quotes.
 * @param {string} command
 * @returns {string[]}
 */
export function tokenize(command) {
  const tokens = [];
  let current = "";
  let quote = null;
  let started = false;
  for (const char of command) {
    if (quote) {
      if (char === quote) quote = null;
      else current += char;
    } else if (char === '"' || char === "'") {
      quote = char;
      started = true;
    } else if (/\s/.test(char)) {
      if (started) tokens.push(current);
      current = "";
      started = false;
    } else {
      current += char;
      started = true;
    }
  }
  if (started) tokens.push(current);
  return tokens;
}

const SEPARATORS = new Set(["&&", "||", ";", "|"]);

/** Whether a word is the binary (also as a path, e.g. `./node_modules/.bin/x`). */
const isBinary = (word, binary) =>
  word === binary || word.endsWith(`/${binary}`);

/**
 * Finds the first package.json script invoking `binary` and returns the
 * arguments that follow it (up to the next shell separator).
 * @param {object | null} packageJson
 * @param {string} binary
 * @returns {string[] | undefined}
 */
export function findInvocation(packageJson, binary) {
  for (const command of Object.values(packageJson?.scripts ?? {})) {
    if (typeof command !== "string") continue;
    const words = tokenize(command);
    const index = words.findIndex((word) => isBinary(word, binary));
    if (index === -1) continue;
    const rest = words.slice(index + 1);
    const end = rest.findIndex((word) => SEPARATORS.has(word));
    return end === -1 ? rest : rest.slice(0, end);
  }
  return undefined;
}

/**
 * Values of a flag in an argument list; supports `-f v`, `--flag v` and `--flag=v`.
 * @param {string[]} args
 * @param {string[]} names Flag spellings, e.g. ["-c", "--config"].
 * @returns {string[]}
 */
export function flagValues(args, names) {
  const values = [];
  for (let i = 0; i < args.length; i++) {
    const word = args[i];
    if (names.includes(word) && i + 1 < args.length) {
      values.push(args[i + 1]);
      i++;
      continue;
    }
    const eq = word.indexOf("=");
    if (eq > 0 && names.includes(word.slice(0, eq))) {
      values.push(word.slice(eq + 1));
    }
  }
  return values;
}

/**
 * First argument that is neither a flag nor the value of one of `valueFlags`.
 * @param {string[]} args
 * @param {string[]} [valueFlags] Flags that consume the next word.
 * @returns {string | undefined}
 */
export function firstPositional(args, valueFlags = []) {
  for (let i = 0; i < args.length; i++) {
    const word = args[i];
    if (valueFlags.includes(word)) {
      i++;
    } else if (!word.startsWith("-")) {
      return word;
    }
  }
  return undefined;
}
