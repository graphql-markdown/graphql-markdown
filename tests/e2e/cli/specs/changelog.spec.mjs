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
    return /(^|[\\/])changelog\.mdx?$/.test(entry);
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
});
