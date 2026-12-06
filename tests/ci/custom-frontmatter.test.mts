import { ReflectionKind } from "typedoc";
import { MarkdownPageEvent } from "typedoc-plugin-markdown";
import { describe, expect, test } from "vitest";

import { load } from "../../packages/tooling-config/typedoc/custom-frontmatter.mjs";

type Handler = (event: Record<string, unknown>) => void;

/** Register the plugin on a fake app and return the BEGIN page handler. */
const registerHandler = (): Handler => {
  const handlers = new Map<string, Handler>();
  load({
    renderer: {
      on: (name: string, handler: Handler) => {
        return handlers.set(name, handler);
      },
    },
  } as never);
  const handler = handlers.get(MarkdownPageEvent.BEGIN);
  if (!handler) throw new Error("BEGIN handler not registered");
  return handler;
};

const pageEvent = (
  model: Record<string, unknown>,
  { reflection = true, frontmatter = {} } = {},
): Record<string, unknown> & { frontmatter: Record<string, unknown> } => {
  return {
    isReflectionEvent: () => {
      return reflection;
    },
    model,
    frontmatter,
  } as Record<string, unknown> & { frontmatter: Record<string, unknown> };
};

describe("custom-frontmatter load()", () => {
  const handler = registerHandler();

  test("gives the project page a title and the first sidebar position", () => {
    const event = pageEvent({ kind: ReflectionKind.Project, name: "api" });
    handler(event);

    expect(event.frontmatter).toEqual({ title: "api", sidebar_position: 1 });
  });

  test("keeps the full name for a package module", () => {
    const event = pageEvent({
      kind: ReflectionKind.Module,
      name: "@graphql-markdown/core",
      parent: { kind: ReflectionKind.Project },
    });
    handler(event);

    expect(event.frontmatter).toEqual({ title: "@graphql-markdown/core" });
  });

  test("uses the basename for a nested module", () => {
    const event = pageEvent({
      kind: ReflectionKind.Module,
      name: "core/utils",
      parent: { kind: ReflectionKind.Module },
    });
    handler(event);

    expect(event.frontmatter).toEqual({ title: "utils" });
  });

  test("uses the basename for non-reflection pages and no sidebar position", () => {
    const event = pageEvent(
      { kind: ReflectionKind.Project, name: "a/b" },
      { reflection: false },
    );
    handler(event);

    expect(event.frontmatter).toEqual({ title: "b" });
  });

  test("lets existing frontmatter win", () => {
    const event = pageEvent(
      { kind: ReflectionKind.Project, name: "api" },
      { frontmatter: { title: "Custom", sidebar_position: 9 } },
    );
    handler(event);

    expect(event.frontmatter).toEqual({ title: "Custom", sidebar_position: 9 });
  });
});
