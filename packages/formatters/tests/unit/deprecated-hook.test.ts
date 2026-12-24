import { log } from "@graphql-markdown/logger";
import type {
  OutputAdapter,
  RenderTypeEntitiesEvent,
} from "@graphql-markdown/types";

import { createDeprecatedRenderHook } from "../../src/output";

vi.mock("@graphql-markdown/logger", async (importOriginal) => {
  return {
    ...(await importOriginal<Record<string, unknown>>()),
    log: vi.fn(),
  };
});

/** Same literal core reads to detect the alias. */
const DEPRECATED_ALIAS_OF = "transformRenderedPageAlias";

const PAGE_PATH = "/docs/page.md";

const createAdapter = (content: string | undefined): OutputAdapter => {
  return {
    readFile: vi.fn().mockResolvedValue(content),
    writeFile: vi.fn().mockResolvedValue(undefined),
  } as unknown as OutputAdapter;
};

/** A render event as the generator emits it; `data` overrides its payload. */
const eventFor = (
  outputAdapter: OutputAdapter,
  data: Partial<RenderTypeEntitiesEvent["data"]> = {},
): RenderTypeEntitiesEvent => {
  return {
    data: {
      filePath: PAGE_PATH,
      outputDir: "/docs",
      baseURL: "graphql",
      name: "Page",
      outputAdapter,
      ...data,
    },
    defaultPrevented: false,
    propagationStopped: false,
    defaultAction: undefined,
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
    runDefaultAction: vi.fn(),
  };
};

describe("createDeprecatedRenderHook", () => {
  beforeEach(() => {
    vi.mocked(log).mockClear();
  });

  it("rewrites the written page and warns once per preset", async () => {
    const transform = vi.fn((content: string) => {
      return `${content}!`;
    });
    const hook = createDeprecatedRenderHook("alias-once", transform);
    const adapter = createAdapter("page");

    await hook(eventFor(adapter));
    await hook(eventFor(adapter));

    expect(adapter.writeFile).toHaveBeenCalledWith(PAGE_PATH, "page!");
    expect(transform).toHaveBeenCalledWith("page", {
      filePath: PAGE_PATH,
      outputDir: "/docs",
      baseURL: "graphql",
    });
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(
      '"afterRenderTypeEntitiesHook" from "@graphql-markdown/formatters/alias-once" is deprecated and will be removed in a future version. Use "transformRenderedPage" instead.',
      "warn",
    );
  });

  it("does not write when the content is unchanged or unreadable", async () => {
    const hook = createDeprecatedRenderHook("alias-noop", (content) => {
      return content;
    });
    const unchanged = createAdapter("page");
    const unreadable = createAdapter(undefined);

    await hook(eventFor(unchanged));
    await hook(eventFor(unreadable));

    expect(unchanged.writeFile).not.toHaveBeenCalled();
    expect(unreadable.writeFile).not.toHaveBeenCalled();
  });

  it("ignores an event without the path of a written page", async () => {
    const hook = createDeprecatedRenderHook("alias-before", (content) => {
      return `${content}!`;
    });
    const adapter = createAdapter("page");

    await hook(eventFor(adapter, { filePath: undefined }));

    expect(adapter.readFile).not.toHaveBeenCalled();
    expect(adapter.writeFile).not.toHaveBeenCalled();
  });

  it("exposes the aliased transform", () => {
    const transform = (content: string) => {
      return content;
    };
    const hook = createDeprecatedRenderHook("alias-marker", transform);

    expect(
      (hook as unknown as Record<string, unknown>)[DEPRECATED_ALIAS_OF],
    ).toBe(transform);
  });
});
