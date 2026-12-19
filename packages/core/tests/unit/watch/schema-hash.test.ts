import { buildSchema } from "graphql";

import type { DiffMethodConfig } from "@graphql-markdown/types";

import { resolveSchemaHasher } from "../../../src/watch/schema-hash";

describe("resolveSchemaHasher", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("hashes with the configured diff package: directives and definition order count", async () => {
    expect.assertions(3);

    // No module mock in this file: the real `@graphql-markdown/diff` package
    // is loaded and its `getSchemaHash` export is used.
    const hash = await resolveSchemaHasher({
      module: "@graphql-markdown/diff",
      method: "SCHEMA-HASH",
    });
    const base = "directive @tag on OBJECT\ntype Query { a: String }\n";

    expect(hash(buildSchema(base))).toBe(hash(buildSchema(base)));
    expect(hash(buildSchema(base))).not.toBe(
      hash(buildSchema(base.replace("type Query", "type Query @tag"))),
    );
    expect(hash(buildSchema("type A { a: Int }\ntype B { b: Int }"))).not.toBe(
      hash(buildSchema("type B { b: Int }\ntype A { a: Int }")),
    );
  });

  test("falls back to the printed schema hash when no diff module is configured", async () => {
    expect.assertions(3);

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const hash = await resolveSchemaHasher();
    const base = "directive @tag on OBJECT\ntype Query { a: String }\n";

    expect(hash(buildSchema(base))).toBe(hash(buildSchema(base)));
    // Applied directives are missing from the printed SDL: a directive-only
    // change goes undetected by the fallback hasher.
    expect(hash(buildSchema(base))).toBe(
      hash(buildSchema(base.replace("type Query", "type Query @tag"))),
    );
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("Watch mode hashes the printed schema"),
    );
  });

  test("falls back to the printed schema hash for a legacy string diffMethod", async () => {
    expect.assertions(1);

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    await resolveSchemaHasher("SCHEMA-HASH");

    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("Watch mode hashes the printed schema"),
    );
  });

  test("falls back to the printed schema hash when the module cannot be loaded", async () => {
    expect.assertions(1);

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    await resolveSchemaHasher({ module: "foobar", method: "SCHEMA-HASH" });

    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("Watch mode hashes the printed schema"),
    );
  });

  test("falls back to the printed schema hash when the module exports no getSchemaHash", async () => {
    expect.assertions(1);

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    // `@graphql-markdown/diff-inspector` is a valid diff module (it exports
    // `checkSchemaChanges`) but has no `getSchemaHash` export.
    const config: DiffMethodConfig = {
      module: "@graphql-markdown/diff-inspector",
      method: "SCHEMA-DIFF",
    };
    await resolveSchemaHasher(config);

    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("Watch mode hashes the printed schema"),
    );
  });
});
