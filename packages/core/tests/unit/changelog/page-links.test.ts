import type {
  DiffMethodConfig,
  EntityLinkResolver,
  GeneratorOptions,
} from "@graphql-markdown/types";

import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";

import { buildSchema } from "graphql";

vi.mock("../../../src/diff");
import * as CoreDiff from "../../../src/diff";
vi.mock("../../../src/telemetry");

/** Virtual changelog package rendering a single link to the `Project` type. */
vi.mock("@graphql-markdown/changelog", () => {
  return {
    generateChangelogResult: async () => {
      return { entries: [], source: "snapshot" };
    },
    renderChangelogPage: (
      _entries: unknown,
      { resolveLink }: { resolveLink?: EntityLinkResolver },
    ) => {
      return `link:${resolveLink?.("Project")}`;
    },
  };
});

import { generateDocFromSchema } from "../../../src/generator";
import { resetEvents } from "../../../src/events/emitter";

const schema = buildSchema(`
  type Project {
    id: ID!
  }

  type Query {
    project: Project
  }
`);

describe("changelog page entity links", () => {
  let root: string;

  const generate = async (extra: Partial<GeneratorOptions>): Promise<void> => {
    resetEvents();
    await generateDocFromSchema({
      baseURL: "schema",
      linkRoot: "/",
      changelog: { source: "snapshot" },
      docOptions: {},
      metatags: [],
      onlyDocDirective: [],
      skipDocDirective: [],
      prettify: false,
      printTypeOptions: {},
      outputDir: join(root, "docs"),
      schemaLocation: "schema.graphql",
      tmpDir: join(root, "tmp"),
      preloadedSchema: schema,
      diffMethod: "FORCE",
      ...extra,
    } as GeneratorOptions);
  };

  /** The link of the changelog page and the URL of the page really written. */
  const readLinks = async (): Promise<{ link: string; page: string }> => {
    const outputDir = join(root, "docs");
    const files = await readdir(outputDir, { recursive: true });
    const page = files.find((file) => {
      return file.endsWith(join("objects", "project.md"));
    })!;
    const changelog = await readFile(
      join(outputDir, "SCHEMA_CHANGELOG.md"),
      "utf8",
    );
    return {
      link: changelog.replace("link:", ""),
      page: `/schema/${relative(outputDir, join(outputDir, page))
        .split(sep)
        .join("/")
        .replace(/\.md$/, "")}`,
    };
  };

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "gqlmd-changelog-links-"));
    vi.spyOn(globalThis.console, "info").mockImplementation(() => {});
    vi.spyOn(globalThis.console, "warn").mockImplementation(() => {});
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  describe.each([undefined, "natural" as const])(
    "with categorySort %s",
    (categorySort) => {
      test("links the page written by a full generation", async () => {
        await generate({ docOptions: { categorySort } });

        const { link, page } = await readLinks();

        expect(link).toBe(page);
      });

      test("links the existing page when generation is skipped", async () => {
        await generate({ docOptions: { categorySort } });
        vi.mocked(CoreDiff.checkSchemaChanges).mockResolvedValueOnce({
          changed: false,
        } as Awaited<ReturnType<typeof CoreDiff.checkSchemaChanges>>);

        await generate({
          docOptions: { categorySort },
          diffMethod: {
            module: "@graphql-markdown/diff",
            method: "SCHEMA-DIFF",
          } as DiffMethodConfig,
        });

        const { link, page } = await readLinks();

        expect(link).toBe(page);
      });
    },
  );
});
