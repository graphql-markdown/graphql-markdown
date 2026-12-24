/**
 * Calls the functions published by `@graphql-markdown/core` 1.29.0 the way its
 * users do, so their signatures and results do not change again.
 */
import { GraphQLSchema } from "graphql";

import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { checkSchemaChanges as moduleCheck } from "@graphql-markdown/diff";

import { hasChanges, updateSchemaReference } from "../../src/diff";
import { DiffCheckEvent } from "../../src/events";
import { checkSchemaDifferences } from "../../src/generator";

const update = vi.hoisted(() => {
  return vi.fn();
});

vi.mock("@graphql-markdown/diff", () => {
  return { checkSchemaChanges: vi.fn(), updateSchemaReference: update };
});

vi.mock("@graphql-markdown/logger");

const schema = new GraphQLSchema({});

describe("signatures published by 1.29.0", () => {
  beforeEach(() => {
    vi.mocked(moduleCheck).mockReset().mockResolvedValue(false);
    update.mockReset();
  });

  describe("hasChanges()", () => {
    test.each([true, false])("resolves to the boolean %s", async (changed) => {
      vi.mocked(moduleCheck).mockResolvedValue(changed);

      await expect(hasChanges(schema, "/tmp", "SCHEMA-DIFF")).resolves.toBe(
        changed,
      );
      expect(moduleCheck).toHaveBeenCalledWith(
        schema,
        "/tmp",
        "SCHEMA-DIFF",
        undefined,
      );
    });

    test("passes the options to the named module", async () => {
      await hasChanges(schema, "/tmp", "SCHEMA-HASH", undefined, {
        isDefaultTmpDir: true,
      });

      expect(moduleCheck).toHaveBeenCalledWith(schema, "/tmp", "SCHEMA-HASH", {
        isDefaultTmpDir: true,
      });
    });

    test.each([
      [null, undefined],
      ["SCHEMA-DIFF", null],
      ["SCHEMA-DIFF", "@graphql-markdown/no-such-module"],
    ])(
      "resolves to true with method %s and module %s",
      async (method, diffModule) => {
        await expect(
          hasChanges(schema, "/tmp", method, diffModule),
        ).resolves.toBe(true);
        expect(moduleCheck).not.toHaveBeenCalled();
      },
    );
  });

  describe("updateSchemaReference()", () => {
    test("refreshes the reference of the default module", async () => {
      await expect(
        updateSchemaReference(schema, "/tmp", "SCHEMA-DIFF"),
      ).resolves.toBeUndefined();
      expect(update).toHaveBeenCalledWith(
        schema,
        "/tmp",
        "SCHEMA-DIFF",
        undefined,
      );
    });

    test("does nothing without a diff method", async () => {
      await updateSchemaReference(schema, "/tmp", null);

      expect(update).not.toHaveBeenCalled();
    });
  });

  describe("custom diff modules", () => {
    let dir: string;

    // Writes a module and returns its `file:` URL.
    const diffModule = async (name: string, code: string): Promise<string> => {
      const file = join(dir, `${name}.mjs`);
      await writeFile(file, code);
      return pathToFileURL(file).href;
    };

    beforeAll(async () => {
      dir = await mkdtemp(join(tmpdir(), "published-diff-"));
    });

    afterAll(async () => {
      await rm(dir, { recursive: true, force: true });
    });

    test.each([
      ["undefined", undefined],
      ["0", 0],
    ])("returns the %s of the module", async (code, expected) => {
      const url = await diffModule(
        `result-${code}`,
        `export const checkSchemaChanges = async () => ${code};`,
      );

      await expect(
        hasChanges(schema, "/tmp", "SCHEMA-DIFF", url),
      ).resolves.toBe(expected);
    });

    test("refreshes a module which only exports updateSchemaReference", async () => {
      const url = await diffModule(
        "update-only",
        "export const updateSchemaReference = async () => { globalThis.refreshed = true; };",
      );

      await updateSchemaReference(schema, "/tmp", "SCHEMA-DIFF", url);

      expect(globalThis).toHaveProperty("refreshed", true);
    });

    test.each([
      ["throws", "throw new Error('not supported');"],
      ["disagrees", "return [{ type: 'change' }];"],
    ])("ignores getSchemaChanges which %s", async (name, body) => {
      const url = await diffModule(
        `changes-${name}`,
        `export const getSchemaChanges = async () => { ${body} };
         export const checkSchemaChanges = async () => false;`,
      );

      await expect(
        hasChanges(schema, "/tmp", "SCHEMA-DIFF", url),
      ).resolves.toBe(false);
    });

    test("does not call validateOptions", async () => {
      const url = await diffModule(
        "validate",
        `export const validateOptions = () => { throw new Error('bad'); };
         export const checkSchemaChanges = async () => false;`,
      );

      await expect(
        hasChanges(schema, "/tmp", "SCHEMA-DIFF", url),
      ).resolves.toBe(false);
    });
  });

  describe("checkSchemaDifferences()", () => {
    test.each([true, false])("resolves to the boolean %s", async (changed) => {
      vi.mocked(moduleCheck).mockResolvedValue(changed);

      await expect(
        checkSchemaDifferences(schema, "schema", "SCHEMA-DIFF", "/tmp"),
      ).resolves.toBe(changed);
    });

    test("resolves to true without a comparison for NONE", async () => {
      await expect(
        checkSchemaDifferences(schema, "schema", "NONE", "/tmp"),
      ).resolves.toBe(true);
      expect(moduleCheck).not.toHaveBeenCalled();
    });
  });

  describe("DiffCheckEvent", () => {
    test("takes the event options as second argument", () => {
      const event = new DiffCheckEvent({}, { cancelable: true });

      event.preventDefault();

      expect(event.defaultPrevented).toBe(true);
      expect(event.output).toBe(true);
    });

    test("takes the output before the event options", () => {
      const event = new DiffCheckEvent({}, false, { cancelable: true });

      event.preventDefault();

      expect(event.defaultPrevented).toBe(true);
      expect(event.output).toBe(false);
    });
  });
});
