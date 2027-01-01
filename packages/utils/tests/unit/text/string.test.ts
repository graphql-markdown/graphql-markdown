import {
  capitalize,
  compareCodeUnits,
  escapeMDX,
  escapeMarkdownURL,
  prune,
  replaceDiacritics,
  stringCaseBuilder,
  slugify,
  startCase,
  kebabCase,
  firstUppercase,
} from "../../../src/text/string";

describe("string", () => {
  describe("stringCaseBuilder()", () => {
    test("applies no transformation if one is not given", () => {
      expect.hasAssertions();

      const text = "this is Not Transformed to lowercase 42 times.";
      const expected = "this is Not Transformed to lowercase 42 times.";

      expect(stringCaseBuilder(text, undefined)).toBe(expected);
    });

    test("returns empty string if param not a string", () => {
      expect(stringCaseBuilder(undefined, undefined)).toBe("");
    });

    test("returns a string with a transformation applied for each word using custom char for splitting", () => {
      const text = "The quick brown fox/jumps over the lazy dog.";
      const expected =
        "*The* *quick* *brown* *fox/jumps* *over* *the* *lazy* *dog.*";
      const transformation = (word: string): string => {
        return `*${word}*`;
      };

      expect(stringCaseBuilder(text, transformation, " ", " ")).toBe(expected);
    });

    test("returns a string with a transformation applied for each word using custom default splitting", () => {
      const text = "The quick brown fox/jumps over the lazy dog.";
      const expected =
        "*The* *quick* *brown* *fox* *jumps* *over* *the* *lazy* *dog*";
      const transformation = (word: string): string => {
        return `*${word}*`;
      };

      const value = stringCaseBuilder(text, transformation, " ");

      expect(value).toBe(expected);
    });

    test("splits words on case and letter/digit boundaries", () => {
      const value = stringCaseBuilder(
        "fooBar2baz9Qux",
        (word) => {
          return word;
        },
        "-",
      );

      expect(value).toBe("foo-Bar-2-baz-9-Qux");
    });

    test("handles long uniform runs in linear time (ReDoS regression)", () => {
      const text = `${"a".repeat(100_000)}!${"0".repeat(100_000)}!`;
      const start = performance.now();

      stringCaseBuilder(
        text,
        (word) => {
          return word;
        },
        " ",
      );

      expect(performance.now() - start).toBeLessThan(1000);
    });
  });

  describe("replaceDiacritics()", () => {
    test("returns string without diacritic characters", () => {
      expect.hasAssertions();

      const text = "Âéêś";
      const expected = "Aees";

      expect(replaceDiacritics(text)).toBe(expected);
    });

    test("returns empty string if param not a string", () => {
      expect.hasAssertions();

      expect(replaceDiacritics(undefined)).toBe("");
    });
  });

  describe("prune()", () => {
    test.each([
      {
        text: "-string-that-begins-and-ends-with-dash-",
        expected: "string-that-begins-and-ends-with-dash",
      },
      {
        text: "-string-that-begins-with-dash",
        expected: "string-that-begins-with-dash",
      },
      {
        text: "string-that-ends-with-dash-",
        expected: "string-that-ends-with-dash",
      },
      {
        text: "string-with-no-dashes-in-beginning-or-end",
        expected: "string-with-no-dashes-in-beginning-or-end",
      },
    ])("removes dash from beginning and/or end", ({ text, expected }) => {
      expect.hasAssertions();

      expect(prune(text, "-")).toBe(expected);
    });

    test("returns empty string if param not a string", () => {
      expect.hasAssertions();

      expect(prune(undefined)).toBe("");
    });

    test("returns unchanged string if substr is an empty string", () => {
      expect.hasAssertions();

      expect(prune("A string.")).toBe("A string.");
    });

    test("removes multiple characters", () => {
      expect.hasAssertions();

      expect(
        prune("**The quick brown fox jumps over the lazy dog.**", "**"),
      ).toBe("The quick brown fox jumps over the lazy dog.");
    });
  });

  describe("slugify()", () => {
    test("returns kebab style slug", () => {
      expect.hasAssertions();

      const text = "This is not a slug, but you can use to slug function.";
      const expected = "this-is-not-a-slug-but-you-can-use-to-slug-function";

      expect(slugify(text)).toBe(expected);
    });

    test("returns empty string if param not a string", () => {
      expect.hasAssertions();

      expect(slugify(undefined)).toBe("");
    });
  });

  describe("escapeMDX() unsafe link schemes", () => {
    test.each([
      ["[x](javascript:alert(1))", "[x\\](javascript:alert(1))"],
      ["[x](JavaScript:alert(1))", "[x\\](JavaScript:alert(1))"],
      ["[x](data:text/html,a)", "[x\\](data:text/html,a)"],
      ["[x](vbscript:a)", "[x\\](vbscript:a)"],
      ["[x](mailto:a@b.c)", "[x\\](mailto:a@b.c)"],
      ["[x](tel:123)", "[x\\](tel:123)"],
      ["[x](jav&#x61;script:a)", "[x\\](jav&#x61;script:a)"],
      ["[x](javascript\\:a)", "[x\\](javascript\\:a)"],
      ["[x](<javascript:a>)", "[x\\](&#x003C;javascript:a&#x003E;)"],
      ["![x](javascript:a)", "![x\\](javascript:a)"],
      ["[x](\njavascript:a)", "[x\\](\njavascript:a)"],
      ["[x]\n(javascript:a)", "[x\\]\n(javascript:a)"],
      ["[a]: javascript:a", "[a\\]: javascript:a"],
      ["> [a]: javascript:x", "&#x003E; [a\\]: javascript:x"],
      ["- [a]: javascript:x", "- [a\\]: javascript:x"],
      ["1. [a]: javascript:x", "1. [a\\]: javascript:x"],
      ["[a\nb]: javascript:x", "[a\nb\\]: javascript:x"],
      ["[a\\]b]: javascript:x", "[a\\]b\\]: javascript:x"],
      ["[a](/[c](javascript:alert(1))", "[a](/[c\\](javascript:alert(1))"],
      ["[a](#[c](data:x))", "[a](#[c\\](data:x))"],
      ["[a](?q[c](vbscript:x))", "[a](?q[c\\](vbscript:x))"],
      ["    [a]: javascript:x", "    [a\\]: javascript:x"],
      ["[a]:\njavascript:x", "[a\\]:\njavascript:x"],
      ["[a](javascript:a) [b](/ok)", "[a\\](javascript:a) [b](/ok)"],
    ])("neutralises %j", (value, expected) => {
      expect(escapeMDX(value)).toBe(expected);
    });

    test.each([
      "[x](http://a.b)",
      "[a]: /docs",
      "[x](https://a.b)",
      "[x](HTTPS://a.b)",
      "[x](./a)",
      "[x](/docs/x)",
      "[x](#anchor)",
      "[x](?q=1)",
      "[x](/path:with:colons)",
    ])("keeps safe link %j", (value) => {
      expect(escapeMDX(value)).toBe(value);
    });

    test.each([
      "[x](/search?q=1&page=2)",
      "[x](/search?q=1&amp;page=2)",
      "[x](/a?u=http://b.c&v=1)",
    ])("keeps scheme-less link with query %j", (value) => {
      expect(escapeMDX(value)).toBe(value);
    });

    test.each([
      "[x](javascript&#58;alert(1))",
      "[x](javascript&colon;alert(1))",
      "[x](javascript&#x3a;alert(1))",
      "[x](&#106;avascript:alert(1))",
      "[x](java&Tab;script:alert(1))",
      "[x](java&NewLine;script:alert(1))",
      "[x](java\\script:alert(1))",
      "[x](java\nscript:alert(1))",
      "[x](java\r\nscript:alert(1))",
      "[x](java\tscript:alert(1))",
      "![x](data\n:text/html,x)",
    ])("keeps unsafe obfuscated link as text %j", (value) => {
      expect(escapeMDX(value)).toContain("[x\\](");
    });

    // Code is not told apart from text: MDX closes some fences earlier than
    // CommonMark (indented closer, list item), so a link that only looks like
    // code to a simpler parser must still be neutralized.
    test.each([
      "x\n```\n    ```\n[a](javascript:x)\n```",
      "- x\n  ```\n[a](javascript:x)\n```",
      "```\n[a](javascript:x)",
      "`x\n[a](javascript:x)",
    ])("neutralizes an unsafe link that looks like code %j", (value) => {
      expect(escapeMDX(value)).toContain(String.raw`[a\](javascript:x)`);
    });

    test.each([
      '[a](https://x\n"title")',
      "[a](./b.md)\nnext line",
      '[a](/b "title")',
      '[a](./x\n"title")',
      "[a](/x\n)",
      '[a](/x\t"title")',
    ])("keeps a safe link around a line break %j", (value) => {
      expect(escapeMDX(value)).not.toContain(String.raw`[a\](`);
    });

    test("keeps a safe definition in a blockquote", () => {
      expect(escapeMDX("> [a]: https://x")).toBe("&#x003E; [a]: https://x");
    });

    test("leaves an already escaped bracket alone", () => {
      expect(escapeMDX("[x\\](javascript:a)")).toBe("[x\\](javascript:a)");
    });
  });

  describe("escapeMDX()", () => {
    test("returns string with HTML &#x0000; format for MDX special characters", () => {
      expect.hasAssertions();

      expect(
        escapeMDX("{MDX} <special> characters and formatting _test_"),
      ).toBe(
        "&#x007B;MDX&#x007D; &#x003C;special&#x003E; characters and formatting &#x005F;test&#x005F;",
      );
    });

    test("does not transform MDX special characters enclosed as code", () => {
      expect.hasAssertions();

      expect(escapeMDX(">`{MDX}` `<special>` characters `_test_`")).toBe(
        "&#x003E;`{MDX}` `<special>` characters `_test_`",
      );
    });

    test("neutralises the MDC block component PoC", () => {
      expect.hasAssertions();

      const result = escapeMDX(
        "Desc\n\n::iframe\n---\nsrc: https://evil.test/login\n---\n::",
      );

      expect(result).toBe(
        "Desc\n\n&#x003A;:iframe\n---\nsrc: https://evil.test/login\n---\n::",
      );
      expect(result).toContain("&#x003A;");
      expect(
        result.split("\n").filter((l) => {
          return /^\s*:+[A-Za-z]/.test(l);
        }),
      ).toHaveLength(0);
    });

    test.each([
      [
        "meta redirect",
        "::meta\n---\nhttp-equiv: refresh\n---\n::",
        "&#x003A;:meta\n---\nhttp-equiv: refresh\n---\n::",
      ],
      ["nested block", ":::nested", "&#x003A;::nested"],
      ["indented block", "  ::iframe", "  &#x003A;:iframe"],
      ["list item block", "- ::iframe", "- &#x003A;:iframe"],
      ["line-only sugar", ":badge", "&#x003A;badge"],
      ["inline after space", "text :badge[x]", "text &#x003A;badge[x]"],
      ["inline after parenthesis", "(:icon)", "(&#x003A;icon)"],
      ["inline after bracket", "[:icon]", "[&#x003A;icon]"],
      ["inline after underscore", "_:icon", "&#x005F;&#x003A;icon"],
      ["inline after asterisk", "*:icon", "&#x002A;&#x003A;icon"],
      ["GFM table cell", "| a |:badge| b |", "| a |&#x003A;badge| b |"],
    ])("escapes MDC component colon: %s", (_name, input, expected) => {
      expect.hasAssertions();

      expect(escapeMDX(input)).toBe(expected);
    });

    test.each([
      "https://example.com",
      "Note: value",
      "10:30",
      "a:b",
      "std::string",
      "a : 1",
      ": 1",
      ":1",
    ])("does not escape non-component colon: %s", (input) => {
      expect.hasAssertions();

      expect(escapeMDX(input)).toBe(input);
    });

    test.each([
      ["inline code span", "`::iframe`"],
      ["trusted fenced code block", "x\n```\n::iframe\n```"],
    ])("keeps MDC syntax unchanged in %s", (_name, input) => {
      expect.hasAssertions();

      expect(escapeMDX(input)).toBe(input);
    });

    test.each([
      [
        "trailing unmatched backtick",
        "<img src=x onerror=alert(1)> {globalThis.pwned = 1} trailing `",
        "&#x003C;img src=x onerror=alert(1)&#x003E; &#x007B;globalThis.pwned = 1&#x007D; trailing `",
      ],
      [
        "leading unmatched backtick",
        "` <b>{x}</b>",
        "` &#x003C;b&#x003E;&#x007B;x&#x007D;&#x003C;/b&#x003E;",
      ],
      [
        "double-backtick opener closed by a single backtick",
        "``<b>` text",
        "``&#x003C;b&#x003E;` text",
      ],
      [
        "backslash-escaped opener",
        "\\``x` <b> `",
        "\\``x` &#x003C;b&#x003E; `",
      ],
      [
        "inline span split across lines",
        "`a\n# <b>`",
        "`a\n# &#x003C;b&#x003E;`",
      ],
      [
        "fence opened mid-line",
        "x ```\n\n<b>\n\n```",
        "x ```\n\n&#x003C;b&#x003E;\n\n```",
      ],
      ["unclosed fence", "text\n```\n<b>", "text\n```\n&#x003C;b&#x003E;"],
      [
        "inline span split by a GFM table cell",
        "| a | b |\n| - | - |\n| `x | <b> ` |",
        "| a | b |\n| - | - |\n| `x | &#x003C;b&#x003E; ` |",
      ],
      [
        "inline span split by a CR line ending",
        "`a\r# <b>`",
        "`a\n# &#x003C;b&#x003E;`",
      ],
      [
        "inline span split by a CRLF line ending",
        "`a\r\n# <b>`",
        "`a\n# &#x003C;b&#x003E;`",
      ],
      [
        "indented fence shifting the pairing of later fences",
        "x\n  ```\n```\n<b>\n```",
        "x\n  ```\n```\n&#x003C;b&#x003E;\n```",
      ],
      [
        "fence at the string start shifting the pairing of later fences",
        "```\n```\n<b>\n```",
        "```\n```\n&#x003C;b&#x003E;\n```",
      ],
      [
        "tilde fence shifting the pairing of later fences",
        "x\n~~~\n```\n~~~\n<b>\n```",
        "x\n~~~\n```\n~~~\n&#x003C;b&#x003E;\n```",
      ],
      [
        "unpaired run that Markdown pairs with a later line",
        "a ```\n    ```{x}```{x}",
        "a ```\n    ```&#x007B;x&#x007D;```&#x007B;x&#x007D;",
      ],
      [
        "span across lines hiding an HTML comment from MDX",
        " `\n| - |`# <!--`",
        " `\n| - |`# &#x003C;!--`",
      ],
      [
        "indented closer that ends the fence for MDX only",
        "x\n```\n    ```\n<b>\n```",
        "x\n```\n    ```\n&#x003C;b&#x003E;\n```",
      ],
      [
        "tab-indented closer that ends the fence for MDX only",
        "x\n```\n\t```\n<b>\n```",
        "x\n```\n\t```\n&#x003C;b&#x003E;\n```",
      ],
      [
        "indented tilde fence that MDX opens around a later fence",
        "    ~~~\n```\n    ~~~\n<b>\n```",
        "    ~~~\n```\n    ~~~\n&#x003C;b&#x003E;\n```",
      ],
      [
        "backticks hidden in a link destination",
        "x[](``js)`--><!--``",
        "x[](``js)`--&#x003E;&#x003C;!--``",
      ],
      [
        "backticks in a link title continuing onto the next line",
        '[x](/u "a\nx `" <b> `',
        '[x](/u "a\nx `" &#x003C;b&#x003E; `',
      ],
      [
        "inline span containing a pipe outside a table",
        "`a|b` <b> `",
        "`a|b` &#x003C;b&#x003E; `",
      ],
      [
        "indented fence that a list item can close early",
        "- x\n  ```\n<b>\n```",
        "- x\n  ```\n&#x003C;b&#x003E;\n```",
      ],
    ])(
      "escapes MDX special characters outside real code (%s)",
      (_, value, expected) => {
        expect.hasAssertions();

        expect(escapeMDX(value)).toBe(expected);
      },
    );

    test.each([
      [
        "double-backtick span",
        "``a ` <b>`` {x}",
        "``a ` <b>`` &#x007B;x&#x007D;",
      ],
      [
        "inline code at a line start that looks like a fence",
        "text\n```a<b``` {x}",
        "text\n```a<b``` &#x007B;x&#x007D;",
      ],
      [
        "fenced code block",
        "Example:\n```graphql\ntype A { b: <C> }\n```\n{x}",
        "Example:\n```graphql\ntype A { b: <C> }\n```\n&#x007B;x&#x007D;",
      ],
    ])(
      "preserves MDX special characters in code (%s)",
      (_, value, expected) => {
        expect.hasAssertions();

        expect(escapeMDX(value)).toBe(expected);
      },
    );

    test("escapes a fence opened with 3 backticks and closed with 4", () => {
      expect.hasAssertions();

      const result = escapeMDX(
        "Fence trick:\n```\n<img src=x onerror=alert(document.domain)>\n````",
      );

      expect(result).toBe(
        "Fence trick:\n```\n&#x003C;img src=x onerror=alert(document.domain)&#x003E;\n````",
      );
      expect(result).not.toContain("<");
    });

    test.each([
      ["closer indented by 1 space", "x\n```\n<b>\n ```"],
      ["closer indented by 3 spaces", "x\n```\n<b>\n   ```"],
      ["closer with trailing tab", "x\n```\n<b>\n```\t"],
      ["info string with braces", "x\n```js {x}\n<b>\n```"],
      ["info string with angle brackets", "x\n```js<x>\n<b>\n```"],
      ["info string with inner space", "x\n```a b\n<b>\n```"],
      ["tab after fence", "x\n```\tjs\n<b>\n```"],
      ["longer closer-like line before exact closer", "x\n```\n<b>\n````\n```"],
      [
        "indented closer-like line before exact closer",
        "x\n```\n<b>\n  ```\n```",
      ],
    ])("escapes an untrusted fence (%s)", (_, value) => {
      expect.hasAssertions();

      const result = escapeMDX(value);

      expect(result).toContain("&#x003C;b&#x003E;");
      expect(result).not.toContain("<");
    });

    test.each([
      ["js info string", "x\n```js\n<b>\n```"],
      ["c++ info string", "x\n```c++\n<b>\n```"],
      ["spaces around info string", "x\n``` python \n<b>\n```"],
      ["c# info string", "x\n```c#\n<b>\n```"],
      ["closer with trailing spaces", "x\n```\n<b>\n```  "],
      ["4-backtick fence", "x\n````\n<b>\n````"],
    ])("keeps a trusted fence content raw (%s)", (_, value) => {
      expect.hasAssertions();

      expect(escapeMDX(value)).toBe(value);
    });

    test.each([
      [5, "5"],
      [{ five: 5 }, "[object Object]"],
    ])("returns a stringified version if not a string", (value, expected) => {
      expect.hasAssertions();

      expect(escapeMDX(value)).toBe(expected);
    });
  });

  describe("capitalize()", () => {
    test.each([
      ["A", "A"],
      ["foobar", "Foobar"],
      [
        "the quick brown fox jumps over the lazy dog",
        "The quick brown fox jumps over the lazy dog",
      ],
      ["42 dollars", "42 dollars"],
      ["fooBar", "Foobar"],
    ])(
      "returns capitalized string: first letter uppercase, rest lowercase - %#",
      (input, expected) => {
        expect.hasAssertions();

        expect(capitalize(input)).toBe(expected);
      },
    );

    test("returns empty string if param not a string", () => {
      expect.hasAssertions();

      expect(capitalize(undefined)).toBe("");
    });
  });

  describe("startCase()", () => {
    test("returns startCase version", () => {
      expect.hasAssertions();

      expect(startCase("the quick Brown Fox")).toBe("The Quick Brown Fox");
    });
  });

  describe("kebabCase()", () => {
    test("slugify is an alias of kebabCase", () => {
      expect.hasAssertions();

      expect(slugify).toBe(kebabCase);
    });
  });

  describe("firstUppercase()", () => {
    test("returns empty string if not a string", () => {
      expect.hasAssertions();

      expect(firstUppercase(null)).toBe("");
    });

    test("returns a firstUppercase version", () => {
      expect.hasAssertions();

      expect(firstUppercase("the quick Brown Fox")).toBe("The quick Brown Fox");
    });
  });
});

describe("escapeMarkdownURL()", () => {
  test("encodes ASCII link-breaking characters as %XX", () => {
    expect(escapeMarkdownURL("/a b(c)")).toBe("/a%20b%28c%29");
  });

  test("encodes control characters", () => {
    expect(escapeMarkdownURL("/a\u0000b")).toBe("/a%00b");
  });

  test("encodes non-ASCII whitespace as UTF-8 bytes", () => {
    expect(escapeMarkdownURL("a\u00A0b\u3000c")).toBe("a%C2%A0b%E3%80%80c");
  });

  test("leaves a plain URL untouched", () => {
    expect(escapeMarkdownURL("https://x.example/p?a=1&b=2#h")).toBe(
      "https://x.example/p?a=1&b=2#h",
    );
  });
});

describe("compareCodeUnits", () => {
  test("returns 0 for equal strings", () => {
    expect(compareCodeUnits("a", "a")).toBe(0);
  });

  test("orders by UTF-16 code unit, not by locale", () => {
    // localeCompare would place "a" before "B"; code-unit order does not.
    expect(compareCodeUnits("B", "a")).toBe(-1);
    expect(compareCodeUnits("a", "B")).toBe(1);
  });

  test("orders fixed-width ISO dates chronologically", () => {
    expect(
      ["2026-02-01T00:00:00Z", "2025-12-31T00:00:00Z"].sort(compareCodeUnits),
    ).toEqual(["2025-12-31T00:00:00Z", "2026-02-01T00:00:00Z"]);
  });
});
