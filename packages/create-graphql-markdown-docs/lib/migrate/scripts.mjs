const SEPARATOR_CHARS = new Set([";", "&", "|"]);

/**
 * Adds a separator token, merging `&&` / `||` with the adjacent previous one.
 */
function pushSeparator(tokens, char, adjacent) {
  if (char !== ";" && adjacent && tokens.at(-1) === char) {
    tokens[tokens.length - 1] = char + char;
  } else {
    tokens.push(char);
  }
}

const DOUBLE_QUOTE_ESCAPES = new Set(['"', "\\", "$", "`"]);

const flush = (state) => {
  if (state.started) state.tokens.push(state.current);
  state.current = "";
  state.started = false;
};

/**
 * Consumes a character inside quotes; returns the index of the last one used.
 */
function stepQuoted(state, chars, i) {
  const char = chars[i];
  if (char === state.quote) {
    state.quote = null;
  } else if (
    char === "\\" &&
    state.quote === '"' &&
    DOUBLE_QUOTE_ESCAPES.has(chars[i + 1])
  ) {
    state.current += chars[i + 1];
    return i + 1;
  } else {
    state.current += char;
  }
  return i;
}

/**
 * Consumes an unquoted character; returns the index of the last one used.
 */
function stepBare(state, chars, i) {
  const char = chars[i];
  if (char === "\\" && i + 1 < chars.length) {
    state.current += chars[i + 1];
    state.started = true;
    return i + 1;
  }
  if (char === '"' || char === "'") {
    state.quote = char;
    state.started = true;
  } else if (/\s/.test(char)) {
    flush(state);
  } else if (SEPARATOR_CHARS.has(char)) {
    flush(state);
    pushSeparator(state.tokens, char, state.separatorAt === i - 1);
    state.separatorAt = i;
  } else {
    state.current += char;
    state.started = true;
  }
  return i;
}

/**
 * Splits a shell command into words, honoring quotes and backslash escapes.
 * Unquoted, unescaped `;`, `&`, `|`, `&&` and `||` are returned as their own
 * tokens, even when glued to a word.
 * @param {string} command
 * @returns {string[]}
 */
export function tokenize(command) {
  const state = {
    tokens: [],
    current: "",
    quote: null,
    started: false,
    separatorAt: -2,
  };
  const chars = [...command];
  let i = 0;
  while (i < chars.length) {
    const last = state.quote
      ? stepQuoted(state, chars, i)
      : stepBare(state, chars, i);
    i = last + 1;
  }
  flush(state);
  return state.tokens;
}

const SEPARATORS = new Set(["&&", "||", ";", "|", "&"]);

/**
 * Whether a word is the binary (also as a path, e.g. `./node_modules/.bin/x`).
 */
const isBinary = (word, binary) =>
  word === binary || word.endsWith(`/${binary}`);

const ENV_ASSIGNMENT = /^[A-Za-z_]\w*=/;
const RUNNERS = new Set(["npx", "pnpx", "bunx", "yarn", "pnpm"]);
const RUNNER_PAIRS = new Map([
  ["pnpm", ["exec", "dlx"]],
  ["yarn", ["dlx", "exec"]],
  ["npm", ["exec"]],
  ["bundle", ["exec"]],
]);

/** Number of consecutive flags (`-y`, `--`...) starting at `start`. */
function flagCount(segment, start) {
  let count = 0;
  while (segment[start + count]?.startsWith("-")) count += 1;
  return count;
}

/** Words taken by a prefix at `i` (env, exec, runner...), or 0 when none. */
function prefixLength(segment, i) {
  const word = segment[i].replace(/^@/, "");
  if (
    word === "" ||
    word === "exec" ||
    word === "env" ||
    word === "cross-env"
  )
    return 1;
  if (ENV_ASSIGNMENT.test(word)) return 1;
  if (RUNNER_PAIRS.get(word)?.includes(segment[i + 1])) {
    return 2 + flagCount(segment, i + 2);
  }
  if (RUNNERS.has(word)) return 1 + flagCount(segment, i + 1);
  return 0;
}

/** Splits tokens into shell segments at unquoted separators. */
function segmentsOf(words) {
  const segments = [[]];
  for (const word of words) {
    if (SEPARATORS.has(word)) segments.push([]);
    else segments.at(-1).push(word);
  }
  return segments;
}

/** Arguments of a `binary` call in one segment, or undefined. */
function segmentArgs(segment, binary) {
  let i = 0;
  while (i < segment.length) {
    const step = prefixLength(segment, i);
    if (step === 0) break;
    i += step;
  }
  const command = segment[i]?.replace(/^@/, "");
  return command && isBinary(command, binary)
    ? segment.slice(i + 1)
    : undefined;
}

/**
 * Arguments of the first segment whose command (after env assignments,
 * `exec`, `cross-env`, package runners and Make's `@`) is `binary`.
 * @param {string[]} words Tokens from `tokenize`.
 * @param {string} binary
 * @returns {string[] | undefined}
 */
export function commandArgs(words, binary) {
  for (const segment of segmentsOf(words)) {
    const args = segmentArgs(segment, binary);
    if (args) return args;
  }
  return undefined;
}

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
    const args = commandArgs(tokenize(command), binary);
    if (args) return args;
  }
  return undefined;
}

/**
 * Values of a flag in an argument list; supports `-f v`, `--flag v` and
 * `--flag=v`.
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

/** Index of the last word before the next flag, starting after `i`. */
function variadicEnd(args, i) {
  let last = i;
  while (last + 1 < args.length && !args[last + 1].startsWith("-"))
    last += 1;
  return last;
}

/** Takes every following word up to the next flag. */
function takeAll(args, i, values) {
  const last = variadicEnd(args, i);
  values.push(...args.slice(i + 1, last + 1));
  return last;
}

/** Shared loop: `--flag <values>` through `take`, and `--flag=v` forms. */
function collectFlagValues(args, names, take) {
  const values = [];
  let i = 0;
  while (i < args.length) {
    const word = args[i];
    const eq = word.indexOf("=");
    if (names.includes(word)) {
      i = take(args, i, values);
    } else if (eq > 0 && names.includes(word.slice(0, eq))) {
      values.push(word.slice(eq + 1));
    }
    i += 1;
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
 * @param {string[]} [variadicFlags] Flags that consume every following
 *   non-flag word.
 * @returns {string | undefined}
 */
export function firstPositional(args, valueFlags = [], variadicFlags = []) {
  let i = 0;
  while (i < args.length) {
    const word = args[i];
    if (valueFlags.includes(word)) {
      i += 1;
    } else if (variadicFlags.includes(word)) {
      i = variadicEnd(args, i);
    } else if (!word.startsWith("-")) {
      return word;
    }
    i += 1;
  }
  return undefined;
}
