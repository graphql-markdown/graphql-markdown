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

  describe("message formats of the diff modules", () => {
    const pages: ReadonlySet<string> = new Set([
      "Project",
      "Folder",
      "Node",
      "Status",
      "Query",
      "@example",
      "@deprecated",
    ]);
    const resolve = (name: string): string | undefined => {
      return pages.has(name) ? `/${name.replace("@", "")}` : undefined;
    };
    /** Names of the entities linked in the escaped message, in order. */
    const linked = (message: string): string[] => {
      return Array.from(
        escapeWithLinks(message, resolve).matchAll(/\[([@\w]+)\]\(\//g),
        (match) => {
          return match[1]!;
        },
      );
    };

    test.each([
      ["Enum value 'Status.A' was added", ["Status"]],
      ["Enum value 'Status.A' (deprecated) was removed", ["Status"]],
      ["Enum value 'Status.A' was deprecated with reason 'x'", ["Status"]],
      ["Deprecation reason was removed from enum value 'Status.A'", ["Status"]],
      [
        "Directive '@deprecated' was added to enum value 'Status.A'",
        ["@deprecated", "Status"],
      ],
      ["Argument 'Query.search(query:)' of type 'Int' was added", ["Query"]],
      ["Argument '@example(value:)' was added", ["@example"]],
      ["Location 'FIELD' was added to directive '@example'", ["@example"]],
      [
        "Member 'Folder' was added to Union type 'Project'",
        ["Folder", "Project"],
      ],
      [
        "Member 'Folder' was removed from Union type 'Project'",
        ["Folder", "Project"],
      ],
      ["'Folder' object implements 'Node' interface", ["Folder", "Node"]],
      [
        "'Folder' object type no longer implements 'Node' interface",
        ["Folder", "Node"],
      ],
      ["'Folder' kind changed from 'OBJECT' to 'INTERFACE'", ["Folder"]],
      [
        "Field 'Project.a' changed type from 'Folder' to '[Node!]!'",
        ["Project", "Folder", "Node"],
      ],
      [
        "Input field 'Project.a' of type '[Folder!]' was added",
        ["Project", "Folder"],
      ],
      [
        "Argument 'Project.a(b:)' changed type from '[Folder]!' to 'Node'",
        ["Project", "Folder", "Node"],
      ],
      [
        "Schema query root type was changed from 'Project' to 'Folder'",
        ["Project", "Folder"],
      ],
      ["Schema mutation type was set to 'Project'.", ["Project"]],
      [
        "Argument 'arg' was added to '@example' on field 'Project.a'",
        ["@example", "Project"],
      ],
      ["Description 'x' was added to enum value 'Status.A'", ["Status"]],
      ["Description 'x' was removed from input field 'Project.a'", ["Project"]],
      ["Description 'x' was removed from object type 'Project'", ["Project"]],
      ["Description 'x' on type 'Project' has changed to 'y'", ["Project"]],
      [
        "Description for enum value 'Status.A' changed from 'x' to 'y'",
        ["Status"],
      ],
      [
        "Deprecation reason on field 'Project.a' has changed from 'x' to 'y'",
        ["Project"],
      ],
    ])("links the entities of %s", (message, expected) => {
      expect(linked(message)).toStrictEqual(expected);
    });

    test("keeps the wrappers and the member path around the link", () => {
      expect(
        escapeWithLinks(
          "Argument '@example(value:)' changed type from 'Int' to '[Folder!]!'",
          resolve,
        ),
      ).toBe(
        "Argument '[@example](/example)(value:)' changed type from 'Int' to '[[Folder](/Folder)!]!'",
      );
    });

    test.each([
      ["Enum value 'Project' was added", []],
      ["Member 'Folder' is here", []],
      ["Field 'Project.a' default value '[Project]' was added", ["Project"]],
    ])("does not link a name without context in %s", (message, expected) => {
      expect(linked(message)).toStrictEqual(expected);
    });

    // The inspector escapes quotes in descriptions and reasons, but not in
    // default values: none of this user text may link.
    test.each([
      "Type 'Project' description 'type \\'Folder\\'' was added",
      "Field 'Query.a' has description 'type 'Folder''",
      "Field 'Query.a' description changed from 'a' to 'type 'Folder''",
      "Field 'Query.a' has deprecation reason 'use type 'Folder''",
      "Enum value 'Status.A' was deprecated with reason 'type 'Folder''",
      "Argument 'Query.a(b:)' default value '\"type 'Folder'\"' was added",
      "Argument 'Query.a(b:)' default value changed from 'x' to 'of type 'Folder''",
      "Input field 'Project.a' of type 'Int' with default value 'type 'Folder'' was added",
      "Input field 'Project.a' default value changed from 'a' to 'Member 'Folder' was added to Union type 'Folder''",
      "Description 'type 'Folder' was added' was added to enum value 'Status.A'",
      "Description '\\' on type \\'Folder\\' has changed to \\'' on type 'Project' has changed to 'type 'Folder''",
      "Object type 'Project' has description ''Folder' object implements 'Folder' interface'",
    ])("never links the user text of %s", (message) => {
      expect(linked(message)).not.toContain("Folder");
    });

    test("reads a bounded context before a name, whatever the message length", () => {
      expect(linked(`type ${" ".repeat(100)}'Project'`)).toStrictEqual([
        "Project",
      ]);
      expect(linked(`type ${" ".repeat(300)}'Project'`)).toStrictEqual([]);
    });

    test.each([
      "Type '" + "[".repeat(100_000),
      "Type 'a" + ".a".repeat(100_000),
      "Description '" + "' was added to enum value 'a.".repeat(5_000),
      "Description for " + " changed from ".repeat(10_000),
    ])("handles a long crafted message (%#)", (message) => {
      expect(linked(message)).toStrictEqual([]);
    });
  });

  describe("operations", () => {
    const resolve = (name: string): string | undefined => {
      return name === "Query.search" ? "/queries/search" : undefined;
    };

    test.each([
      [
        "Object field 'Query.search' was added",
        "Object field '[Query.search](/queries/search)' was added",
      ],
      [
        "Argument 'Query.search(query:)' of type 'Int' was added",
        "Argument '[Query.search](/queries/search)(query:)' of type 'Int' was added",
      ],
      [
        "Object field 'Query.gone' was removed",
        "Object field 'Query.gone' was removed",
      ],
    ])("links the operation page in %s", (message, expected) => {
      expect(escapeWithLinks(message, resolve)).toBe(expected);
    });
  });
});
