import * as core from "@graphql-markdown/core";

import {
  isPrintConfig,
  parseConfigFormat,
  printGraphQLMarkdownConfig,
  usesConfigFlag,
} from "../../../src/config/print";

vi.mock("@graphql-markdown/core", async (importOriginal) => {
  const actual = await importOriginal<typeof core>();
  return {
    ...actual,
    buildConfig: vi.fn(),
  };
});

vi.mock("@graphql-markdown/logger", () => {
  return {
    default: vi.fn(),
  };
});

describe("print-config", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("parseConfigFormat", () => {
    test.each(["inspect", "json", "yaml", "mjs"])("accepts %s", (format) => {
      expect(parseConfigFormat(format)).toBe(format);
    });

    test("rejects an unknown format with the exact message", () => {
      expect(() => {
        return parseConfigFormat("xml");
      }).toThrow(
        '--format expects one of inspect, json, yaml, mjs, got "xml".',
      );
    });

    test("rejects an unknown format with a commander InvalidArgumentError", () => {
      expect(() => {
        return parseConfigFormat("bad");
      }).toThrow(
        expect.objectContaining({ code: "commander.invalidArgument" }),
      );
    });
  });

  describe("usesConfigFlag", () => {
    test("true only when the deprecated config flag is set", () => {
      expect(usesConfigFlag({ config: true })).toBe(true);
      expect(usesConfigFlag({ config: false })).toBe(false);
      expect(usesConfigFlag({ printConfig: true })).toBe(false);
      expect(usesConfigFlag(undefined)).toBe(false);
    });
  });

  describe("isPrintConfig", () => {
    test("true when printConfig is set", () => {
      expect(isPrintConfig({ printConfig: true })).toBe(true);
    });

    test("true when the deprecated config flag is set", () => {
      expect(isPrintConfig({ config: true })).toBe(true);
    });

    test("false when neither flag is set", () => {
      expect(isPrintConfig({})).toBe(false);
      expect(isPrintConfig(undefined)).toBe(false);
    });
  });

  describe("printGraphQLMarkdownConfig", () => {
    const resolved = { id: "default", name: "resolved" };

    beforeEach(() => {
      vi.mocked(core.buildConfig).mockResolvedValue(resolved as never);
    });

    test("builds the config with telemetry skipped and the project id", async () => {
      vi.spyOn(console, "dir").mockImplementation(() => {});
      await printGraphQLMarkdownConfig({ id: "default" }, {}, undefined, {
        trigger: "cli",
      });

      expect(core.buildConfig).toHaveBeenCalledWith(
        { id: "default" },
        {},
        "default",
        { trigger: "cli", skipTelemetry: true },
      );
    });

    test("inspect format goes through console.dir with depth null", async () => {
      const dir = vi.spyOn(console, "dir").mockImplementation(() => {});
      const write = vi.spyOn(process.stdout, "write").mockImplementation(() => {
        return true;
      });

      const config = await printGraphQLMarkdownConfig(
        { id: "default" },
        { format: "inspect" },
      );

      expect(dir).toHaveBeenCalledWith(resolved, { depth: null });
      expect(write).not.toHaveBeenCalled();
      expect(config).toBe(resolved);
    });

    test("prints masked secrets but returns the unmasked config", async () => {
      const secret = {
        id: "default",
        schema: "https://user:pass@api.example.com/graphql?token=x",
        headers: { Authorization: "Bearer abc" },
        apiKey: "abc",
      };
      vi.mocked(core.buildConfig).mockResolvedValue(secret as never);
      const dir = vi.spyOn(console, "dir").mockImplementation(() => {});

      const config = await printGraphQLMarkdownConfig(
        { id: "default" },
        { format: "inspect" },
      );

      const printed = dir.mock.calls[0][0] as typeof secret;
      expect(printed.schema).toBe(
        "https://***:***@api.example.com/graphql?token=***",
      );
      expect(printed.headers).toEqual({ Authorization: "***" });
      expect(printed.apiKey).toBe("***");
      expect(config).toBe(secret);
      expect(config.apiKey).toBe("abc");
    });

    test("json format prints masked secrets to process.stdout", async () => {
      vi.mocked(core.buildConfig).mockResolvedValue({
        apiKey: "abc",
      } as never);
      const write = vi.spyOn(process.stdout, "write").mockImplementation(() => {
        return true;
      });

      await printGraphQLMarkdownConfig({ id: "default" }, { format: "json" });

      expect(write).toHaveBeenCalledWith(
        `${JSON.stringify({ apiKey: "***" }, null, 2)}\n`,
      );
    });

    test("json format goes through process.stdout.write", async () => {
      const dir = vi.spyOn(console, "dir").mockImplementation(() => {});
      const write = vi.spyOn(process.stdout, "write").mockImplementation(() => {
        return true;
      });

      const config = await printGraphQLMarkdownConfig(
        { id: "default" },
        { format: "json" },
      );

      expect(dir).not.toHaveBeenCalled();
      expect(write).toHaveBeenCalledWith(
        `${JSON.stringify(resolved, null, 2)}\n`,
      );
      expect(config).toBe(resolved);
    });
  });
});
