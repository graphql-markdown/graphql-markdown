import type { GeneratorOptions } from "@graphql-markdown/types";

import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { buildSchema } from "graphql";

vi.mock("../../../src/telemetry");

const { afterRenderFilesHook } = vi.hoisted(() => {
  return { afterRenderFilesHook: vi.fn() };
});

/** Virtual formatter exporting a lifecycle hook. */
vi.mock("mdx-parser-mock", () => {
  return { default: undefined, afterRenderFilesHook };
});

import { generateDocFromSchema } from "../../../src/generator";
import { getEvents, resetEvents } from "../../../src/events/emitter";
import { RenderFilesEvents } from "../../../src/events";

const schema = buildSchema(`
  type Query {
    id: ID
  }
`);

describe("formatter hooks across generations in one process", () => {
  let root: string;

  const generate = async (formatter?: string): Promise<void> => {
    await generateDocFromSchema({
      baseURL: "schema",
      linkRoot: "/",
      formatter,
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
    } as GeneratorOptions);
  };

  beforeEach(async () => {
    resetEvents();
    afterRenderFilesHook.mockClear();
    root = await mkdtemp(join(tmpdir(), "gqlmd-hook-reset-"));
    vi.spyOn(globalThis.console, "info").mockImplementation(() => {});
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  test("drops the previous formatter's hooks without a formatter", async () => {
    await generate("mdx-parser-mock");
    await generate();

    expect(afterRenderFilesHook).toHaveBeenCalledTimes(1);
  });

  test("keeps the hooks a user registered separately", async () => {
    const userHook = vi.fn();
    await generate("mdx-parser-mock");
    getEvents().on(RenderFilesEvents.AFTER_RENDER, userHook);

    await generate();
    await generate();

    expect(userHook).toHaveBeenCalledTimes(2);
  });
});
