import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { emptySchema, loadSchemaFromDir } from "../../../src/schema/loader";

describe("schema-loader", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "changelog-loader-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  test("loadSchemaFromDir returns an empty schema without GraphQL files", async () => {
    await writeFile(join(dir, "readme.md"), "type Ignored { a: Int }");
    const schema = await loadSchemaFromDir(dir);
    expect(Object.keys(schema.getTypeMap()).includes("Ignored")).toBe(false);
    expect(schema.getQueryType()).toBeUndefined();
  });

  test("loadSchemaFromDir merges nested files and skips non-schema entries", async () => {
    await mkdir(join(dir, "nested", "deep"), { recursive: true });
    await writeFile(join(dir, "a.graphql"), "type Query { a: Int }\n");
    await writeFile(
      join(dir, "nested", "deep", "b.gql"),
      "type Other { b: Int }\n",
    );
    // A directory whose name looks like a schema file must not be loaded.
    await mkdir(join(dir, "folder.graphql"));
    await writeFile(join(dir, "notes.txt"), "not a schema");
    const schema = await loadSchemaFromDir(dir);
    expect(schema.getType("Other")).toBeDefined();
    expect(schema.getQueryType()?.name).toBe("Query");
  });

  test("emptySchema has no types beyond the built-ins", () => {
    expect(emptySchema().getQueryType()).toBeUndefined();
  });
});
