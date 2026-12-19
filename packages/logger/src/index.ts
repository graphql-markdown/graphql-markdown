// index.ts
/**
 * Logger singleton module.
 *
 * @module Logger
 * @packageDocumentation
 */

import type { LoggerType } from "@graphql-markdown/types";

import { runtimeModuleSpecifier } from "@graphql-markdown/utils";

/**
 * Re-exported from `@graphql-markdown/utils` for backward compatibility.
 *
 * @internal
 */
export { runtimeModuleSpecifier };

type GlobalWithLogger = typeof globalThis & { logger?: LoggerType | null };
const globalScope = globalThis as GlobalWithLogger;

/**
 * Matches a URL scheme prefix (`data:`, `http:`, `node:`, …). A scheme makes
 * `import()` execute inline code or fetch a remote module instead of
 * resolving a package or a local file, which no caller should be able to
 * trigger through a logger module name. `file:` is the exception: it only
 * resolves a local file, and the logger module is loaded programmatically
 * (never from an untrusted config file), so trusted programmatic callers may
 * pass `file://` URLs (e.g. a resolved consola entry point).
 */
const MODULE_SPECIFIER_SCHEME = /^([a-z][a-z0-9+.-]*):/i;

/**
 * Scheme allowed in a logger module specifier because it only resolves a
 * local file and the logger module is always provided by trusted
 * programmatic code, not by untrusted configuration.
 */
const ALLOWED_LOGGER_MODULE_SCHEME = "file";

/**
 * Rejects a logger module specifier that uses a URL scheme (`data:`,
 * `http:`, `https:`, `node:`, …) as defense in depth (L9): a scheme
 * would make `import()` execute inline code or fetch a remote module.
 * `file:` URLs are allowed because the logger module is a programmatic-only
 * option, so they always come from trusted code (absolute and relative paths
 * stay allowed too). Checked on the raw specifier, before
 * `runtimeModuleSpecifier` maps relative paths to `file:` URLs.
 *
 * @param specifier - The raw logger module name.
 * @throws Error when the specifier uses a disallowed URL scheme.
 */
const validateLoggerModuleScheme = (specifier: string): void => {
  const scheme = MODULE_SPECIFIER_SCHEME.exec(specifier)?.[1];
  // A single letter is a Windows drive letter, not a URL scheme.
  if (
    scheme !== undefined &&
    scheme.length > 1 &&
    scheme.toLowerCase() !== ALLOWED_LOGGER_MODULE_SCHEME
  ) {
    throw new Error(
      `Invalid logger module specifier "${specifier}": the "${scheme}:" URL scheme is not allowed. Use a bare package name, a "file://" URL, or a path relative to the current working directory, starting with "./" or "../".`,
    );
  }
};

/**
 * Log levels supported by the logger.
 *
 * @remarks
 * The logger supports standard console methods plus custom 'success' level
 * for framework-specific integrations like Docusaurus.
 *
 */
export enum LogLevel {
  debug = "debug",
  error = "error",
  info = "info",
  log = "log",
  success = "success",
  warn = "warn",
}

/**
 * Type guard to check if an object has a log method for a given level.
 *
 * @param instance - The object to check
 * @param level - The log level to verify
 * @returns `true` if the instance has a function at the given level, `false` otherwise
 */
const hasLogMethod = (
  instance: unknown,
  level: LogLevel | keyof typeof LogLevel,
): instance is Record<string, (...args: unknown[]) => unknown> => {
  return (
    typeof instance === "object" &&
    instance !== null &&
    typeof (instance as Record<string, unknown>)[level] === "function"
  );
};

/**
 * Property names, in priority order, under which a module may nest its logger
 * (default export first, then named `logger` export).
 */
const NESTED_LOGGER_KEYS = ["default", "logger"] as const;

/**
 * Resolve a logger instance from a module export.
 *
 * @remarks
 * Handles various module export patterns:
 * - Direct logger instance: `{ info: () => {}, ... }`
 * - Default export: `{ default: { info: () => {}, ... } }`
 * - Named export: `{ logger: { info: () => {}, ... } }`
 *
 * @param instance - The module export or object to resolve
 * @returns The logger instance if found, or `undefined` if no valid logger is detected (the caller is responsible for falling back to `globalThis.console`)
 */
const resolveLoggerInstance = (
  instance: unknown,
): LoggerType["instance"] | undefined => {
  if (hasLogMethod(instance, LogLevel.info)) {
    return instance as LoggerType["instance"];
  }

  if (typeof instance !== "object" || instance === null) {
    return undefined;
  }

  const nested = NESTED_LOGGER_KEYS.map((key) => {
    return (instance as Record<string, unknown>)[key];
  }).find((candidate) => {
    return hasLogMethod(candidate, LogLevel.info);
  });

  return nested as LoggerType["instance"] | undefined;
};

/**
 * Instantiate a logger module.
 * By default, the logger module uses `globalThis.console`
 *
 * @param moduleName - optional name of the logger package, or a logger instance to use directly.
 *
 * @example
 * ```js
 * import Logger, { log } from "@graphql-markdown/logger";
 *
 * log("Info message"); // Expected console output "Info message"
 *
 * Logger("@docusaurus/logger");
 * log("Info message", "info"); // Expected Docusaurus log output "Info message"
 *
 * Logger({ info: (message) => process.stdout.write(message) }); // Logger instance
 * log("Info message", "info"); // Expected custom logger output "Info message"
 * ```
 *
 */
export const Logger = async (
  moduleName?: Record<string, unknown> | string,
): Promise<void> => {
  if (globalScope.logger?.instance && moduleName === undefined) {
    return;
  }

  let moduleExports: Record<string, unknown> | undefined;
  if (typeof moduleName === "string" && moduleName !== "") {
    // L9: defense in depth — no caller should make import() execute inline
    // or remote code through a URL scheme.
    validateLoggerModuleScheme(moduleName);
    const specifier = runtimeModuleSpecifier(moduleName);
    moduleExports = await import(specifier);
  } else if (typeof moduleName === "object") {
    moduleExports = moduleName;
  }

  const instance =
    resolveLoggerInstance(moduleExports) ??
    resolveLoggerInstance(moduleExports?.default) ??
    globalThis.console;

  const getCallbackForLevel = (
    instanceObj: LoggerType["instance"],
    requestedLevel: LogLevel | keyof typeof LogLevel,
  ): ((...args: unknown[]) => unknown) | undefined => {
    if (hasLogMethod(instanceObj, requestedLevel)) {
      return instanceObj[requestedLevel];
    }
    if (hasLogMethod(instanceObj, LogLevel.info)) {
      return instanceObj[LogLevel.info] as (...args: unknown[]) => unknown;
    }
    return undefined;
  };

  const _log = (
    message: string,
    level: LogLevel | keyof typeof LogLevel = LogLevel.info,
  ): void => {
    const callback = getCallbackForLevel(instance, level);
    callback?.apply(this, [message]);
  };

  globalScope.logger = { instance, _log };
};

/**
 * Logs a message by calling the active logger instance.
 *
 * @remarks
 * If a log level is not supported by the logger instance, then it defaults to `"info"`.
 *
 * @param message - a string to be logged.
 * @param level - optional log level, `"info"` by default.
 *
 * @example
 * ```js
 * import { log } from "@graphql-markdown/logger";
 *
 * log("Info message"); // Expected console output "Info message"
 * ```
 *
 */
export const log = (
  message: string,
  level: LogLevel | keyof typeof LogLevel = LogLevel.info,
): void => {
  Promise.resolve(Logger()).catch(() => {});
  globalScope.logger?._log(message, level);
};

/**
 * Internal helpers exported for testing purposes only.
 * Not part of the public API — do not use in application code.
 *
 * @internal
 */
export const __internal: {
  hasLogMethod: typeof hasLogMethod;
  resolveLoggerInstance: typeof resolveLoggerInstance;
} = { hasLogMethod, resolveLoggerInstance };

/**
 * @see log
 */
/** @alias */
export default Logger;
