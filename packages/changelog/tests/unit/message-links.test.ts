import { escapeWithLinks } from "../../src/message-links";

const resolveLink = (name: string): string | undefined => {
  return name === "Project" ? "/types/project" : undefined;
};

describe("escapeWithLinks()", () => {
  test("links a token outside a code span", () => {
    expect(escapeWithLinks("Type 'Project' was added", resolveLink)).toBe(
      "Type '[Project](/types/project)' was added",
    );
  });

  test("does not link a token inside a code span", () => {
    expect(escapeWithLinks("Type `'Project'` was added", resolveLink)).toBe(
      "Type `'Project'` was added",
    );
  });

  test("links the token outside and not the one inside a code span", () => {
    expect(
      escapeWithLinks("Type `'Project'` and type 'Project'", resolveLink),
    ).toBe("Type `'Project'` and type '[Project](/types/project)'");
  });

  test("does not link a token inside a double-backtick span", () => {
    expect(
      escapeWithLinks("Type ``a ` 'Project'`` was added", resolveLink),
    ).toBe("Type ``a ` 'Project'`` was added");
  });

  test("treats an unclosed backtick as plain text", () => {
    expect(escapeWithLinks("A ` then type 'Project'", resolveLink)).toContain(
      "[Project](/types/project)",
    );
  });

  test("percent-encodes non-ASCII whitespace as UTF-8 bytes", () => {
    const resolve = (): string => {
      return "/a\u00A0b\u3000c d";
    };
    expect(escapeWithLinks("Type 'Project'", resolve)).toBe(
      "Type '[Project](/a%C2%A0b%E3%80%80c%20d)'",
    );
  });
});
