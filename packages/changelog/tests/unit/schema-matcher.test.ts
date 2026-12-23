import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { GraphQLFileLoader } from "@graphql-tools/graphql-file-loader";
import { loadSchema } from "@graphql-tools/load";

import { GRAPHQL_FILE_PATTERN } from "../../src/schema/files";
import { createSchemaMatcher } from "../../src/schema/matcher";

/** Schema files of the fixture, by the type each of them declares. */
const FILES: Record<string, string> = {
  Root: "s/a.graphql",
  Upper: "s/B.graphql",
  Nested: "s/internal/i.graphql",
  Deep: "s/internal/sub/d.graphql",
  Sibling: "s/internal2.graphql",
  HiddenFolder: "s/.hidden/h.graphql",
  HiddenFile: "s/.dot.graphql",
};

describe("createSchemaMatcher()", () => {
  let dir: string;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "gqlmd-matcher-"));
    for (const [type, file] of Object.entries(FILES)) {
      await mkdir(dirname(join(dir, file)), { recursive: true });
      await writeFile(join(dir, file), `type ${type} { a: Int }\n`);
    }
  });

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  /** The types the GraphQL file loader reads from disk for the locations. */
  const loaded = async (locations: string[]): Promise<string[]> => {
    const schema = await loadSchema(locations, {
      cwd: dir,
      loaders: [new GraphQLFileLoader()],
    });
    return Object.keys(schema.getTypeMap())
      .filter((type) => {
        return type in FILES;
      })
      .sort();
  };

  /** The types of the files the matcher selects for the locations. */
  const matched = (locations: string[]): string[] => {
    const matcher = createSchemaMatcher(locations);
    return Object.entries(FILES)
      .filter(([, file]) => {
        return matcher.matchesFile(file);
      })
      .map(([type]) => {
        return type;
      })
      .sort();
  };

  test.each([
    [["s"]],
    [["s/*"]],
    [["s/a.graphql"]],
    [["s/.dot.graphql"]],
    [["s/.*.graphql"]],
    [["**/*.graphql"]],
    [["s/**/*.graphql"]],
    [["s/+(a|B).graphql"]],
    [["s/{a,internal2}.graphql"]],
    [["s/**/*.graphql", "!s/internal"]],
    [["s/**/*.graphql", "!s/internal/**"]],
    [["s/**/*.graphql", "!s/internal/*"]],
    [["!s/a.graphql", "s/**/*.graphql"]],
    [["s/**/*.graphql", "!**/i.graphql"]],
    [["s/**/*.graphql", "!s/**/i*"]],
    [["s/**/*.graphql", "!s/inter*"]],
    [["s/**/*.graphql", "!*.graphql"]],
    [["s/a.graphql", "s/B.graphql", "!s/a.graphql"]],
    [["s", "!s/internal"]],
  ])("selects the files the loader reads for %j", async (locations) => {
    const expected = await loaded(locations);

    expect(expected.length).toBeGreaterThan(0);
    expect(matched(locations)).toStrictEqual(expected);
  });

  test("walks only the folders a location can select from", () => {
    const matcher = createSchemaMatcher(["s/internal/+(a|b).graphql"]);

    expect(
      ["s", "s/internal", "s/other", "t"].filter((folder) => {
        return matcher.mayContain(folder);
      }),
    ).toStrictEqual(["s", "s/internal"]);
  });

  test("matches a literal folder holding glob characters", () => {
    const matcher = createSchemaMatcher(["app/[id]/schema.graphql"]);

    expect(matcher.matchesFile("app/[id]/schema.graphql")).toBe(true);
  });
});

describe("GRAPHQL_FILE_PATTERN", () => {
  /** File names, by the type each of them declares. */
  const NAMES: Record<string, string> = {
    Gql: "a.gql",
    Gqls: "b.gqls",
    Graphql: "c.graphql",
    Graphqls: "d.graphqls",
    Uppercase: "e.GRAPHQL",
    Longer: "f.graphqlx",
    Other: "g.txt",
  };

  test("accepts the file names the loader reads", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gqlmd-extensions-"));
    try {
      for (const [type, name] of Object.entries(NAMES)) {
        await writeFile(join(dir, name), `type ${type} { a: Int }\n`);
      }
      const schema = await loadSchema(".", {
        cwd: dir,
        loaders: [new GraphQLFileLoader()],
      });

      const accepted = Object.entries(NAMES)
        .filter(([, name]) => {
          return GRAPHQL_FILE_PATTERN.test(name);
        })
        .map(([type]) => {
          return type;
        });

      expect(accepted).toStrictEqual(["Gql", "Gqls", "Graphql", "Graphqls"]);
      expect(
        Object.keys(schema.getTypeMap())
          .filter((type) => {
            return type in NAMES;
          })
          .sort(),
      ).toStrictEqual(accepted);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
