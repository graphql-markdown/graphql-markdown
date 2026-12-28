import { describe, it, expect, vi, beforeEach } from "vitest";
import type { ApiNavigationLeaf } from "../../app/composables/useApiNavigation";
import type { ApiSinglePageBucket } from "../../app/composables/useApiSinglePage";

vi.mock("shiki", () => {
  return {
    codeToHtml: vi.fn(async (code: string) => {
      return `<pre>${code}</pre>`;
    }),
  };
});

const createRef = (value: unknown) => {
  return { value };
};
const createComputed = (getter: () => unknown) => {
  return { value: getter() };
};

const mockUseAsyncData = vi.fn();
const mockUseAppConfig = vi.fn();
const mockQueryCollection = vi.fn();

globalThis.useAsyncData = mockUseAsyncData;
globalThis.useAppConfig = mockUseAppConfig;
globalThis.queryCollection = mockQueryCollection;
globalThis.computed = createComputed;

const { useApiSinglePage, useApiSinglePageNavigation, useChangelogPath } =
  await import("../../app/composables/useApiSinglePage");

/** A minimal but realistic MDC body: a GraphQL definition, a description, and one `h3` section. */
const pageBody = (
  definitionCode: string,
  description: string,
  options: { deprecatedNotice?: unknown } = {},
) => {
  const value: unknown[] = [];
  if (options.deprecatedNotice) value.push(options.deprecatedNotice);
  value.push(["pre", { language: "graphql", code: definitionCode }]);
  value.push(description);
  value.push(["h3", { id: "fields" }, "Fields"]);
  value.push("field docs");
  return { value };
};

const setUpPages = (
  pages: {
    path: string;
    title: string;
    kind?: string;
    body: { value: unknown[] };
  }[],
) => {
  mockQueryCollection.mockReturnValue({
    order: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    all: vi.fn().mockResolvedValue(
      pages.map((page) => {
        return { ...page, meta: { kind: page.kind } };
      }),
    ),
  });

  mockUseAsyncData.mockImplementation(
    async (_key: string, callback: () => Promise<unknown>) => {
      return callback().then((data) => {
        return { data: createRef(data) };
      });
    },
  );

  mockUseAppConfig.mockReturnValue({
    gqlmd: {
      baseURL: "api-reference",
      shikiTheme: "github-dark",
      singlePage: true,
    },
  });
};

describe("useApiSinglePage", () => {
  beforeEach(() => {
    mockUseAsyncData.mockClear();
    mockUseAppConfig.mockClear();
    mockQueryCollection.mockClear();
  });

  it("groups directives in their own bucket after types", async () => {
    setUpPages([
      {
        path: "/api-reference/directives-deprecated",
        title: "deprecated",
        kind: "directives",
        body: pageBody("directive @deprecated on FIELD", "Deprecated."),
      },
      {
        path: "/api-reference/objects-user",
        title: "User",
        kind: "objects",
        body: pageBody("type User { id: ID! }", "A user."),
      },
    ]);

    const { buckets } = await useApiSinglePage();

    expect(
      buckets.value.map((bucket: ApiSinglePageBucket) => {
        return [bucket.id, bucket.title];
      }),
    ).toEqual([
      ["types", "Types"],
      ["directives", "Directives"],
    ]);
  });

  it("groups entries into Queries, Mutations, Types buckets, in that order, omitting empty buckets", async () => {
    setUpPages([
      {
        path: "/api-reference/get-user",
        title: "GetUser",
        kind: "queries",
        body: pageBody("type Query { getUser: User }", "Fetch a user."),
      },
      {
        path: "/api-reference/user",
        title: "User",
        kind: "objects",
        body: pageBody("type User { id: ID! }", "A user."),
      },
      {
        path: "/api-reference/id",
        title: "ID",
        kind: "scalars",
        body: pageBody("scalar ID", "An ID."),
      },
    ]);

    const { buckets } = await useApiSinglePage();
    const bucketIds = buckets.value.map((bucket: ApiSinglePageBucket) => {
      return bucket.id;
    });

    // No mutations/subscriptions in the fixture, so those buckets are absent
    // rather than rendered empty.
    expect(bucketIds).toEqual(["queries", "types"]);

    const queries = buckets.value.find((bucket: ApiSinglePageBucket) => {
      return bucket.id === "queries";
    })!;
    expect(
      queries.entries.map((entry) => {
        return entry.title;
      }),
    ).toEqual(["GetUser"]);

    const types = buckets.value.find((bucket: ApiSinglePageBucket) => {
      return bucket.id === "types";
    })!;
    // Objects and scalars share the flat "types" bucket, sorted alphabetically.
    expect(
      types.entries.map((entry) => {
        return entry.title;
      }),
    ).toEqual(["ID", "User"]);
  });

  it("returns empty buckets without querying when disabled", async () => {
    setUpPages([
      {
        path: "/api-reference/user",
        title: "User",
        kind: "objects",
        body: pageBody("type User { id: ID! }", "A user."),
      },
    ]);

    const { buckets } = await useApiSinglePage(false);

    expect(buckets.value).toEqual([]);
    expect(mockQueryCollection).not.toHaveBeenCalled();
    expect(mockUseAsyncData.mock.calls[0][0]).toBe(
      "api-reference-single-page-disabled",
    );
  });

  it("reads the anchor id from the page's own (already-unique) path segment", async () => {
    // @graphql-markdown/core's flat-hierarchy renderer already disambiguates
    // a same-named query and type by prefixing the generated *filename*
    // itself with the entity kind (`queries-user.mdx` vs `objects-user.mdx`)
    // — so by the time pages reach here their paths are already distinct;
    // this composable must not add a second prefix on top of that one.
    setUpPages([
      {
        path: "/api-reference/queries-user",
        title: "user",
        kind: "queries",
        body: pageBody("type Query { user: User }", "Fetch a user."),
      },
      {
        path: "/api-reference/objects-user",
        title: "User",
        kind: "objects",
        body: pageBody("type User { id: ID! }", "A user."),
      },
    ]);

    const { buckets } = await useApiSinglePage();
    const anchorIds = buckets.value.flatMap((bucket: ApiSinglePageBucket) => {
      return bucket.entries.map((entry) => {
        return entry.anchorId;
      });
    });

    expect(new Set(anchorIds).size).toBe(anchorIds.length);
    expect(anchorIds).toContain("queries-user");
    expect(anchorIds).toContain("objects-user");
  });

  it("carries the schema-kind badge label per entry", async () => {
    setUpPages([
      {
        path: "/api-reference/id",
        title: "ID",
        kind: "scalars",
        body: pageBody("scalar ID", "An ID."),
      },
    ]);

    const { buckets } = await useApiSinglePage();
    const entry = buckets.value[0]!.entries[0]!;

    expect(entry.kindLabel).toBe("SCALAR");
  });

  it("flags a deprecated entry and carries its reason", async () => {
    setUpPages([
      {
        path: "/api-reference/legacy-project",
        title: "LegacyProject",
        kind: "objects",
        body: pageBody("type LegacyProject { id: ID! }", "An old project.", {
          deprecatedNotice: [
            "api-deprecation",
            {},
            ["p", {}, "Replaced by ", ["code", {}, "Project"], "."],
          ],
        }),
      },
    ]);

    const { buckets } = await useApiSinglePage();
    const entry = buckets.value[0]!.entries[0]!;

    expect(entry.isDeprecated).toBe(true);
    expect(entry.deprecationReason?.text).toBe("Replaced by Project.");
  });

  it("highlights the SDL definition into a definition card", async () => {
    setUpPages([
      {
        path: "/api-reference/id",
        title: "ID",
        kind: "scalars",
        body: pageBody("scalar ID", "An ID."),
      },
    ]);

    const { buckets } = await useApiSinglePage();
    const entry = buckets.value[0]!.entries[0]!;

    expect(entry.definitionCard?.code).toBe("scalar ID");
    expect(entry.definitionCard?.html).toContain("scalar ID");
  });
});

describe("useApiSinglePageNavigation", () => {
  it("appends a route link to the standalone changelog page", () => {
    const nav = useApiSinglePageNavigation(
      [],
      undefined,
      "/api-reference/schema_changelog",
    );
    expect(nav).toEqual([
      {
        title: "Changelog",
        path: "/api-reference/schema_changelog",
        isDeprecated: false,
      },
    ]);
  });

  it("adds no changelog link when there is no changelog page", () => {
    expect(useApiSinglePageNavigation([])).toEqual([]);
  });

  it("builds an anchor tree whose leaves link to in-page hashes, not routes", () => {
    const buckets: ApiSinglePageBucket[] = [
      {
        id: "queries",
        title: "Queries",
        entries: [
          {
            anchorId: "queries-get-user",
            title: "GetUser",
            kindLabel: "QUERY",
            isDeprecated: false,
            sections: [],
          },
        ],
      },
    ];

    const nav = useApiSinglePageNavigation(buckets);

    expect(nav).toHaveLength(1);
    const branch = nav[0] as {
      title: string;
      children: { title: string; path: string }[];
    };
    expect(branch.title).toBe("Queries");
    expect(branch.children[0]!.path).toBe("#queries-get-user");
  });

  it("links entries through the given path builder, away from the single page", () => {
    const nav = useApiSinglePageNavigation(
      [
        {
          id: "types",
          title: "Types",
          entries: [
            {
              anchorId: "objects-user",
              title: "User",
              kindLabel: "OBJECT",
              isDeprecated: false,
              sections: [],
            },
          ],
        },
      ],
      undefined,
      undefined,
      (anchorId) => {
        return `/api-reference#${anchorId}`;
      },
    );
    const [leaf] = (nav[0] as { children: ApiNavigationLeaf[] }).children;
    expect(leaf!.path).toBe("/api-reference#objects-user");
  });

  it("badges new and updated entries, deprecated winning", () => {
    const entry = (
      anchorId: string,
      isDeprecated: boolean,
      changeBadge?: "new" | "updated",
    ) => {
      return {
        anchorId,
        title: anchorId,
        kindLabel: "OBJECT",
        isDeprecated,
        changeBadge,
        sections: [],
      };
    };
    const nav = useApiSinglePageNavigation([
      {
        id: "types",
        title: "Types",
        entries: [
          entry("a", false, "new"),
          entry("b", false, "updated"),
          entry("c", true, "updated"),
        ],
      },
    ]);
    const leaves = (nav[0] as { children: ApiNavigationLeaf[] }).children;

    expect(leaves[0]!.badge).toEqual({
      label: "new",
      color: "success",
      variant: "solid",
    });
    expect(leaves[0]!["aria-label"]).toBe("a (new)");
    expect(leaves[1]!.badge?.label).toBe("updated");
    expect(leaves[2]!.badge?.label).toBe("deprecated");
  });

  it("labels only deprecated leaves for screen readers", () => {
    const entry = (anchorId: string, title: string, isDeprecated: boolean) => {
      return {
        anchorId,
        title,
        kindLabel: "QUERY",
        isDeprecated,
        sections: [],
      };
    };
    const nav = useApiSinglePageNavigation([
      {
        id: "queries",
        title: "Queries",
        entries: [entry("a", "Legacy", true), entry("b", "Current", false)],
      },
    ]);
    const children = (nav[0] as { children: { "aria-label"?: string }[] })
      .children;
    expect(children[0]!["aria-label"]).toBe("Legacy (deprecated)");
    expect(children[1]!["aria-label"]).toBeUndefined();
  });

  describe("active flag", () => {
    const buckets: ApiSinglePageBucket[] = [
      {
        id: "queries",
        title: "Queries",
        entries: [
          {
            anchorId: "queries-get-user",
            title: "GetUser",
            kindLabel: "QUERY",
            isDeprecated: false,
            sections: [],
          },
          {
            anchorId: "queries-list-users",
            title: "ListUsers",
            kindLabel: "QUERY",
            isDeprecated: false,
            sections: [],
          },
        ],
      },
    ];
    const activeFlags = (activeAnchor?: string) => {
      const nav = useApiSinglePageNavigation(buckets, activeAnchor);
      return (nav[0] as { children: { active?: boolean }[] }).children.map(
        (leaf) => {
          return leaf.active;
        },
      );
    };

    it("marks only the matching leaf active and the others explicitly false", () => {
      expect(activeFlags("queries-list-users")).toEqual([false, true]);
    });

    it("marks every leaf false when no anchor is active", () => {
      expect(activeFlags(undefined)).toEqual([false, false]);
    });
  });
});

describe("useChangelogPath", () => {
  const withPages = (paths: string[]): void => {
    mockQueryCollection.mockReturnValue({
      select: vi.fn().mockReturnThis(),
      all: vi.fn().mockResolvedValue(
        paths.map((path) => {
          return { path };
        }),
      ),
    });
    mockUseAsyncData.mockImplementation(
      async (_key: string, callback: () => Promise<unknown>) => {
        return callback().then((data) => {
          return { data: createRef(data) };
        });
      },
    );
  };

  it("returns the changelog page of the schema being browsed", async () => {
    withPages([
      "/api-reference/schema_changelog",
      "/api-reference/types/objects/project",
    ]);
    const path = await useChangelogPath(() => {
      return "/api-reference/types/objects/project";
    });
    expect(path.value).toBe("/api-reference/schema_changelog");
  });

  it("ignores a schema type named schema_changelog", async () => {
    withPages(["/api-reference/types/objects/schema_changelog"]);
    const path = await useChangelogPath(() => {
      return "/api-reference";
    });
    expect(path.value).toBeUndefined();
  });

  it("picks the nearest changelog on a site with several schemas", async () => {
    withPages(["/docs/a/schema_changelog", "/docs/b/schema_changelog"]);
    const path = await useChangelogPath(() => {
      return "/docs/b/types/objects/user";
    });
    expect(path.value).toBe("/docs/b/schema_changelog");
  });

  it("finds a changelog written at the site root", async () => {
    withPages(["/schema_changelog"]);
    const path = await useChangelogPath(() => {
      return "/types/objects/project";
    });
    expect(path.value).toBe("/schema_changelog");
  });

  it("returns undefined when no changelog was generated", async () => {
    withPages(["/api-reference/types/objects/project"]);
    const path = await useChangelogPath(() => {
      return "/api-reference";
    });
    expect(path.value).toBeUndefined();
  });
});
