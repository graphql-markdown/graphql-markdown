import { MAX_MESSAGE_LENGTH, renderChangelog } from "../../src/render";
import type { ChangelogEntry } from "../../src/types";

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
