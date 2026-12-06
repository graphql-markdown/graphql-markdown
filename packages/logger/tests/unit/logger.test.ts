/* eslint "no-control-regex": "off" */

import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import * as Logger from "../../src";
import type { LoggerType } from "@graphql-markdown/types";

const globalScope = globalThis as typeof globalThis & {
  logger?: LoggerType | null;
};

describe("logger", () => {
  beforeEach(() => {
    vi.spyOn(globalThis.console, "info").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetAllMocks();
    globalScope.logger = undefined;
  });

  describe("log()", () => {
    test("instantiates Logger", async () => {
      expect.hasAssertions();

      expect(globalScope.logger).toBeUndefined();

      Logger.log("test");

      expect(globalScope.logger).toBeDefined();
    });

    test("uses fallback log method if level not supported", async () => {
      expect.hasAssertions();

      const spy = vi.spyOn(globalThis.console, "info");

      Logger.log("test", "success");

      expect(spy).toHaveBeenCalledWith("test");
    });
  });

  describe("Logger()", () => {
    test("returns a NodeJS.console object is no module passed", async () => {
      expect.hasAssertions();

      const spy = vi
        .spyOn(globalThis.console, "info")
        .mockImplementation(() => {
          return "Mocked Console";
        });

      Logger.log("test");

      expect(spy).toHaveLastReturnedWith("Mocked Console");
      expect(globalScope.logger).toBeDefined();
    });

    test.each([[undefined], [""]])(
      "returns a NodeJS.console object is module is '%s'",
      async (moduleName) => {
        expect.hasAssertions();

        const spy = vi
          .spyOn(globalThis.console, "info")
          .mockImplementation(() => {
            return "Mocked Console";
          });

        await Logger.Logger(moduleName);
        Logger.log("test");

        expect(spy).toHaveBeenCalledWith("test");
        expect(spy).toHaveLastReturnedWith("Mocked Console");
        expect(globalScope.logger).toBeDefined();
      },
    );

    test("instantiates a logger", async () => {
      expect.hasAssertions();

      await Logger.Logger();

      expect(globalScope.logger?.instance).toEqual(
        expect.objectContaining({
          debug: expect.any(Function),
          error: expect.any(Function),
          info: expect.any(Function),
          log: expect.any(Function),
          warn: expect.any(Function),
        }),
      );
    });

    test("returns module passed", async () => {
      expect.hasAssertions();

      await Logger.Logger(require.resolve("../__data__/dummy_logger"));

      expect(globalScope.logger).toBeDefined();
      expect(globalScope.logger?.instance).toEqual(
        expect.objectContaining({
          info: expect.any(Function),
        }),
      );
    });

    test("overrides current logger", async () => {
      expect.hasAssertions();

      const spyConsole = vi
        .spyOn(globalThis.console, "info")
        .mockImplementation(() => {
          return "Mocked Console";
        });

      await Logger.Logger();
      expect(globalScope.logger).toBeDefined();

      await Logger.Logger(require.resolve("../__data__/dummy_logger"));

      const spyLogger = vi.spyOn(globalScope.logger!, "_log");

      Logger.log("test");

      expect(spyConsole).not.toHaveBeenCalled();
      expect(spyLogger).toHaveBeenCalledWith("test", "info");
    });

    test("returns the logger instance passed as an object", async () => {
      expect.hasAssertions();

      const info = vi.fn();

      await Logger.Logger({ info });
      Logger.log("test");

      expect(globalScope.logger?.instance).toEqual(
        expect.objectContaining({ info }),
      );
      expect(info).toHaveBeenCalledWith("test");
    });

    test("resolves a nested logger instance passed as an object", async () => {
      expect.hasAssertions();

      const info = vi.fn();

      await Logger.Logger({ default: { info } });
      Logger.log("test");

      expect(info).toHaveBeenCalledWith("test");
    });

    test("falls back to console if the object passed is not a logger", async () => {
      expect.hasAssertions();

      const spy = vi
        .spyOn(globalThis.console, "info")
        .mockImplementation(() => {
          return "Mocked Console";
        });

      await Logger.Logger({ foo: "bar" });
      Logger.log("test");

      expect(spy).toHaveBeenCalledWith("test");
      expect(globalScope.logger?.instance).toBe(globalThis.console);
    });

    test("overrides current logger with an instance passed as an object", async () => {
      expect.hasAssertions();

      const spyConsole = vi
        .spyOn(globalThis.console, "info")
        .mockImplementation(() => {
          return "Mocked Console";
        });
      const info = vi.fn();

      await Logger.Logger();
      expect(globalScope.logger).toBeDefined();

      await Logger.Logger({ info });
      Logger.log("test");

      expect(spyConsole).not.toHaveBeenCalled();
      expect(info).toHaveBeenCalledWith("test");
    });

    test("overrides current logger with Docusaurus", async () => {
      expect.hasAssertions();

      const spyConsole = vi
        .spyOn(globalThis.console, "info")
        .mockImplementation(() => {
          return "Mocked Console";
        });

      await Logger.Logger("@docusaurus/logger");

      Logger.log("test");

      const outputNoColor = spyConsole.mock.lastCall![0].replace(
        /[\u001b\u009b][[()#;?]*(?:[0-9]{1,4}(?:;[0-9]{0,4})*)?[0-9A-ORZcf-nqry=><]/g,
        "",
      );

      expect(outputNoColor).toBe("[INFO] test");
    });

    test("loads a relative logger module from the current working directory", async () => {
      expect.hasAssertions();

      const projectDir = await mkdtemp(join(tmpdir(), "gqlmd-logger-"));
      vi.spyOn(process, "cwd").mockReturnValue(projectDir);
      try {
        await mkdir(join(projectDir, "lib"));
        await writeFile(
          join(projectDir, "lib", "local-logger.mjs"),
          "export const info = (message) => { globalThis.localLoggerMessage = message; };\n",
        );

        await Logger.Logger("./lib/local-logger.mjs");
        Logger.log("test", "info");

        expect((globalThis as Record<string, unknown>).localLoggerMessage).toBe(
          "test",
        );
      } finally {
        delete (globalThis as Record<string, unknown>).localLoggerMessage;
        await rm(projectDir, { recursive: true, force: true });
      }
    });
  });

  describe("hasLogMethod()", () => {
    test("returns true for object with log method", () => {
      expect.hasAssertions();

      const loggerObj = {
        info: () => {
          return "info";
        },
      };

      expect(
        Logger.__internal.hasLogMethod(loggerObj, Logger.LogLevel.info),
      ).toBe(true);
    });

    test("returns false for object without log method", () => {
      expect.hasAssertions();

      const loggerObj = {
        debug: () => {
          return "debug";
        },
      };

      expect(
        Logger.__internal.hasLogMethod(loggerObj, Logger.LogLevel.info),
      ).toBe(false);
    });

    test("returns false for null or non-object", () => {
      expect.hasAssertions();

      expect(Logger.__internal.hasLogMethod(null, Logger.LogLevel.info)).toBe(
        false,
      );
      expect(
        Logger.__internal.hasLogMethod(undefined, Logger.LogLevel.info),
      ).toBe(false);
      expect(
        Logger.__internal.hasLogMethod("string", Logger.LogLevel.info),
      ).toBe(false);
      expect(Logger.__internal.hasLogMethod(123, Logger.LogLevel.info)).toBe(
        false,
      );
    });

    test("works with each log level", () => {
      expect.hasAssertions();

      const loggerObj = {
        debug: () => {
          return "debug";
        },
        error: () => {
          return "error";
        },
        info: () => {
          return "info";
        },
        log: () => {
          return "log";
        },
        success: () => {
          return "success";
        },
        warn: () => {
          return "warn";
        },
      };

      expect(
        Logger.__internal.hasLogMethod(loggerObj, Logger.LogLevel.debug),
      ).toBe(true);
      expect(
        Logger.__internal.hasLogMethod(loggerObj, Logger.LogLevel.error),
      ).toBe(true);
      expect(
        Logger.__internal.hasLogMethod(loggerObj, Logger.LogLevel.info),
      ).toBe(true);
      expect(
        Logger.__internal.hasLogMethod(loggerObj, Logger.LogLevel.log),
      ).toBe(true);
      expect(
        Logger.__internal.hasLogMethod(loggerObj, Logger.LogLevel.success),
      ).toBe(true);
      expect(
        Logger.__internal.hasLogMethod(loggerObj, Logger.LogLevel.warn),
      ).toBe(true);
    });

    test("works with string log level names", () => {
      expect.hasAssertions();

      const loggerObj = {
        info: () => {
          return "info";
        },
      };

      expect(Logger.__internal.hasLogMethod(loggerObj, "info")).toBe(true);
      expect(Logger.__internal.hasLogMethod(loggerObj, "error")).toBe(false);
    });
  });

  describe("resolveLoggerInstance()", () => {
    test("returns direct logger instance", () => {
      expect.hasAssertions();

      const loggerObj = {
        info: () => {
          return "info";
        },
      };

      const resolved = Logger.__internal.resolveLoggerInstance(loggerObj);

      expect(resolved).toEqual(loggerObj);
    });

    test("returns undefined for object without log methods", () => {
      expect.hasAssertions();

      const obj = { foo: "bar" };

      const resolved = Logger.__internal.resolveLoggerInstance(obj);

      expect(resolved).toBeUndefined();
    });

    test("resolves default export pattern", async () => {
      expect.hasAssertions();

      // CJS modules imported via dynamic import() wrap module.exports as .default
      const { default: simulatedDefaultExport } =
        await import("../__data__/logger_default_export.js");
      const resolved = Logger.__internal.resolveLoggerInstance(
        simulatedDefaultExport,
      );

      expect(resolved).toEqual(simulatedDefaultExport.default);
      expect(resolved).toHaveProperty("info");
      expect(typeof resolved?.info).toBe("function");
    });

    test("resolves named logger export pattern", async () => {
      expect.hasAssertions();

      // CJS modules imported via dynamic import() wrap module.exports as .default
      const { default: simulatedNamedExport } =
        await import("../__data__/logger_named_export.js");
      const resolved =
        Logger.__internal.resolveLoggerInstance(simulatedNamedExport);

      expect(resolved).toEqual(simulatedNamedExport.logger);
      expect(resolved).toHaveProperty("info");
      expect(typeof resolved?.info).toBe("function");
    });

    test("returns undefined for null or non-object", () => {
      expect.hasAssertions();

      expect(Logger.__internal.resolveLoggerInstance(null)).toBeUndefined();
      expect(
        Logger.__internal.resolveLoggerInstance(undefined),
      ).toBeUndefined();
      expect(Logger.__internal.resolveLoggerInstance("string")).toBeUndefined();
      expect(Logger.__internal.resolveLoggerInstance(123)).toBeUndefined();
    });

    test("resolves incomplete logger (with some methods)", async () => {
      expect.hasAssertions();

      // CJS modules imported via dynamic import() wrap module.exports as .default
      const { default: incompleteLogger } =
        await import("../__data__/logger_incomplete.js");
      const resolved =
        Logger.__internal.resolveLoggerInstance(incompleteLogger);

      expect(resolved).toEqual(incompleteLogger);
      expect(resolved).toHaveProperty("info");
      expect(resolved).toHaveProperty("warn");
    });

    test("ignores nested default without info and falls back to logger export", () => {
      expect.hasAssertions();

      const nestedLogger = {
        info: () => {
          return "logger";
        },
      };

      expect(
        Logger.__internal.resolveLoggerInstance({
          default: { warn: () => {} },
          logger: nestedLogger,
        }),
      ).toBe(nestedLogger);
      expect(
        Logger.__internal.resolveLoggerInstance({
          default: { warn: () => {} },
          logger: { warn: () => {} },
        }),
      ).toBeUndefined();
    });

    test("prioritizes direct instance over nested patterns", () => {
      expect.hasAssertions();

      // Module with both direct methods and nested default export
      const nestedModule = {
        info: () => {
          return "direct";
        },
        default: {
          info: () => {
            return "default";
          },
        },
      };

      const resolved = Logger.__internal.resolveLoggerInstance(nestedModule);

      // Should resolve to the module itself (which has the direct methods)
      expect(resolved?.info()).toBe("direct");
      // And should not resolve to the default export
      expect(resolved).not.toEqual(nestedModule.default);
    });
  });
});
