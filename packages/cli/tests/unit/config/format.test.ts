import { inspect } from "node:util";

import { buildConfig } from "@graphql-markdown/core";

import { formatConfig, maskSecrets } from "../../../src/config/format";

describe("config-format", () => {
  describe("serialization of functions and cycles", () => {
    test("replaces a named function with its name", async () => {
      const namedFn = function namedFn(): number {
        return 1;
      };
      const parsed = JSON.parse(
        await formatConfig({ hook: namedFn }, "json"),
      ) as unknown;
      expect(parsed).toEqual({ hook: "[Function namedFn]" });
    });

    test("replaces an anonymous function with the anonymous placeholder", async () => {
      const parsed = JSON.parse(
        await formatConfig(
          [
            () => {
              return 1;
            },
          ],
          "json",
        ),
      ) as unknown;
      expect(parsed).toEqual(["[Function anonymous]"]);
    });

    test("replaces circular references", async () => {
      const node: Record<string, unknown> = { name: "root" };
      node.self = node;
      const parsed = JSON.parse(await formatConfig(node, "json")) as unknown;
      expect(parsed).toEqual({
        name: "root",
        self: "[Circular]",
      });
    });

    test("copies arrays item by item", async () => {
      const parsed = JSON.parse(
        await formatConfig([1, "a", null], "json"),
      ) as unknown;
      expect(parsed).toEqual([1, "a", null]);
    });

    test("serializes primitives unchanged", async () => {
      await expect(formatConfig(42, "json")).resolves.toBe("42");
      await expect(formatConfig("text", "json")).resolves.toBe('"text"');
      await expect(formatConfig(true, "json")).resolves.toBe("true");
      await expect(formatConfig(null, "json")).resolves.toBe("null");
      await expect(formatConfig(undefined, "json")).resolves.toBeUndefined();
    });

    test("does not mutate the source value", async () => {
      const source = {
        hook: () => {
          return 1;
        },
      };
      await formatConfig(source, "json");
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

    test("masks a token holding a `)` in a URL value", () => {
      expect(maskSecrets("https://api.example.com/graphql?token=x)y")).toBe(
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
        apiKey: "***",
        Authorization: "***",
        api_key: "***",
        clientSecret: "***",
        password: "***",
        sessionCookie: "***",
        credentials: "***",
      });
    });

    test("masks every header value under a headers key", () => {
      expect(maskSecrets({ headers: { "X-Custom": "abc" } })).toEqual({
        headers: { "X-Custom": "***" },
      });
    });

    test("masks a URL key and its secrets but keeps non-secret nested options", () => {
      expect(
        maskSecrets({
          schema: {
            "https://user:pass@api.example.com/graphql?token=abc": {
              headers: { Authorization: "Bearer secret" },
              method: "POST",
            },
          },
        }),
      ).toEqual({
        schema: {
          "https://***:***@api.example.com/graphql?token=***": {
            headers: { Authorization: "***" },
            method: "POST",
          },
        },
      });
    });

    test.each([
      ["a string", "s3cr3t"],
      ["a number", 42],
      ["a boolean", true],
    ])("masks %s value under a URL key as a whole", (_label, value) => {
      expect(maskSecrets({ "https://h/graphql?token=abc": value })).toEqual({
        "https://h/graphql?token=***": "***",
      });
    });

    test.each([
      "auth",
      "bearerToken",
      "privateKey",
      "private_key",
      "passphrase",
      "jwt",
      "key",
      "KEY",
    ])("masks the value under the key %s", (key) => {
      expect(maskSecrets({ [key]: "abc" })).toEqual({ [key]: "***" });
    });

    test.each(["keyword", "monkey", "keys"])(
      "keeps the value under the key %s",
      (key) => {
        expect(maskSecrets({ [key]: "abc" })).toEqual({ [key]: "abc" });
      },
    );

    test("masks headers given as an array of tuples", () => {
      expect(
        maskSecrets({
          headers: [
            ["Authorization", "Bearer x"],
            ["Accept", "json"],
          ],
        }),
      ).toEqual({
        headers: [
          ["Authorization", "***"],
          ["Accept", "***"],
        ],
      });
    });

    test("masks every kind of header list element", () => {
      expect(
        maskSecrets({
          headers: [
            { Authorization: "Bearer x" },
            "Authorization: Bearer x",
            "opaque-token",
            42,
          ],
        }),
      ).toEqual({
        headers: [{ Authorization: "***" }, "Authorization: ***", "***", "***"],
      });
    });

    describe("non-plain objects", () => {
      test("converts a URL to its masked href", () => {
        expect(
          maskSecrets({ url: new URL("https://u:p@host/graphql?token=x") }),
        ).toEqual({ url: "https://***:***@host/graphql?token=***" });
      });

      test("converts a Date to its ISO string", () => {
        expect(maskSecrets({ at: new Date(0) })).toEqual({
          at: "1970-01-01T00:00:00.000Z",
        });
      });

      test("converts an invalid Date to its text", () => {
        expect(maskSecrets({ at: new Date(Number.NaN) })).toEqual({
          at: "Invalid Date",
        });
      });

      test("converts a Map to a masked plain object", () => {
        expect(
          maskSecrets(
            new Map([
              ["apiKey", "abc"],
              ["name", "x"],
            ]),
          ),
        ).toEqual({ apiKey: "***", name: "x" });
      });

      test("replaces Buffer and typed arrays with a size placeholder", () => {
        expect(
          maskSecrets({
            buffer: Buffer.from("abc"),
            bytes: new Uint8Array(4),
          }),
        ).toEqual({
          buffer: "[Buffer 3 bytes]",
          bytes: "[Uint8Array 4 bytes]",
        });
      });

      test("keeps the class of an instance and masks its fields", () => {
        class Adapter {
          token = "abc";
          name = "r2";
        }
        const copy = maskSecrets({ adapter: new Adapter() }) as {
          adapter: Adapter;
        };
        expect(copy.adapter).toBeInstanceOf(Adapter);
        expect(inspect(copy, { depth: null })).toContain("Adapter");
        expect(copy.adapter.token).toBe("***");
        expect(copy.adapter.name).toBe("r2");
      });

      test("serializes a class instance as its fields", async () => {
        class Adapter {
          name = "r2";
        }
        await expect(formatConfig(new Adapter(), "json")).resolves.toBe(
          '{\n  "name": "r2"\n}',
        );
      });
    });

    test("matches the headers key case-insensitively", () => {
      expect(maskSecrets({ HEADERS: { Accept: "json" } })).toEqual({
        HEADERS: { Accept: "***" },
      });
    });

    test("masks secrets nested in arrays", () => {
      expect(
        maskSecrets({
          schemas: [{ pointer: "https://u:p@host/graphql", apiKey: "k" }],
        }),
      ).toEqual({
        schemas: [{ pointer: "https://***:***@host/graphql", apiKey: "***" }],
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
        self: "[Circular]",
      });
    });

    test("does not mutate the source value", () => {
      const source = { apiKey: "abc" };
      maskSecrets(source);
      expect(source.apiKey).toBe("abc");
    });
  });

  describe("URLs with raw spaces", () => {
    test.each([
      ["https://u:pa ss@h.io/g", "https://***:***@h.io/g"],
      ["https://h.io/g?token=abc def", "https://h.io/g?token=***"],
      [" https://u:a)b@h.io/g", "https://***:***@h.io/g"],
    ])("masks %j in values, keys and URL objects", (text, expected) => {
      expect(maskSecrets(text)).toBe(expected);
      expect(maskSecrets({ [text]: {} })).toEqual({ [expected]: {} });
      expect(maskSecrets([text])).toEqual([expected]);
      expect(maskSecrets(expected)).toBe(expected);
    });

    test("masks a URL object", () => {
      const url = new URL("https://u:pa ss@h.io/g?token=abc def");
      expect(maskSecrets(url)).toBe("https://***:***@h.io/g?token=***");
    });

    test.each([
      "https://u:SECRET@h.io/g is the endpoint, see http://a.io.",
      "https://h.io is 100% up #SECRET",
    ])("masks %j, followed by prose, and is stable", (text) => {
      const masked = maskSecrets(text);
      expect(masked).not.toContain("SECRET");
      expect(maskSecrets(masked)).toBe(masked);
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

  describe("real configuration", () => {
    test.each(["inspect", "json", "yaml", "mjs"] as const)(
      "formats a built configuration as %s",
      async (format) => {
        const config = await buildConfig({}, {}, "default", {
          skipTelemetry: true,
        });
        const output = await formatConfig(maskSecrets(config), format);
        expect(output.length).toBeGreaterThan(0);
        if (format === "json") {
          expect(output).toContain(
            "[Symbol graphql-markdown.homepage.builtin]",
          );
        }
      },
    );
  });
});
