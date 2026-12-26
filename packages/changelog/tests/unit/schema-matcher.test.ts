import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { GraphQLFileLoader } from "@graphql-tools/graphql-file-loader";
import { loadSchema } from "@graphql-tools/load";

import { GRAPHQL_FILE_PATTERN } from "../../src/schema/files";
import { createSchemaMatcher } from "../../src/schema/matcher";
import { resolveRepoPaths } from "../../src/schema/repo-paths";

/** Schema files of the fixture, by the type each of them declares. */
const FILES: Record<string, string> = {
  Root: "s/a.graphql",
  Upper: "s/B.graphql",
  Nested: "s/internal/i.graphql",
  Deep: "s/internal/sub/d.graphql",
  Sibling: "s/internal2.graphql",
  HiddenFolder: "s/.hidden/h.graphql",
  HiddenFile: "s/.dot.graphql",
  Public: "s/public.graphql",
  PublicInternal: "s/public-internal.graphql",
  Group: "s/(grp)/q.graphql",
  HiddenInside: "s/internal/.dot2.graphql",
  Bracket: "s/p[1].graphql",
  Digit: "s/p1.graphql",
  Deeper: "s/internal/.hidden/sub/e.graphql",
  // minimatch 11 reads these two differently from the loader.
  InternalFile: "s/internal.graphql",
  InFolderA: "s/a/x.graphql",
};

// minimatch stays on 10: 11 does not match "internal/" against "internal/!(sub)",
// so excluded files get through.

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

  /** The matcher of the locations, relative to the fixture folder. */
  const matcherOf = (locations: string[]) => {
    return createSchemaMatcher(resolveRepoPaths(dir, dir, locations));
  };

  /** The types of the files the matcher selects for the locations. */
  const matched = (locations: string[]): string[] => {
    const matcher = matcherOf(locations);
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
    [["s/(grp)"]],
    [["s/(grp)/q.graphql"]],
    [["s/!(public).graphql"]],
    [["s/!(internal)/**"]],
    [["s/.hidden/*.graphql"]],
    [["s/**/*.graphql", "!s/!(public).graphql"]],
    [["s/**/*.graphql", "!s/!(internal)/**"]],
    [["s/**/*.graphql", "!s/internal/!(sub)"]],
    [["s/**/*.graphql", "!s/**/!(public).graphql"]],
    [["s", "a-missing-file.graphql", "!s/(grp)"]],
    [["s/.*.graphql", "s/a.graphql", "!s/internal/**"]],
    // Once a file is selected, the loader reads "!(" as the start of a pattern.
    [["s/a.graphql", "!(t)/*.graphql"]],
    [["s/a.graphql", "s/p[1].graphql", "!s/internal"]],
    [["s/**/*.graphql", "!s/!(internal)/**/*"]],
    [["s", "!s/!(internal)/**"]],
    [["s/**/.hidden/*.graphql"]],
    [["s/**/.*/**/*.graphql"]],
    [["s/.hidden/*.graphql", "!s/**/*"]],
    [["s/.*/**/*.graphql", "!**/**/*.graphql"]],
    [["s/.*.graphql", "!s/**/*.graphql"]],
    [["s/!(internal)?(.graphql)"]],
  ])("selects the files the loader reads for %j", async (locations) => {
    const expected = await loaded(locations);
    const matcher = matcherOf(locations);

    expect(matched(locations)).toStrictEqual(expected);
    // No folder of a selected file may be left out of the walk.
    const folders = Object.values(FILES)
      .filter((file) => {
        return matcher.matchesFile(file);
      })
      .flatMap((file) => {
        const segments = file.split("/").slice(0, -1);
        return segments.map((_segment, index) => {
          return segments.slice(0, index + 1).join("/");
        });
      });
    expect(
      folders.filter((folder) => {
        return !matcher.mayContain(folder) || !matcher.mayReach(folder);
      }),
    ).toStrictEqual([]);
  });

  test.each([
    [["s/**/*.graphql", "!s/!(internal)"]],
    [["s/**/*.graphql", "!s/**"]],
    [["s/.hidden/*.graphql", "s/a.graphql", "!s/**"]],
    [["s/(a|B).graphql"]],
    [["s/**/*.graphql", "!s/!(a|)"]],
  ])("selects nothing for %j, as the loader does", async (locations) => {
    await expect(loaded(locations)).rejects.toThrow("Unable to find any");
    expect(matched(locations)).toStrictEqual([]);
  });

  test("walks only the folders a location can select from", () => {
    const matcher = matcherOf(["s/internal/+(a|b).graphql"]);

    expect(
      ["s", "s/internal", "s/other", "t"].filter((folder) => {
        return matcher.mayContain(folder);
      }),
    ).toStrictEqual(["s", "s/internal"]);
  });

  test.each([
    [["s/**/*.graphql", "!**/node_modules/**"], "s/node_modules"],
    [["s/**/*.graphql", "!s/!(internal)/**"], "s/public"],
    [
      [".graphql/**/*.graphql", "!.graphql/generated/**/*"],
      ".graphql/generated",
    ],
    [["s/*/{,.}x", "!s/**/*"], "s/internal"],
    [["s/*/{,.}x", "!*/**/*"], "s"],
    [["s/!(.x)/*.graphql", "!s/**/*"], "s"],
  ])("does not reach the tree %j excludes", (locations, folder) => {
    expect(matcherOf(locations).mayReach(folder)).toBe(false);
  });

  test.each([
    [["s/**/.config/*.graphql"], "s/.config/sub"],
    [["s/**/.config/*.graphql"], "s/x/.config/sub"],
  ])("does not reach a folder %j cannot select from", (locations, folder) => {
    expect(matcherOf(locations).mayReach(folder)).toBe(false);
  });

  test.each([
    [["[.]x/*.graphql", "!**"], ".x"],
    [["s/*(a).x/*.graphql", "!s/**/*"], "s/.x"],
    [["s/**/.config/*.graphql"], "s/x/.config"],
    [["s/**/.config/*.graphql", "!s/**/*"], "s"],
    [["s/a/.x.graphql", "!s/**/*.graphql"], "s"],
  ])("reaches a folder %j selects from", (locations, folder) => {
    expect(matcherOf(locations).mayReach(folder)).toBe(true);
  });

  test.each([["apps/(site)"], ["apps/[docs]"], ["apps/{y}"], ["apps/!z"]])(
    "compares the project folder %s literally",
    (project) => {
      const cwd = join(dir, project);
      for (const locations of [
        ["s/**/*.graphql", "!s/internal/**"],
        [join(cwd, "s/**/*.graphql"), `!${join(cwd, "s/internal/**")}`],
      ]) {
        const matcher = createSchemaMatcher(
          resolveRepoPaths(dir, cwd, locations),
        );

        expect(
          ["s/a.graphql", "s/internal/i.graphql"].filter((file) => {
            return matcher.matchesFile(`${project}/${file}`);
          }),
        ).toStrictEqual(["s/a.graphql"]);
      }
    },
  );

  test.each([["s/p[1].graphql"], ["s/p1.graphql"]])(
    "selects the files the loader reads for %s, present in the revision",
    async (location) => {
      const matcher = await matcherOf([location]).atRevision(async (path) => {
        return Object.values(FILES).includes(path);
      });

      const selected = Object.entries(FILES)
        .filter(([, file]) => {
          return matcher.matchesFile(file);
        })
        .map(([type]) => {
          return type;
        });

      await expect(loaded([location])).resolves.toStrictEqual(selected);
    },
  );

  test("reads a bracketed path as a pattern in a revision without that file", async () => {
    const matcher = await matcherOf(["s/p[1].graphql"]).atRevision(async () => {
      return false;
    });

    expect(matcher.matchesFile("s/p1.graphql")).toBe(true);
  });

  test.each([
    [["../!(*p*).graphql", "../s/p[1].graphql"]],
    [["!(*p*).graphql", "p[1].graphql"]],
  ])("reads %j from a sub-folder as written", (locations) => {
    const matcher = createSchemaMatcher(
      resolveRepoPaths(dir, join(dir, "s"), locations),
    );
    const isWrittenNegated = locations.some((location) => {
      return location.startsWith("!");
    });

    // With a location starting with "!", the bracket is read as a pattern.
    expect(matcher.matchesFile("s/p[1].graphql")).toBe(!isWrittenNegated);
  });

  test.each([["s/[[a].graphql"], ["s/[a]].graphql"], ["s/[[[[[a].graphql"]])(
    "reads %s, holding brackets, as a pattern with a ! location",
    (location) => {
      const literal = matcherOf([location]);
      const globbed = matcherOf([location, "!s/none.graphql"]);

      expect(literal.matchesFile(location)).toBe(true);
      expect(globbed.matchesFile(location)).toBe(false);
    },
  );

  test("matches a literal folder holding glob characters", () => {
    const matcher = matcherOf(["app/[id]/schema.graphql"]);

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
