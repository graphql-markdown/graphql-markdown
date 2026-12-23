import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { buildSchema } from "graphql";

import type * as InspectorCore from "@graphql-inspector/core";

// Wrap Inspector's `diff()` in a call-through mock: behavior tests run the
// real diff (rules included), while specific tests assert the exact
// rules/config this module passes to Inspector.
vi.mock("@graphql-inspector/core", async (importOriginal) => {
  const actual = await importOriginal<typeof InspectorCore>();
  return { ...actual, diff: vi.fn(actual.diff) };
});

import * as inspector from "@graphql-inspector/core";

import {
  checkSchemaChanges as diffCheckSchemaChanges,
  printSchemaReference,
  resetUnloadableReferenceWarnings,
  SCHEMA_REF,
  updateSchemaReference as diffUpdateSchemaReference,
} from "@graphql-markdown/diff";

import { fileExists } from "@graphql-markdown/utils";

import type { DiffModule } from "@graphql-markdown/types";

import {
  checkSchemaChanges,
  compareSchemas,
  getSchemaChanges,
  updateSchemaReference,
  validateOptions,
} from "../../src/index";

const SCHEMA_DIFF = "SCHEMA-DIFF";

const diffMock = vi.mocked(inspector.diff);

describe("diff-inspector", () => {
  afterEach(() => {
    resetUnloadableReferenceWarnings();
    vi.clearAllMocks();
  });

  describe("DiffModule contract", () => {
    test("exports the full contract, typed against DiffModule", () => {
      expect.assertions(5);
      const module: DiffModule = {
        checkSchemaChanges,
        updateSchemaReference,
        validateOptions,
        getSchemaChanges,
        compareSchemas,
      };
      expect(typeof module.checkSchemaChanges).toBe("function");
      expect(typeof module.updateSchemaReference).toBe("function");
      expect(typeof module.validateOptions).toBe("function");
      expect(typeof module.getSchemaChanges).toBe("function");
      expect(typeof module.compareSchemas).toBe("function");
    });
  });

  describe("validateOptions()", () => {
    test("accepts the SCHEMA-DIFF method without options", () => {
      expect.assertions(1);
      expect(() => {
        validateOptions(SCHEMA_DIFF);
      }).not.toThrow();
    });

    test("accepts an empty rules list", () => {
      expect.assertions(1);
      expect(() => {
        validateOptions(SCHEMA_DIFF, { rules: [] });
      }).not.toThrow();
    });

    test.each([
      "ignoreDescriptionChanges",
      "safeUnreachable",
      "suppressRemovalOfDeprecatedField",
      "dangerousBreaking",
      "simplifyChanges",
    ])("accepts the %s rule", (rule) => {
      expect.assertions(1);
      expect(() => {
        validateOptions(SCHEMA_DIFF, { rules: [rule] });
      }).not.toThrow();
    });

    test("accepts ignoreDirectives with config.directives", () => {
      expect.assertions(1);
      expect(() => {
        validateOptions(SCHEMA_DIFF, {
          rules: ["ignoreDirectives"],
          config: { directives: ["internal"] },
        });
      }).not.toThrow();
    });

    test.each(["SCHEMA-HASH", "FORCE", "NONE", "MY-METHOD"])(
      "throws on the unsupported %s method",
      (method) => {
        expect.assertions(1);
        expect(() => {
          validateOptions(method);
        }).toThrow(`only supports the "SCHEMA-DIFF" method`);
      },
    );

    test("throws on an unknown rule", () => {
      expect.assertions(1);
      expect(() => {
        validateOptions(SCHEMA_DIFF, { rules: ["unknownRule"] });
      }).toThrow('Unknown Inspector rule "unknownRule"');
    });

    test("throws on considerUsage, which needs an async callback", () => {
      expect.assertions(1);
      expect(() => {
        validateOptions(SCHEMA_DIFF, { rules: ["considerUsage"] });
      }).toThrow('Unknown Inspector rule "considerUsage"');
    });

    test("throws when rules is not an array", () => {
      expect.assertions(1);
      expect(() => {
        validateOptions(SCHEMA_DIFF, { rules: "ignoreDescriptionChanges" });
      }).toThrow(`option "rules" must be an array`);
    });

    test("throws when a rule name is not a string", () => {
      expect.assertions(1);
      expect(() => {
        validateOptions(SCHEMA_DIFF, { rules: [42] });
      }).toThrow("Unknown Inspector rule");
    });

    test("reports an unknown rule before the missing directives config", () => {
      expect.assertions(1);
      expect(() => {
        return validateOptions("SCHEMA-DIFF", {
          rules: ["ignoreDirectives", "unknownRule"],
        });
      }).toThrow('Unknown Inspector rule "unknownRule"');
    });

    test("throws when ignoreDirectives has no config", () => {
      expect.assertions(1);
      expect(() => {
        validateOptions(SCHEMA_DIFF, { rules: ["ignoreDirectives"] });
      }).toThrow(`The "ignoreDirectives" rule requires "config.directives"`);
    });

    test("throws when ignoreDirectives config.directives is empty", () => {
      expect.assertions(1);
      expect(() => {
        validateOptions(SCHEMA_DIFF, {
          rules: ["ignoreDirectives"],
          config: { directives: [] },
        });
      }).toThrow(`The "ignoreDirectives" rule requires "config.directives"`);
    });

    test("throws when ignoreDirectives config.directives is not a string array", () => {
      expect.assertions(1);
      expect(() => {
        validateOptions(SCHEMA_DIFF, {
          rules: ["ignoreDirectives"],
          config: { directives: [42] },
        });
      }).toThrow(`The "ignoreDirectives" rule requires "config.directives"`);
    });

    test("throws when config is not an object", () => {
      expect.assertions(1);
      expect(() => {
        validateOptions(SCHEMA_DIFF, { config: "directives" });
      }).toThrow(`option "config" must be an object`);
    });

    // L4: the "config must be an object" error takes precedence over the
    // "ignoreDirectives requires config.directives" error.
    test("reports non-object config before the ignoreDirectives config check", () => {
      expect.assertions(1);
      expect(() => {
        validateOptions(SCHEMA_DIFF, {
          rules: ["ignoreDirectives"],
          config: "directives",
        });
      }).toThrow(`option "config" must be an object`);
    });
  });

  describe("compareSchemas()", () => {
    const oldSchema = buildSchema(`
      type Query {
        "Old description"
        a: Int
      }
    `);
    const newSchema = buildSchema(`
      type Query {
        "New description"
        a: Int
      }
    `);

    test("reports a description-only change without rules", async () => {
      expect.assertions(2);
      const changes = await compareSchemas(oldSchema, newSchema);
      expect(changes.length).toBeGreaterThan(0);
      expect(
        changes.some((change) => {
          return change.type === "FIELD_DESCRIPTION_CHANGED";
        }),
      ).toBe(true);
    });

    test("ignoreDescriptionChanges makes a description-only change report as no change", async () => {
      expect.assertions(1);
      const changes = await compareSchemas(oldSchema, newSchema, {
        rules: ["ignoreDescriptionChanges"],
      });
      expect(changes).toEqual([]);
    });

    test("returns an empty list for identical schemas", async () => {
      expect.assertions(1);
      const schema = buildSchema(`type Query { a: Int }`);
      await expect(compareSchemas(schema, schema)).resolves.toEqual([]);
    });

    // M1: compareSchemas bypasses validateOptions, so diffWithRules must
    // validate rule names at runtime and throw a clear error.
    test("throws a clear error on an unknown rule name", async () => {
      expect.assertions(1);
      const schema = buildSchema(`type Query { a: Int }`);
      await expect(
        compareSchemas(schema, schema, { rules: ["unknownRule"] }),
      ).rejects.toThrow('Unknown Inspector rule "unknownRule"');
    });

    test("throws a clear error on a non-string rule name", async () => {
      expect.assertions(1);
      const schema = buildSchema(`type Query { a: Int }`);
      await expect(
        compareSchemas(schema, schema, {
          rules: [42] as unknown as string[],
        }),
      ).rejects.toThrow("Unknown Inspector rule");
    });

    test("maps a real change to the structural SchemaChange format", async () => {
      expect.assertions(1);
      const changes = await compareSchemas(
        buildSchema(`type Query { a: Int }`),
        buildSchema(`type Query { a: Int b: Int }`),
      );
      expect(changes).toEqual([
        {
          type: "FIELD_ADDED",
          message: expect.any(String), // wording varies across @graphql-inspector/core versions
          path: "Query.b",
          changePath: { kind: "member", type: "Query", member: "b" },
          category: "added",
          criticality: { level: "SAFE" },
        },
      ]);
    });
  });

  describe("ignoreDirectives rule (local implementation)", () => {
    // The upstream rule is broken in @graphql-inspector/core@8, so these
    // tests run the real diff and assert the module's own post-filtering.
    const oldSchema = buildSchema(`
      directive @tag(name: String!) on FIELD_DEFINITION | OBJECT
      type Query { a: Int }
    `);
    const newSchema = buildSchema(`
      directive @tag(name: String!) on FIELD_DEFINITION | OBJECT
      type Query @tag(name: "obj") { a: Int @tag(name: "x") b: Int }
    `);

    test("reports directive-usage changes without the rule", async () => {
      expect.assertions(1);
      const changes = await compareSchemas(oldSchema, newSchema);
      expect(
        changes.some((change) => {
          return change.type.startsWith("DIRECTIVE_USAGE_");
        }),
      ).toBe(true);
    });

    test("filters the configured directive-usage changes, keeps other changes", async () => {
      expect.assertions(1);
      const changes = await compareSchemas(oldSchema, newSchema, {
        rules: ["ignoreDirectives"],
        config: { directives: ["tag"] },
      });
      // All @tag usage changes are filtered out; the added field remains.
      expect(changes).toEqual([
        {
          type: "FIELD_ADDED",
          message: expect.any(String), // wording varies across @graphql-inspector/core versions
          path: "Query.b",
          changePath: { kind: "member", type: "Query", member: "b" },
          category: "added",
          criticality: { level: "SAFE" },
        },
      ]);
    });

    test("keeps directive-usage changes of non-configured directives", async () => {
      expect.assertions(1);
      const changes = await compareSchemas(oldSchema, newSchema, {
        rules: ["ignoreDirectives"],
        config: { directives: ["internal"] },
      });
      expect(
        changes.some((change) => {
          return change.type.startsWith("DIRECTIVE_USAGE_");
        }),
      ).toBe(true);
    });

    // L4: directive names are normalized — a leading "@" is stripped, so
    // "@tag" and "tag" are equivalent.
    test("normalizes directive names with a leading @", async () => {
      expect.assertions(1);
      const changes = await compareSchemas(oldSchema, newSchema, {
        rules: ["ignoreDirectives"],
        config: { directives: ["@tag"] },
      });
      // Same result as config.directives: ["tag"] — all @tag usage changes
      // are filtered out; the added field remains.
      expect(changes).toEqual([
        {
          type: "FIELD_ADDED",
          message: expect.any(String), // wording varies across @graphql-inspector/core versions
          path: "Query.b",
          changePath: { kind: "member", type: "Query", member: "b" },
          category: "added",
          criticality: { level: "SAFE" },
        },
      ]);
    });

    test("keeps directive definition changes", async () => {
      expect.assertions(1);
      const changes = await compareSchemas(
        buildSchema(`type Query { a: Int }`),
        buildSchema(`
          directive @tag(name: String!) on FIELD_DEFINITION
          type Query { a: Int }
        `),
        {
          rules: ["ignoreDirectives"],
          config: { directives: ["tag"] },
        },
      );
      expect(
        changes.some((change) => {
          return change.type === "DIRECTIVE_ADDED";
        }),
      ).toBe(true);
    });
  });

  describe("Inspector rules and config passing", () => {
    test("passes the configured rules to Inspector's diff", async () => {
      expect.assertions(1);
      diffMock.mockResolvedValueOnce([]);
      const oldSchema = buildSchema(`type Query { a: Int }`);
      const newSchema = buildSchema(`type Query { a: Int b: Int }`);

      await compareSchemas(oldSchema, newSchema, {
        rules: ["ignoreDescriptionChanges", "simplifyChanges"],
      });

      expect(diffMock).toHaveBeenCalledWith(
        oldSchema,
        newSchema,
        [
          inspector.DiffRule.ignoreDescriptionChanges,
          inspector.DiffRule.simplifyChanges,
        ],
        undefined,
      );
    });

    test("does not pass the broken ignoreDirectives rule to Inspector", async () => {
      expect.assertions(1);
      diffMock.mockResolvedValueOnce([]);
      const oldSchema = buildSchema(`type Query { a: Int }`);
      const newSchema = buildSchema(`type Query { a: Int b: Int }`);

      await compareSchemas(oldSchema, newSchema, {
        rules: ["ignoreDirectives"],
        config: { directives: ["internal"] },
      });

      // The upstream rule is broken in @graphql-inspector/core@8 (it compares
      // change.type against the ChangeType enum object, always false), so the
      // module filters directive-usage changes itself, after diff() returns.
      expect(diffMock).toHaveBeenCalledWith(oldSchema, newSchema, [], {
        directives: ["internal"],
      });
    });

    test("passes other config keys through untouched", async () => {
      expect.assertions(1);
      diffMock.mockResolvedValueOnce([]);
      const oldSchema = buildSchema(`type Query { a: Int }`);
      const newSchema = buildSchema(`type Query { a: Int b: Int }`);

      await compareSchemas(oldSchema, newSchema, {
        rules: ["ignoreDirectives"],
        config: { directives: ["internal"], anotherKey: true },
      });

      expect(diffMock).toHaveBeenCalledWith(oldSchema, newSchema, [], {
        directives: ["internal"],
        anotherKey: true,
      });
    });

    test("passes a config without directives through as-is", async () => {
      expect.assertions(1);
      diffMock.mockResolvedValueOnce([]);
      const oldSchema = buildSchema(`type Query { a: Int }`);
      const newSchema = buildSchema(`type Query { a: Int b: Int }`);

      await compareSchemas(oldSchema, newSchema, {
        config: { anotherKey: true },
      });

      expect(diffMock).toHaveBeenCalledWith(oldSchema, newSchema, [], {
        anotherKey: true,
      });
    });
  });

  describe("reference storage", () => {
    let dir: string;

    beforeEach(async () => {
      dir = await mkdtemp(join(tmpdir(), "diff-inspector-test-"));
    });

    afterEach(async () => {
      await rm(dir, { recursive: true, force: true });
    });

    const schemaV1 = buildSchema(`type Query { a: Int }`);
    const schemaV2 = buildSchema(`type Query { a: Int b: Int }`);

    test("checkSchemaChanges returns true on the first run (no reference)", async () => {
      expect.assertions(1);
      await expect(
        checkSchemaChanges(schemaV1, dir, SCHEMA_DIFF),
      ).resolves.toBe(true);
    });

    test("getSchemaChanges returns undefined when no reference exists", async () => {
      expect.assertions(1);
      await expect(
        getSchemaChanges(schemaV1, dir, SCHEMA_DIFF),
      ).resolves.toBeUndefined();
    });

    test("updateSchemaReference writes the same reference file as @graphql-markdown/diff", async () => {
      expect.assertions(2);
      await updateSchemaReference(schemaV1, dir, SCHEMA_DIFF);

      const refFile = join(dir, SCHEMA_REF);
      expect(await fileExists(refFile)).toBe(true);
      // SCHEMA_REF and the printed content are the ones of @graphql-markdown/diff
      await expect(readFile(refFile, "utf8")).resolves.toBe(
        printSchemaReference(schemaV1),
      );
    });

    test("@graphql-markdown/diff reads the reference written by this module", async () => {
      expect.assertions(2);
      await updateSchemaReference(schemaV1, dir, SCHEMA_DIFF);

      await expect(
        diffCheckSchemaChanges(schemaV1, dir, SCHEMA_DIFF),
      ).resolves.toBe(false);
      await expect(
        diffCheckSchemaChanges(schemaV2, dir, SCHEMA_DIFF),
      ).resolves.toBe(true);
    });

    test("this module reads the reference written by @graphql-markdown/diff", async () => {
      expect.assertions(2);
      await diffUpdateSchemaReference(schemaV1, dir, SCHEMA_DIFF);

      await expect(
        checkSchemaChanges(schemaV1, dir, SCHEMA_DIFF),
      ).resolves.toBe(false);
      await expect(
        checkSchemaChanges(schemaV2, dir, SCHEMA_DIFF),
      ).resolves.toBe(true);
    });

    test("getSchemaChanges returns the mapped changes against the stored reference", async () => {
      expect.assertions(1);
      await updateSchemaReference(schemaV1, dir, SCHEMA_DIFF);

      await expect(
        getSchemaChanges(schemaV2, dir, SCHEMA_DIFF),
      ).resolves.toEqual([
        {
          type: "FIELD_ADDED",
          message: expect.any(String), // wording varies across @graphql-inspector/core versions
          path: "Query.b",
          changePath: { kind: "member", type: "Query", member: "b" },
          category: "added",
          criticality: { level: "SAFE" },
        },
      ]);
    });

    test("ignoreDescriptionChanges applies to the reference comparison too", async () => {
      expect.assertions(3);
      const describedV1 = buildSchema(`
        type Query {
          "Old description"
          a: Int
        }
      `);
      const describedV2 = buildSchema(`
        type Query {
          "New description"
          a: Int
        }
      `);
      await updateSchemaReference(describedV1, dir, SCHEMA_DIFF);

      // without rules, the description-only change is detected
      await expect(
        checkSchemaChanges(describedV2, dir, SCHEMA_DIFF),
      ).resolves.toBe(true);
      // with the rule, it reports as no change
      await expect(
        checkSchemaChanges(describedV2, dir, SCHEMA_DIFF, {
          rules: ["ignoreDescriptionChanges"],
        }),
      ).resolves.toBe(false);
      await expect(
        getSchemaChanges(describedV2, dir, SCHEMA_DIFF, {
          rules: ["ignoreDescriptionChanges"],
        }),
      ).resolves.toEqual([]);
    });

    test("ignoreDirectives filters directive-usage changes against the stored reference", async () => {
      expect.assertions(3);
      const directedV1 = buildSchema(`
        directive @tag(name: String!) on FIELD_DEFINITION
        type Query { a: Int }
      `);
      const directedV2 = buildSchema(`
        directive @tag(name: String!) on FIELD_DEFINITION
        type Query { a: Int @tag(name: "x") }
      `);
      await updateSchemaReference(directedV1, dir, SCHEMA_DIFF);

      // without the rule, the directive-usage change is detected
      await expect(
        checkSchemaChanges(directedV2, dir, SCHEMA_DIFF),
      ).resolves.toBe(true);
      // with the rule, it reports as no change
      await expect(
        checkSchemaChanges(directedV2, dir, SCHEMA_DIFF, {
          rules: ["ignoreDirectives"],
          config: { directives: ["tag"] },
        }),
      ).resolves.toBe(false);
      await expect(
        getSchemaChanges(directedV2, dir, SCHEMA_DIFF, {
          rules: ["ignoreDirectives"],
          config: { directives: ["tag"] },
        }),
      ).resolves.toEqual([]);
    });

    test("a non SCHEMA-DIFF method reports a change and writes nothing", async () => {
      expect.assertions(4);
      await expect(
        checkSchemaChanges(schemaV1, dir, "SCHEMA-HASH"),
      ).resolves.toBe(true);
      await expect(
        getSchemaChanges(schemaV1, dir, "SCHEMA-HASH"),
      ).resolves.toBeUndefined();
      await updateSchemaReference(schemaV1, dir, "SCHEMA-HASH");
      expect(await fileExists(join(dir, SCHEMA_REF))).toBe(false);
      await expect(
        diffCheckSchemaChanges(schemaV1, dir, SCHEMA_DIFF),
      ).resolves.toBe(true);
    });

    describe("M6: diff computation errors are not masked as reference corruption", () => {
      test("checkSchemaChanges propagates diff computation errors", async () => {
        expect.assertions(1);
        await updateSchemaReference(schemaV1, dir, SCHEMA_DIFF);
        diffMock.mockRejectedValueOnce(new Error("Inspector crash"));

        await expect(
          checkSchemaChanges(schemaV2, dir, SCHEMA_DIFF),
        ).rejects.toThrow("Inspector crash");
      });

      test("getSchemaChanges propagates diff computation errors", async () => {
        expect.assertions(1);
        await updateSchemaReference(schemaV1, dir, SCHEMA_DIFF);
        diffMock.mockRejectedValueOnce(new Error("Inspector crash"));

        await expect(
          getSchemaChanges(schemaV2, dir, SCHEMA_DIFF),
        ).rejects.toThrow("Inspector crash");
      });

      test("checkSchemaChanges still fails open on a reference load error", async () => {
        expect.assertions(1);
        // Write a reference file with invalid SDL that loadSchema cannot parse
        await updateSchemaReference(schemaV1, dir, SCHEMA_DIFF);
        const refFile = join(dir, SCHEMA_REF);
        await import("node:fs/promises").then(async (fs) => {
          return fs.writeFile(refFile, "invalid graphql sdl {{{");
        });

        // Should not throw — fails open toward regeneration
        await expect(
          checkSchemaChanges(schemaV2, dir, SCHEMA_DIFF),
        ).resolves.toBe(true);
      });

      test("an unloadable reference warns once across getSchemaChanges and checkSchemaChanges", async () => {
        expect.assertions(3);
        await updateSchemaReference(schemaV1, dir, SCHEMA_DIFF);
        await import("node:fs/promises").then(async (fs) => {
          return fs.writeFile(join(dir, SCHEMA_REF), "invalid graphql sdl {{{");
        });
        const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

        const changes = await getSchemaChanges(schemaV2, dir, SCHEMA_DIFF);
        const changed = await checkSchemaChanges(schemaV2, dir, SCHEMA_DIFF);

        expect(changes).toBeUndefined();
        expect(changed).toBe(true);
        expect(warnSpy).toHaveBeenCalledTimes(1);
      });
    });
  });
});

describe("structured change classification", () => {
  test("compareSchemas reports changePath and category for each change", async () => {
    const changes = await compareSchemas(
      buildSchema("type Query { a: Int }"),
      buildSchema("type Query { a: Int, b: String } type Extra { x: Int }"),
    );

    expect(changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: "FIELD_ADDED",
          changePath: { kind: "member", type: "Query", member: "b" },
          category: "added",
        }),
        expect.objectContaining({
          type: "TYPE_ADDED",
          changePath: { kind: "type", type: "Extra" },
          category: "added",
        }),
      ]),
    );
  });
});
