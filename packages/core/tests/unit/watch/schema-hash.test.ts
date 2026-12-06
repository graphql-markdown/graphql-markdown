import { buildSchema } from "graphql";

import { resolveSchemaHasher } from "../../../src/watch/schema-hash";

describe("resolveSchemaHasher", () => {
  test("hashes with the diff package: directives and definition order count", async () => {
    const hash = await resolveSchemaHasher();
    const base = "directive @tag on OBJECT\ntype Query { a: String }\n";

    expect(hash(buildSchema(base))).toBe(hash(buildSchema(base)));
    expect(hash(buildSchema(base))).not.toBe(
      hash(buildSchema(base.replace("type Query", "type Query @tag"))),
    );
    expect(hash(buildSchema("type A { a: Int }\ntype B { b: Int }"))).not.toBe(
      hash(buildSchema("type B { b: Int }\ntype A { a: Int }")),
    );
  });
});
