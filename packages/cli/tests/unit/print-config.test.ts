import * as core from "@graphql-markdown/core";

import {
  ANONYMOUS_FUNCTION_NAME,
  CIRCULAR_PLACEHOLDER,
  SECRET_MASK,
  formatConfig,
  isPrintConfig,
  maskSecrets,
  parseConfigFormat,
  printGraphQLMarkdownConfig,
  toSerializable,
} from "../../src/print-config";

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

  describe("toSerializable", () => {
    test("replaces a named function with its name", () => {
      const namedFn = function namedFn(): number {
        return 1;
      };
      expect(toSerializable({ hook: namedFn })).toEqual({
        hook: "[Function namedFn]",
      });
    });

    test("replaces an anonymous function with the anonymous placeholder", () => {
      const copy = toSerializable([
        () => {
          return 1;
        },
      ]);
      expect(copy).toEqual([`[Function ${ANONYMOUS_FUNCTION_NAME}]`]);
    });

    test("replaces circular references", () => {
      const node: Record<string, unknown> = { name: "root" };
      node.self = node;
      expect(toSerializable(node)).toEqual({
        name: "root",
        self: CIRCULAR_PLACEHOLDER,
      });
    });

    test("copies arrays item by item", () => {
      expect(toSerializable([1, "a", null])).toEqual([1, "a", null]);
    });

    test("returns primitives unchanged", () => {
      expect(toSerializable(42)).toBe(42);
      expect(toSerializable("text")).toBe("text");
      expect(toSerializable(true)).toBe(true);
      expect(toSerializable(null)).toBeNull();
      expect(toSerializable(undefined)).toBeUndefined();
    });

    test("does not mutate the source value", () => {
      const source = {
        hook: () => {
          return 1;
        },
      };
      toSerializable(source);
      expect(typeof source.hook).toBe("function");
    });
  });

  describe("maskSecrets", () => {
    test("masks URL credentials, query values and fragments", () => {
      expect(
        maskSecrets("https://user:pass@api.example.com/graphql?token=x#frag"),
      ).toBe("https://***:***@api.example.com/graphql?token=***#***");
    });

    test("masks a token in a query string", () => {
      expect(maskSecrets("https://api.example.com/graphql?token=x")).toBe(
        "https://api.example.com/graphql?token=***",
      );
    });

    test("masks values under secret-looking keys", () => {
      expect(
        maskSecrets({
          apiKey: "abc",
          Authorization: "Bearer abc",
          api_key: "abc",
          clientSecret: "abc",
          password: "abc",
          sessionCookie: "abc",
          credentials: "abc",
        }),
      ).toEqual({
        apiKey: SECRET_MASK,
        Authorization: SECRET_MASK,
        api_key: SECRET_MASK,
        clientSecret: SECRET_MASK,
        password: SECRET_MASK,
        sessionCookie: SECRET_MASK,
        credentials: SECRET_MASK,
      });
    });

    test("masks every header value under a headers key", () => {
      expect(maskSecrets({ headers: { "X-Custom": "abc" } })).toEqual({
        headers: { "X-Custom": SECRET_MASK },
      });
    });

    test("masks URL credentials and nested secrets in schema map keys", () => {
      expect(
        maskSecrets({
          schema: {
            "https://user:pass@api.example.com/graphql?token=abc": {
              headers: { Authorization: "Bearer secret" },
            },
          },
        }),
      ).toEqual({
        schema: {
          "https://***:***@api.example.com/graphql?token=***": {
            headers: { Authorization: SECRET_MASK },
          },
        },
      });
    });

    test("matches the headers key case-insensitively", () => {
      expect(maskSecrets({ HEADERS: { Accept: "json" } })).toEqual({
        HEADERS: { Accept: SECRET_MASK },
      });
    });

    test("masks secrets nested in arrays", () => {
      expect(
        maskSecrets({
          schemas: [{ pointer: "https://u:p@host/graphql", apiKey: "k" }],
        }),
      ).toEqual({
        schemas: [
          { pointer: "https://***:***@host/graphql", apiKey: SECRET_MASK },
        ],
      });
    });

    test("keeps functions as-is", () => {
      const hook = (): number => {
        return 1;
      };
      const copy = maskSecrets({ hook }) as { hook: unknown };
      expect(copy.hook).toBe(hook);
    });

    test("leaves non-secret values unchanged", () => {
      expect(
        maskSecrets({ id: "default", count: 2, flag: true, name: "x" }),
      ).toEqual({ id: "default", count: 2, flag: true, name: "x" });
    });

    test("replaces circular references", () => {
      const node: Record<string, unknown> = { name: "root" };
      node.self = node;
      expect(maskSecrets(node)).toEqual({
        name: "root",
        self: CIRCULAR_PLACEHOLDER,
      });
    });

    test("does not mutate the source value", () => {
      const source = { apiKey: "abc" };
      maskSecrets(source);
      expect(source.apiKey).toBe("abc");
    });
  });

  describe("formatConfig", () => {
    const hook = (): number => {
      return 1;
    };
    const config = { name: "x", hook };

    test("inspect prints the node inspect output", async () => {
      await expect(formatConfig(config, "inspect")).resolves.toBe(
        "{ name: 'x', hook: [Function: hook] }",
      );
    });

    test("defaults to inspect", async () => {
      await expect(formatConfig(config)).resolves.toBe(
        "{ name: 'x', hook: [Function: hook] }",
      );
    });

    test("json prints indented JSON with functions as strings", async () => {
      await expect(formatConfig(config, "json")).resolves.toBe(
        '{\n  "name": "x",\n  "hook": "[Function hook]"\n}',
      );
    });

    test("yaml prints YAML without trailing newline", async () => {
      const output = await formatConfig(config, "yaml");
      expect(output).toBe('name: x\nhook: "[Function hook]"');
      expect(output.endsWith("\n")).toBe(false);
    });

    test("mjs prints a default export of the JSON", async () => {
      await expect(formatConfig(config, "mjs")).resolves.toBe(
        'export default {\n  "name": "x",\n  "hook": "[Function hook]"\n};',
      );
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
      expect(printed.headers).toEqual({ Authorization: SECRET_MASK });
      expect(printed.apiKey).toBe(SECRET_MASK);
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
        `${JSON.stringify({ apiKey: SECRET_MASK }, null, 2)}\n`,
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
