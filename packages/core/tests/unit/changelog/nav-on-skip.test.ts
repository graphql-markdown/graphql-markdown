import type {
  DiffMethodConfig,
  GeneratorOptions,
} from "@graphql-markdown/types";

import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { buildSchema } from "graphql";

vi.mock("../../../src/diff");
import * as CoreDiff from "../../../src/diff";
vi.mock("../../../src/telemetry");

const { afterCheckDiffHook, afterRenderFilesHook, generateChangelogResult } =
  vi.hoisted(() => {
    return {
      afterCheckDiffHook: vi.fn(),
      afterRenderFilesHook: vi.fn(),
      generateChangelogResult: vi.fn(),
    };
  });

/** Virtual formatter standing for a preset building its navigation. */
vi.mock("mdx-parser-mock", () => {
  return { default: undefined, afterCheckDiffHook, afterRenderFilesHook };
});

vi.mock("@graphql-markdown/changelog", () => {
  return {
    generateChangelogResult,
    renderChangelogPage: () => {
      return "changelog";
    },
  };
});

import { existsSync } from "node:fs";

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

describe("navigation of a changelog page added to an unchanged schema", () => {
  let root: string;

  const generate = async (extra: Partial<GeneratorOptions>) => {
    resetEvents();
    afterRenderFilesHook.mockClear();
    return generateDocFromSchema({
      baseURL: "schema",
      linkRoot: "/",
      formatter: "mdx-parser-mock",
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

  /** A run where the diff module reports an unchanged schema. */
  const generateUnchanged = async (extra: Partial<GeneratorOptions> = {}) => {
    vi.mocked(CoreDiff.checkSchemaChanges).mockResolvedValueOnce({
      changed: false,
    } as Awaited<ReturnType<typeof CoreDiff.checkSchemaChanges>>);
    return generate({
      changelog: { source: "snapshot" },
      diffMethod: {
        module: "@graphql-markdown/diff",
        method: "SCHEMA-DIFF",
      } as DiffMethodConfig,
      ...extra,
    });
  };

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "gqlmd-changelog-nav-"));
    afterCheckDiffHook.mockReset();
    generateChangelogResult.mockResolvedValue({
      entries: [],
      source: "snapshot",
    });
    vi.spyOn(globalThis.console, "info").mockImplementation(() => {});
    vi.spyOn(globalThis.console, "warn").mockImplementation(() => {});
    // documentation generated before `changelog` was configured
    await generate({});
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  test("builds the navigation with all pages, then skips again", async () => {
    const first = await generateUnchanged();

    expect(first.skipped).toBe(false);
    expect(afterRenderFilesHook).toHaveBeenCalledTimes(1);
    const { data } = afterRenderFilesHook.mock.calls[0][0];
    expect(data.changelogPage).toBe("SCHEMA_CHANGELOG.mdx");
    expect(data.pages.flat().filter(Boolean)).toHaveLength(first.pages);
    expect(first.pages).toBeGreaterThan(0);
    // written even without any entry yet, so the run is forced only once
    expect(existsSync(join(root, "docs", "SCHEMA_CHANGELOG.mdx"))).toBe(true);

    const second = await generateUnchanged();

    expect(second.skipped).toBe(true);
    expect(afterRenderFilesHook).not.toHaveBeenCalled();
  });

  test("writes the page alone without a navigation hook", async () => {
    // no formatter: the pages have the `.md` extension
    await generate({ formatter: undefined });

    const run = await generateUnchanged({ formatter: undefined });

    expect(run.skipped).toBe(true);
    expect(existsSync(join(root, "docs", "SCHEMA_CHANGELOG.md"))).toBe(true);
  });

  test("does not regenerate when a diff hook vetoes generation", async () => {
    afterCheckDiffHook.mockImplementation((event: { output: boolean }) => {
      event.output = false;
    });

    const run = await generateUnchanged();

    expect(run.skipped).toBe(true);
    expect(afterRenderFilesHook).not.toHaveBeenCalled();
    expect(existsSync(join(root, "docs", "SCHEMA_CHANGELOG.mdx"))).toBe(true);
  });

  test("still skips when the changelog cannot be generated", async () => {
    generateChangelogResult.mockRejectedValue(new Error("no history"));

    const run = await generateUnchanged();

    expect(run.skipped).toBe(true);
    expect(afterRenderFilesHook).not.toHaveBeenCalled();
  });
});
