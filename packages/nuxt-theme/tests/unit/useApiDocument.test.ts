import { describe, it, expect } from "vitest";
import * as apiDocument from "../../app/utils/api-document";

const createComputed = (getter: () => unknown) => {
  return {
    get value() {
      return getter();
    },
  };
};

// Nuxt auto-imports used by the composable.
Object.assign(globalThis, {
  computed: createComputed,
  findDeprecationNotice: apiDocument.findDeprecationNotice,
  codeColumnNodeIndexes: apiDocument.codeColumnNodeIndexes,
  withoutDeprecationNotice: apiDocument.withoutDeprecationNotice,
  toRenderableNode: apiDocument.toRenderableNode,
  splitDocumentSections: apiDocument.splitDocumentSections,
});

const { useApiDocument } = await import("../../app/composables/useApiDocument");

const body = (...value: unknown[]) => {
  return { value };
};

describe("useApiDocument", () => {
  it("returns empty results when there is no page", () => {
    const result = useApiDocument({ value: null });

    expect(result.documentBody.value).toEqual([]);
    expect(result.deprecationReason.value).toBeUndefined();
    expect(result.document.value).toEqual({ lead: undefined, sections: [] });
  });

  it("tolerates a page without a body", () => {
    const result = useApiDocument({ value: { title: "T" } });

    expect(result.documentBody.value).toEqual([]);
    expect(result.document.value.lead).toBeUndefined();
  });

  it("splits the body into a lead and h3 sections", () => {
    const page = {
      title: "Query",
      body: body(
        ["pre", { language: "graphql", code: "type A" }],
        ["p", {}, "description"],
        ["h3", { id: "fields" }, "Fields"],
        ["p", {}, "field docs"],
        ["h3", {}, "Other"],
      ),
    };
    const { document, documentBody } = useApiDocument({ value: page });

    expect(documentBody.value).toHaveLength(5);
    expect(document.value.lead?.title).toBe("Query");
    expect(document.value.lead?.body.value).toHaveLength(2);
    expect(
      document.value.sections.map((s) => {
        return s.id;
      }),
    ).toEqual(["fields", "section-1"]);
    expect(document.value.sections[0].title).toBe("Fields");
    expect(document.value.sections[0].document.title).toBe("Query");
    expect(document.value.sections[0].document.body.value).toHaveLength(1);
  });

  it("moves the example section to the code column", () => {
    const page = {
      body: body(
        ["pre", { language: "graphql", code: "type A" }],
        ["h3", { id: "example" }, "Example"],
        ["pre", { language: "graphql", code: "{}" }],
        ["h3", { id: "fields" }, "Fields"],
      ),
    };
    const { document } = useApiDocument({ value: page });

    expect(
      document.value.sections.map((s) => {
        return s.id;
      }),
    ).toEqual(["fields"]);
  });

  it("exposes a structurally detected deprecation reason", () => {
    const link = ["a", { href: "/p" }, ["code", {}, "Project"]];
    const notice = ["api-deprecation", {}, ["p", {}, "Use ", link, "."]];
    const page = {
      body: body(
        ["p", {}, "Lead"],
        notice,
        ["pre", { language: "graphql", code: "type A" }],
        ["p", {}, "after"],
      ),
    };
    const { deprecationReason, document } = useApiDocument({ value: page });

    expect(deprecationReason.value?.text).toBe("Use Project.");
    expect(deprecationReason.value?.nodes).toContainEqual(link);
    expect(
      document.value.lead?.body.value.some((node: unknown) => {
        return Array.isArray(node) && node[0] === "UAlert";
      }),
    ).toBe(false);
    expect(document.value.lead?.body.value).toHaveLength(3);
  });

  it("detects the legacy aside without the badge text", () => {
    const aside = [
      "aside",
      { className: ["api-deprecation-callout"] },
      ["span", { className: ["api-deprecated-badge"] }, "deprecated"],
      ["span", { className: ["api-deprecation-message"] }, "Use B"],
    ];
    const found = apiDocument.findDeprecationNotice({
      value: [aside, ["pre", {}]] as never,
    });

    expect(found?.text).toBe("Use B");
  });

  it("finds no notice without a deprecation element", () => {
    expect(
      useApiDocument({
        value: { body: body(["p", {}, "Replaced by B"], ["pre", {}]) },
      }).deprecationReason.value,
    ).toBeUndefined();
  });
});

describe("findChangeBadge", () => {
  const mark = (suffix: string, text: string) => {
    return [
      "mark",
      { className: ["gqlmd-mdx-badge", `gqlmd-mdx-badge-${suffix}`] },
      text,
    ];
  };
  const find = (...value: unknown[]) => {
    return apiDocument.findChangeBadge({ value: value as never });
  };

  it("finds the type badge in the tags line", () => {
    expect(find(["p", {}, mark("new", "new")], ["pre", {}])).toBe("new");
    expect(find(["p", {}, mark("updated", "updated")], ["pre", {}])).toBe(
      "updated",
    );
  });

  it("ignores member badges after the definition", () => {
    expect(
      find(["p", {}, "text"], ["pre", {}], ["ul", {}, mark("new", "new")]),
    ).toBeUndefined();
  });

  it("finds the change badge next to a deprecated badge", () => {
    expect(
      find(
        ["p", {}, mark("deprecated", "deprecated"), mark("updated", "updated")],
        ["pre", {}],
      ),
    ).toBe("updated");
  });

  it("returns undefined without a change badge or body", () => {
    expect(find(["p", {}, "x"], ["pre", {}])).toBeUndefined();
    expect(apiDocument.findChangeBadge(undefined)).toBeUndefined();
  });

  it("is keyed on the class, not the label text", () => {
    expect(find(["p", {}, mark("new", "NEW")], ["pre", {}])).toBe("new");
    expect(find(["p", {}, mark("other", "new")], ["pre", {}])).toBeUndefined();
  });
});

describe("BADGE_STYLES", () => {
  it("colours change badges success and info", () => {
    expect(apiDocument.BADGE_STYLES["gqlmd-mdx-badge-new"]).toEqual({
      color: "success",
      variant: "subtle",
    });
    expect(apiDocument.BADGE_STYLES["gqlmd-mdx-badge-updated"]).toEqual({
      color: "info",
      variant: "subtle",
    });
  });
});

describe("extractAnchor", () => {
  it("splits a trailing {#id} marker", () => {
    expect(apiDocument.extractAnchor("Title  {#my-id} ")).toEqual({
      id: "my-id",
      text: "Title",
    });
    expect(apiDocument.extractAnchor("{#only}")).toEqual({
      id: "only",
      text: "",
    });
  });

  it("returns null without a valid marker", () => {
    expect(apiDocument.extractAnchor("Title")).toBeNull();
    expect(apiDocument.extractAnchor("Title {#}")).toBeNull();
    expect(apiDocument.extractAnchor("{#a} tail")).toBeNull();
  });

  it("stays linear on adversarial input", () => {
    const evil = " ".repeat(100000) + "{#";
    const start = Date.now();
    expect(apiDocument.extractAnchor(evil)).toBeNull();
    expect(Date.now() - start).toBeLessThan(1000);
  });
});

describe("toRenderableNode deprecation callout", () => {
  const badge = ["span", { className: ["api-deprecated-badge"] }, "deprecated"];
  const slotOf = (node: any) => {
    expect(node[0]).toBe("UAlert");
    expect(node[1].description).toBeUndefined();
    expect(node[2][0]).toBe("template");
    expect(node[2][1]).toEqual({ "v-slot:description": "" });

    return node[2].slice(2);
  };

  it("keeps links and inline code of a block notice", () => {
    const link = ["a", { href: "/url" }, ["code", {}, "ProjectStatus"]];
    const node = [
      "api-deprecation",
      {},
      ["p", {}, "Replaced by ", link, " enum, or ", ["code", {}, "X"]],
    ];
    const slot = slotOf(apiDocument.toRenderableNode(node as never));

    expect(slot).toContainEqual(link);
    expect(slot).toContainEqual(["code", {}, "X"]);
  });

  it("keeps plain text and never includes the badge", () => {
    const slot = slotOf(
      apiDocument.toRenderableNode([
        "aside",
        { className: ["api-deprecation-callout"] },
        badge,
        ["span", { className: ["api-deprecation-message"] }, "Use B"],
      ] as never),
    );

    expect(slot).toEqual(["Use B"]);
  });

  it("does not leak the badge text when the message is missing", () => {
    const slot = slotOf(
      apiDocument.toRenderableNode([
        "aside",
        { className: ["api-deprecation-callout"] },
        badge,
      ] as never),
    );

    expect(slot).toEqual([]);
  });
});
