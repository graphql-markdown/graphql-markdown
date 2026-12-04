const SEPARATOR_CHARS = new Set([";", "&", "|"]);

/** Adds a separator token, merging `&&` / `||` with the adjacent previous one. */
function pushSeparator(tokens, char, adjacent) {
  if (char !== ";" && adjacent && tokens.at(-1) === char) {
    tokens[tokens.length - 1] = char + char;
  } else {
    tokens.push(char);
  }
}

/**
 * Splits a shell command into words, honoring single and double quotes.
 * Unquoted `;`, `&`, `|`, `&&` and `||` are returned as their own tokens, even
 * when glued to a word.
 * @param {string} command
 * @returns {string[]}
 */
export function tokenize(command) {
  const tokens = [];
  let current = "";
  let quote = null;
  let started = false;
  let separatorAt = -2;
  const flush = () => {
    if (started) tokens.push(current);
    current = "";
    started = false;
  };
  const chars = [...command];
  for (const [i, char] of chars.entries()) {
    if (quote) {
      if (char === quote) quote = null;
      else current += char;
    } else if (char === '"' || char === "'") {
      quote = char;
      started = true;
    } else if (/\s/.test(char)) {
      flush();
    } else if (SEPARATOR_CHARS.has(char)) {
      flush();
      pushSeparator(tokens, char, separatorAt === i - 1);
      separatorAt = i;
    } else {
      current += char;
      started = true;
    }
  }
  flush();
  return tokens;
}

export const SEPARATORS = new Set(["&&", "||", ";", "|", "&"]);

/** Whether a word is the binary (also as a path, e.g. `./node_modules/.bin/x`). */
export const isBinary = (word, binary) =>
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
  return collectFlagValues(args, names, takeOne);
}

/** Takes the word after the flag; returns the index of the last word used. */
function takeOne(args, i, values) {
  if (i + 1 >= args.length) return i;
  values.push(args[i + 1]);
  return i + 1;
}

/** Takes every following word up to the next flag. */
function takeAll(args, i, values) {
  let last = i;
  while (last + 1 < args.length && !args[last + 1].startsWith("-")) {
    last += 1;
    values.push(args[last]);
  }
  return last;
}

/** Shared loop: `--flag <values>` through `take`, and `--flag=v` forms. */
function collectFlagValues(args, names, take) {
  const values = [];
  for (let i = 0; i < args.length; i++) {
    const word = args[i];
    if (names.includes(word)) {
      i = take(args, i, values);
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
 * Values of a variadic flag: every following word up to the next flag, plus
 * `--flag=v` forms.
 * @param {string[]} args
 * @param {string[]} names
 * @returns {string[]}
 */
export function variadicValues(args, names) {
  return collectFlagValues(args, names, takeAll);
}

/**
 * First argument that is neither a flag nor the value of one of `valueFlags`.
 * @param {string[]} args
 * @param {string[]} [valueFlags] Flags that consume the next word.
 * @param {string[]} [variadicFlags] Flags that consume every following non-flag word.
 * @returns {string | undefined}
 */
export function firstPositional(args, valueFlags = [], variadicFlags = []) {
  for (let i = 0; i < args.length; i++) {
    const word = args[i];
    if (valueFlags.includes(word)) {
      i++;
    } else if (variadicFlags.includes(word)) {
      while (i + 1 < args.length && !args[i + 1].startsWith("-")) i++;
    } else if (!word.startsWith("-")) {
      return word;
    }
  }
  return undefined;
}
