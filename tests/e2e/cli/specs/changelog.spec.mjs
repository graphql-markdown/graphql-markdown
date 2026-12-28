import { execFileSync } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";

import cli from "../../helpers/cli.mjs";

const rootDir = global["__ROOT_DIR__"];

/** Name of the scratch project directories, created inside the e2e project so
 * `npx gqlmd` resolves the packed packages installed there. */
const SCRATCH_PREFIX = ".changelog-e2e-";

/** Output directory of the generated documentation, inside each project. */
const DOCS_DIR = "docs";

/** Name of the type added by the second schema version. */
const ADDED_TYPE = "Comment";

const SCHEMA_V1 = `type Query {
  hello: String
}
`;

const SCHEMA_V2 = `${SCHEMA_V1}
type ${ADDED_TYPE} {
  id: ID!
}
`;

/** Raw markup that must never appear unescaped in the rendered page. */
const RAW_MARKUP = /<script|<\/?[a-z]+[^>]*>(?!\s*$)/i;

/** Schema of the badges project: the newest snapshot entry changed it. */
const SCHEMA_BADGES = `type Query {
  hello: String
}

type ${ADDED_TYPE} {
  id: ID!
}

type Post {
  id: ID!
  title: String
  body: Int
}

type Author {
  id: ID!
  name: String @deprecated(reason: "Use id")
}

"A label."
type Tag {
  id: ID!
}
`;

/** Structured location and category of a snapshot change. */
const badgeChange = (type, changePath, category) => {
  return {
    type,
    message: type,
    changePath,
    category,
    criticality: { level: "NON_BREAKING" },
  };
};

/** Changes of the older snapshot entry: no badge comes from them. */
const BADGES_OLD_CHANGES = [
  badgeChange("TYPE_ADDED", { kind: "type", type: "Tag" }, "added"),
];

/** Changes of the newest snapshot entry: the badges come from them. */
const BADGES_NEW_CHANGES = [
  badgeChange("TYPE_ADDED", { kind: "type", type: ADDED_TYPE }, "added"),
  badgeChange(
    "FIELD_ADDED",
    { kind: "member", type: "Post", member: "title" },
    "added",
  ),
  badgeChange(
    "FIELD_TYPE_CHANGED",
    { kind: "member", type: "Post", member: "body" },
    "changed",
  ),
  badgeChange(
    "FIELD_REMOVED",
    { kind: "member", type: "Post", member: "legacy" },
    "removed",
  ),
  badgeChange(
    "FIELD_DEPRECATION_ADDED",
    { kind: "member", type: "Author", member: "name" },
    "deprecation",
  ),
  badgeChange(
    "TYPE_DESCRIPTION_CHANGED",
    { kind: "type", type: "Tag" },
    "description",
  ),
];

const git = (cwd, ...args) => {
  return execFileSync(
    "git",
    [
      "-c",
      "user.name=e2e",
      "-c",
      "user.email=e2e@example.com",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ],
    { cwd, stdio: "pipe" },
  );
};

const createProject = async (name, changelog) => {
  const dir = path.join(rootDir, `${SCRATCH_PREFIX}${name}`);
  await fs.rm(dir, { recursive: true, force: true });
  await fs.mkdir(dir, { recursive: true });
  const rc = {
    schema: "schema.graphql",
    extensions: {
      "graphql-markdown": {
        rootPath: `./${DOCS_DIR}`,
        baseURL: ".",
        loaders: { GraphQLFileLoader: "@graphql-tools/graphql-file-loader" },
        changelog,
      },
    },
  };
  await fs.writeFile(path.join(dir, ".graphqlrc"), JSON.stringify(rc));
  await fs.writeFile(path.join(dir, "schema.graphql"), SCHEMA_V1);
  return dir;
};

const findChangelogPage = async (dir) => {
  const entries = await fs.readdir(path.join(dir, DOCS_DIR), {
    recursive: true,
  });
  const page = entries.find((entry) => {
    return /(^|[\\/])SCHEMA_CHANGELOG\.mdx?$/.test(entry);
  });
  expect(page).toBeDefined();
  return fs.readFile(path.join(dir, DOCS_DIR, page), "utf8");
};

const findTypePage = async (dir, type) => {
  const entries = await fs.readdir(path.join(dir, DOCS_DIR), {
    recursive: true,
  });
  const page = entries.find((entry) => {
    return new RegExp(`(^|[\\\\/])${type.toLowerCase()}\\.mdx?$`).test(entry);
  });
  expect(page).toBeDefined();
  return fs.readFile(path.join(dir, DOCS_DIR, page), "utf8");
};

const expectChangelogPage = (content) => {
  expect(content).toContain("# Schema changes");
  expect(content).toContain(ADDED_TYPE);
  expect(content).not.toMatch(RAW_MARKUP);
};

describe("changelog", () => {
  const dirs = [];

  afterAll(async () => {
    for (const dir of dirs) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  test("should generate the changelog page from the git history", async () => {
    const dir = await createProject("git", { source: "git" });
    dirs.push(dir);
    git(dir, "init", "-q");
    git(dir, "add", ".");
    git(dir, "commit", "-q", "-m", "initial schema");
    await fs.writeFile(path.join(dir, "schema.graphql"), SCHEMA_V2);
    git(dir, "add", "schema.graphql");
    git(dir, "commit", "-q", "-m", "add comment type");

    const output = await cli({ args: ["--force"], cwd: dir });
    expect(output).toMatchObject({ code: 0, error: null });

    expectChangelogPage(await findChangelogPage(dir));
  }, 60000);

  test("should generate the changelog page from a snapshot directory", async () => {
    const dir = await createProject("snapshot", { source: "snapshot" });
    dirs.push(dir);
    await fs.writeFile(path.join(dir, "schema.graphql"), SCHEMA_V2);
    const snapshotDir = path.join(dir, ".graphql-markdown", "changelog");
    await fs.mkdir(snapshotDir, { recursive: true });
    const entry = {
      date: "2026-01-02T00:00:00.000Z",
      sdl: SCHEMA_V2,
      changes: [
        {
          type: "TYPE_ADDED",
          message: `Type '${ADDED_TYPE}' was added`,
          path: ADDED_TYPE,
          criticality: { level: "NON_BREAKING" },
        },
      ],
    };
    await fs.writeFile(
      path.join(snapshotDir, "2026-01-02T00-00-00.000Z-000000000000.json"),
      JSON.stringify(entry),
    );

    const output = await cli({ args: ["--force"], cwd: dir });
    expect(output).toMatchObject({ code: 0, error: null });

    expectChangelogPage(await findChangelogPage(dir));
  }, 60000);

  test("should show the new and updated badges of the latest snapshot entry", async () => {
    const dir = await createProject("badges", {
      source: "snapshot",
      badges: true,
    });
    dirs.push(dir);
    await fs.writeFile(path.join(dir, "schema.graphql"), SCHEMA_BADGES);
    const snapshotDir = path.join(dir, ".graphql-markdown", "changelog");
    await fs.mkdir(snapshotDir, { recursive: true });
    const entries = [
      ["2026-01-01T00-00-00.000Z-000000000000", BADGES_OLD_CHANGES],
      ["2026-01-02T00-00-00.000Z-000000000000", BADGES_NEW_CHANGES],
    ];
    for (const [name, changes] of entries) {
      await fs.writeFile(
        path.join(snapshotDir, `${name}.json`),
        JSON.stringify({
          date: `${name.slice(0, 10)}T00:00:00.000Z`,
          sdl: SCHEMA_BADGES,
          changes,
        }),
      );
    }

    const output = await cli({ args: ["--force"], cwd: dir });
    expect(output).toMatchObject({ code: 0, error: null });

    const comment = await findTypePage(dir, ADDED_TYPE);
    expect(comment).toMatch(/>new</);
    expect(comment).not.toMatch(/>updated</);
    // Post: updated type, with a new and an updated field.
    const post = await findTypePage(dir, "Post");
    expect(post).toMatch(/>updated</);
    expect(post).toMatch(/>new</);
    // Deprecation-only and description-only changes show no badge.
    for (const type of ["Author", "Tag"]) {
      const page = await findTypePage(dir, type);
      expect(page).not.toMatch(/>(new|updated)</);
    }
  }, 60000);

  test("should not follow a default snapshot folder linking out of the project", async () => {
    const dir = path.join(rootDir, `${SCRATCH_PREFIX}symlink`);
    const outside = `${dir}-outside`;
    dirs.push(dir, outside);
    await fs.rm(dir, { recursive: true, force: true });
    await fs.rm(outside, { recursive: true, force: true });
    await fs.mkdir(path.join(dir, ".graphql-markdown"), { recursive: true });
    await fs.mkdir(outside, { recursive: true });
    await fs.symlink(
      outside,
      path.join(dir, ".graphql-markdown", "changelog"),
      "dir",
    );
    // A data configuration file naming neither `file` nor `diff`.
    await fs.writeFile(
      path.join(dir, ".graphqlrc.yml"),
      `schema: schema.graphql
extensions:
  graphql-markdown:
    rootPath: ./${DOCS_DIR}
    baseURL: "."
    loaders:
      GraphQLFileLoader: "@graphql-tools/graphql-file-loader"
    changelog:
      source: snapshot
`,
    );
    await fs.writeFile(path.join(dir, "schema.graphql"), SCHEMA_V1);

    const update = await cli({ cmd: "changelog", args: ["update"], cwd: dir });
    expect(update.code).toBe(1);
    expect(update.stderr).toContain(
      "Replace the link by the real folder, with its files",
    );
    await expect(fs.readdir(outside)).resolves.toStrictEqual([]);

    const build = await cli({ args: ["--force"], cwd: dir });
    expect(build.code).toBe(0);
    expect(`${build.stdout}${build.stderr}`).toContain(
      "Replace the link by the real folder, with its files",
    );
    const pages = await fs.readdir(path.join(dir, DOCS_DIR), {
      recursive: true,
    });
    expect(
      pages.filter((entry) => {
        return /(^|[\\/])SCHEMA_CHANGELOG\.mdx?$/.test(entry);
      }),
    ).toStrictEqual([]);
  }, 60000);
});
