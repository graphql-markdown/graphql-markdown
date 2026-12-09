import { formatConfig, maskSecrets } from "../../src/config-format";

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

    test("masks URL credentials and nested secrets in schema map keys", () => {
      expect(
        maskSecrets({
          schema: {
            "https://user:pass@api.example.com/graphql?page=abc": {
              headers: { Authorization: "Bearer secret" },
            },
          },
        }),
      ).toEqual({
        schema: {
          "https://***:***@api.example.com/graphql?page=***": {
            headers: { Authorization: "***" },
          },
        },
      });
    });

    test("masks a URL key carrying a token and its whole value", () => {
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
          "https://***:***@api.example.com/graphql?token=***": "***",
        },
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
});
