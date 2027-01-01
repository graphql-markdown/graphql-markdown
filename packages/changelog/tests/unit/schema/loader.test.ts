import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { emptySchema, loadSchemaFromSdl } from "../../../src/schema/loader";

describe("schema-loader", () => {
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
