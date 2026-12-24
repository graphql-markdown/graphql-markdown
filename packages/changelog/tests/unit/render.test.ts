import { MAX_MESSAGE_LENGTH, renderChangelog } from "../../src/render";
import type { ChangelogEntry } from "../../src/types";

/** The marker line the page adds to the entries covered by the badges. */
const BADGED_ENTRY_MARKER = "*Latest changes*";

const change = (
  message: string,
  level: "BREAKING" | "DANGEROUS" | "SAFE" | "UNKNOWN" | "WEIRD",
) => {
  return {
    message,
    criticality: { level },
  } as ChangelogEntry["changes"][number];
};

describe("renderChangelog", () => {
  test("renders an empty history as title and notice", () => {
    expect(renderChangelog([])).toBe(
      "# Schema changes\n\n_No schema changes recorded._\n",
    );
  });

  test("renders the formatter title when provided", () => {
    const page = renderChangelog([], {
      formatMDXTitle: (title: string) => {
        return `TITLE:${title}`;
      },
    } as never);
    expect(page).toBe(
      "TITLE:Schema changes\n\n_No schema changes recorded._\n",
    );
  });

  test("renders groups in order with blank lines between sections", () => {
    const page = renderChangelog([
      {
        ref: "a",
        date: "2026-01-02",
        label: "v1",
        changes: [
          change("other", "UNKNOWN"),
          change("safe", "SAFE"),
          change("danger", "DANGEROUS"),
          change("break", "BREAKING"),
        ],
      },
    ]);
    expect(page).toBe(
      [
        "# Schema changes",
        "",
        "## v1",
        "",
        "### Breaking",
        "",
        "- break",
        "",
        "### Dangerous",
        "",
        "- danger",
        "",
        "### Safe",
        "",
        "- safe",
        "",
        "### Other",
        "",
        "- other",
        "",
      ].join("\n"),
    );
  });

  test("omits empty groups and renders entries without changes", () => {
    const page = renderChangelog([
      { ref: "a", date: "2026-01-02", changes: [] },
      {
        ref: "b",
        date: "2026-01-01",
        changes: [change("only safe", "SAFE")],
      },
    ]);
    expect(page).toBe(
      "# Schema changes\n\n## 2026-01-02\n\n_No changes._\n\n## 2026-01-01\n\n### Safe\n\n- only safe\n",
    );
    expect(page).not.toContain("### Breaking");
  });

  test("sorts newest first and keeps the input order for equal dates", () => {
    const page = renderChangelog([
      { ref: "1", date: "2026-01-01", label: "first", changes: [] },
      { ref: "2", date: "2026-03-01", label: "newest", changes: [] },
      { ref: "3", date: "2026-01-01", label: "second", changes: [] },
    ]);
    const order = [...page.matchAll(/^## (.*)$/gm)].map((m) => {
      return m[1];
    });
    expect(order).toEqual(["newest", "first", "second"]);
  });

  test("truncates only messages longer than the maximum length", () => {
    const exact = "a".repeat(MAX_MESSAGE_LENGTH);
    const longer = "b".repeat(MAX_MESSAGE_LENGTH + 1);
    const page = renderChangelog([
      {
        ref: "a",
        date: "2026-01-01",
        changes: [change(exact, "SAFE"), change(longer, "SAFE")],
      },
    ]);
    expect(page).toContain(`- ${exact}\n`);
    expect(page).toContain(`- ${"b".repeat(MAX_MESSAGE_LENGTH)}…\n`);
    expect(page).not.toContain("b".repeat(MAX_MESSAGE_LENGTH + 1));
  });

  test("collapses newlines and surrounding whitespace into one space", () => {
    const page = renderChangelog([
      {
        ref: "a",
        date: "2026-01-01",
        changes: [change("one  \n\t two\nthree x\ny", "SAFE")],
      },
    ]);
    expect(page).toContain("- one two three x y\n");
  });

  test("collapses CRLF, CR, and Unicode line breaks into one space", () => {
    const page = renderChangelog([
      {
        ref: "a",
        date: "2026-01-01",
        changes: [
          change("crlf\r\nhere", "SAFE"),
          change("cr\ronly", "SAFE"),
          change("ls\u2028sep", "SAFE"),
          change("ps\u2029sep", "SAFE"),
        ],
      },
    ]);
    expect(page).toContain("- crlf here\n");
    expect(page).toContain("- cr only\n");
    expect(page).toContain("- ls sep\n");
    expect(page).toContain("- ps sep\n");
  });

  test("renders unrecognized criticality levels under Other", () => {
    const page = renderChangelog([
      {
        ref: "a",
        date: "2026-01-01",
        changes: [change("weird change", "WEIRD")],
      },
    ]);
    expect(page).toContain("### Other\n\n- weird change");
  });

  test("does not split a surrogate pair when truncating", () => {
    const message = `${"a".repeat(MAX_MESSAGE_LENGTH - 1)}😀tail`;
    const page = renderChangelog([
      {
        ref: "a",
        date: "2026-01-01",
        changes: [change(message, "SAFE")],
      },
    ]);
    expect(page).toContain("…");
    expect(page).not.toMatch(
      /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/,
    );
  });

  test("strips control characters from labels", () => {
    const page = renderChangelog([
      { ref: "a", date: "2026-01-01", label: "v1\n# injected", changes: [] },
    ]);
    expect(page).toContain("## v1 # injected\n");
    expect(page).not.toContain("\n# injected");
  });
});

describe("renderChangelog entity links", () => {
  const entries = (message: string): ChangelogEntry[] => {
    return [
      {
        ref: "v1",
        date: "2026-01-01T00:00:00Z",
        changes: [change(message, "SAFE")],
      } as ChangelogEntry,
    ];
  };
  const resolve = (name: string): string | undefined => {
    return {
      Project: "/api/types/project",
      "@deprecated": "/api/directives/deprecated",
      "Odd (Name)": "/api/x y",
    }[name];
  };

  test("links a quoted type and keeps the member as plain text", () => {
    const page = renderChangelog(
      entries("Field 'Project.archived' was removed"),
      undefined,
      resolve,
    );
    expect(page).toContain(
      "Field '[Project](/api/types/project).archived' was removed",
    );
  });

  test("links directives written with their leading @", () => {
    const page = renderChangelog(
      entries("Directive '@deprecated' was added to object type 'Project'"),
      undefined,
      resolve,
    );
    expect(page).toContain(
      "Directive '[@deprecated](/api/directives/deprecated)' was added to object type '[Project](/api/types/project)'",
    );
  });

  test("leaves entities without a page as plain text", () => {
    const page = renderChangelog(
      entries("Type 'Gone' was removed"),
      undefined,
      resolve,
    );
    expect(page).toContain("Type 'Gone' was removed");
    expect(page).not.toContain("](");
  });

  test("percent-encodes characters that would end the link target", () => {
    const page = renderChangelog(
      entries("Type 'Project' changed"),
      undefined,
      () => {
        return "/a (b)/c d";
      },
    );
    expect(page).toContain("[Project](/a%20%28b%29/c%20d)");
  });

  test("escapes the text around a link like any message", () => {
    const page = renderChangelog(
      entries("Hostile {evil} <b> Type 'Project' text"),
      undefined,
      resolve,
    );
    expect(page).not.toContain("{evil}");
    expect(page).not.toContain("<b>");
    expect(page).toContain("[Project](/api/types/project)");
  });

  test("does not let a backtick before a link move a code span over raw markup", () => {
    const page = renderChangelog(
      entries("a ` Type 'Project' b ` <script>alert(1)</script> `"),
      undefined,
      resolve,
    );
    // Whatever the backtick pairing, the markup outside a code span is escaped.
    expect(page).not.toMatch(/(?<!\\)<script>/);
  });

  test("cannot forge a link placeholder from the message", () => {
    const page = renderChangelog(
      entries("x \uE0000\uE001 y \uE0007\uE001 Type 'Project'"),
      undefined,
      resolve,
    );
    expect(page).not.toContain("\uE000");
    expect(page.match(/\]\(/g)).toHaveLength(1);
  });

  test("renders no link without a resolver", () => {
    const page = renderChangelog(entries("Type 'Project' changed"));
    expect(page).not.toContain("](");
  });

  test("encodes brackets, braces, quotes, backslashes and pipes in the target", () => {
    const page = renderChangelog(
      entries("Type 'Project' changed"),
      undefined,
      () => {
        return "/a[b]{c}`d\"e'f\\g|h";
      },
    );
    expect(page).toContain("[Project](/a%5Bb%5D%7Bc%7D%60d%22e%27f%5Cg%7Ch)");
  });

  test("does not link unsafe URL schemes", () => {
    for (const url of [
      "javascript:alert(1)",
      "data:text/html,x",
      "JavaScript:x",
    ]) {
      const page = renderChangelog(
        entries("Type 'Project' changed"),
        undefined,
        () => {
          return url;
        },
      );
      expect(page).not.toContain("](");
    }
    const safe = renderChangelog(
      entries("Type 'Project' changed"),
      undefined,
      () => {
        return "https://example.com/p";
      },
    );
    expect(safe).toContain("[Project](https://example.com/p)");
  });

  test("does not link URLs containing control characters", () => {
    for (const url of [
      "\u0001javascript:x",
      "\tjavascript:x",
      " javascript:x",
      "/a\u0000b",
      "/a\u007Fb",
    ]) {
      const page = renderChangelog(
        entries("Type 'Project' changed"),
        undefined,
        () => {
          return url;
        },
      );
      expect(page).not.toContain("](");
    }
  });

  test("links a member path after field or argument but not a bare name", () => {
    const resolve = (name: string): string | undefined => {
      // Only a root field has a page of its own, and `Project` is not a root.
      return name.includes(".") ? undefined : `/api/${name.toLowerCase()}`;
    };
    const linked = renderChangelog(
      entries("Argument 'Project.archived.flag' was removed"),
      undefined,
      resolve,
    );
    expect(linked).toContain("[Project](/api/project)");
    const bare = renderChangelog(
      entries("Argument 'Project' was removed"),
      undefined,
      resolve,
    );
    expect(bare).not.toContain("](");
    const bareField = renderChangelog(
      entries("Field 'Project' was removed"),
      undefined,
      resolve,
    );
    expect(bareField).not.toContain("](");
    const type = renderChangelog(
      entries("Type 'Project' was removed"),
      undefined,
      resolve,
    );
    expect(type).toContain("[Project](/api/project)");
  });

  test("strips placeholder delimiters without a resolver too", () => {
    const page = renderChangelog(entries("a \uE0000\uE001 b"));
    expect(page).not.toContain("\uE000");
    expect(page).not.toContain("\uE001");
  });

  test("does not link quoted default values or enum values", () => {
    const page = renderChangelog(
      entries(
        "Default value 'Project' was added to argument 'x' on field 'Q.f'",
      ),
      undefined,
      resolve,
    );
    expect(page).not.toContain("](");
    const enumValue = renderChangelog(
      entries("Enum value 'Project' was added to enum 'E'"),
      undefined,
      resolve,
    );
    expect(enumValue).not.toContain("](");
  });
});

describe("renderChangelog badged entries", () => {
  const entries: ChangelogEntry[] = [
    {
      ref: "a",
      label: "v2",
      date: "2026-02-01",
      changes: [change("added A", "SAFE")],
    },
    {
      ref: "b",
      label: "v1",
      date: "2026-01-01",
      changes: [change("added B", "SAFE")],
    },
  ];

  test("marks only the given entries, with plain markdown", () => {
    const page = renderChangelog(entries, undefined, undefined, {
      badgedEntries: [entries[0]],
    });

    expect(page).toContain(`## v2\n\n${BADGED_ENTRY_MARKER}\n\n### Safe`);
    expect(page.split(BADGED_ENTRY_MARKER)).toHaveLength(2);
    expect(BADGED_ENTRY_MARKER).toMatch(/^\*[A-Za-z ]+\*$/);
  });

  test("is byte-identical without badged entries", () => {
    expect(renderChangelog(entries, undefined, undefined, {})).toBe(
      renderChangelog(entries),
    );
  });
});

/** Timeout of the tests handling large data, slow on a loaded machine. */
const LARGE_DATA_TIMEOUT_MS = 30_000;

describe("renderChangelog size", () => {
  test(
    "renders an entry with more changes than a call accepts arguments",
    () => {
      // Over 150,000 overflows Node's main thread; a test worker has a larger
      // stack, so it takes more to fail here.
      const count = 600_000;
      const changes = Array.from({ length: count }, (_, index) => {
        return {
          type: "FIELD_ADDED",
          message: `change ${index}`,
          criticality: { level: "SAFE" as const },
        };
      });
      const page = renderChangelog([
        { ref: "a", date: "2026-01-01", label: "2026-01-01", changes },
      ]);
      expect(page).toContain(`- change ${count - 1}`);
    },
    LARGE_DATA_TIMEOUT_MS,
  );
});
