import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  emptySchema,
  loadSchemaFromDir,
  loadSchemaFromSdl,
} from "../../../src/schema/loader";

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

  test("loadSchemaFromSdl loads the SDL and removes its temporary directory", async () => {
    const scratch = await mkdtemp(join(tmpdir(), "changelog-scratch-"));
    const previous = process.env.TMPDIR;
    process.env.TMPDIR = scratch;
    try {
      const schema = await loadSchemaFromSdl("type Query { hello: String }");
      expect(schema.getQueryType()?.name).toBe("Query");
      expect(await readdir(scratch)).toEqual([]);
      await expect(loadSchemaFromSdl("type Query {")).rejects.toThrow();
      expect(await readdir(scratch)).toEqual([]);
    } finally {
      if (previous === undefined) {
        delete process.env.TMPDIR;
      } else {
        process.env.TMPDIR = previous;
      }
      await rm(scratch, { recursive: true, force: true });
    }
  });

  test("emptySchema has no types beyond the built-ins", () => {
    expect(emptySchema().getQueryType()).toBeUndefined();
  });
});
