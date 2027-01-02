import {
  maskErrorUrls,
  maskPointer,
  maskUrlsInText,
} from "../../../src/text/mask";

describe("maskPointer", () => {
  test("masks user info and every query value", () => {
    expect(maskPointer("https://user:pass@x.test/graphql?token=abc&v=1")).toBe(
      "https://***:***@x.test/graphql?token=***&v=***",
    );
  });

  test("leaves local pointers and credential-free URLs untouched", () => {
    expect(maskPointer("./schema.graphql")).toBe("./schema.graphql");
    expect(maskPointer("https://x.test/graphql")).toBe(
      "https://x.test/graphql",
    );
  });

  test("masks a pointer that looks like a URL but cannot be parsed", () => {
    expect(maskPointer("http://")).toBe("***");
  });
});

describe("maskPointer fragment", () => {
  test("masks the URL fragment", () => {
    expect(maskPointer("https://x.test/graphql#token=SECRET")).toBe(
      "https://x.test/graphql#***",
    );
  });
});

describe("maskUrlsInText", () => {
  test("masks every URL in a message and keeps the rest", () => {
    const text =
      "Failed in: http://user:pass@a.test/g?token=S1#token=S2; and (https://b.test/x?k=S3) - ECONNREFUSED";
    expect(maskUrlsInText(text)).toBe(
      "Failed in: http://***:***@a.test/g?token=***#***; and (https://b.test/x?k=***) - ECONNREFUSED",
    );
  });

  test("masks query values after a `;` inside the URL", () => {
    const masked = maskUrlsInText(
      "Failed in: http://h.test/g?a=1;token=SECRET; - ECONNREFUSED",
    );
    expect(masked).not.toContain("SECRET");
    expect(masked).toMatch(/; - ECONNREFUSED$/);
  });

  test("masks a URL that follows a `://` without a scheme", () => {
    const masked = maskUrlsInText("in: 1://https://u:p@h.test/?t=SECRET end");
    expect(masked).not.toMatch(/u:p|SECRET/);
    expect(masked).toMatch(
      /^in: 1:\/\/https:\/\/\*\*\*:\*\*\*@h\.test\/\?t=\*\*\* end$/,
    );
  });

  test("handles long runs without a URL in linear time", () => {
    const text = `${"a".repeat(100_000)}:/ ${" ://".repeat(10_000)}`;
    expect(maskUrlsInText(text)).toBe(text);
  });

  test.each(["://", "1://"])(
    "handles a long run of %s in linear time",
    (run) => {
      const text = run.repeat(30_000);
      expect(maskUrlsInText(text)).toBe(text);
    },
  );

  test("leaves text without URL unchanged", () => {
    expect(maskUrlsInText("socket hang up at ./schema.graphql")).toBe(
      "socket hang up at ./schema.graphql",
    );
  });
});

describe("maskPointer bare token", () => {
  test.each([
    ["?SECRET", "?***"],
    ["?SECRET=", "?***"],
    ["?SECRET==", "?***"],
    ["?a=1&SECRET", "?a=***&***"],
    ["?SECRET&OTHER", "?***"],
  ])("masks %s and is stable", (query, expected) => {
    const masked = maskPointer(`https://x.test/graphql${query}`);
    expect(masked).toBe(`https://x.test/graphql${expected}`);
    expect(maskPointer(masked)).toBe(masked);
  });
});

describe("maskErrorUrls", () => {
  const pointer = "https://user:pa)ss@x.test/graphql?SECRET";
  const masked = "https://***:***@x.test/graphql?***";

  test("masks every string of the same error and its wrapped errors", () => {
    const inner = new Error(`inner ${pointer}`);
    const cause = new Error(`cause ${pointer}`);
    const error = Object.assign(
      new AggregateError([inner], `failed ${pointer}`, { cause }),
      { input: pointer, status: 401, code: "ERR_INVALID_URL" },
    );
    Object.assign(cause, { cause: error });

    maskErrorUrls(error, [pointer]);

    expect(error.message).toBe(`failed ${masked}`);
    expect(error.stack).toContain(masked);
    expect(error.stack).not.toContain("SECRET");
    expect(error.input).toBe(masked);
    expect(error.status).toBe(401);
    expect(error.code).toBe("ERR_INVALID_URL");
    expect(inner.message).toBe(`inner ${masked}`);
    expect(cause.message).toBe(`cause ${masked}`);
  });

  test.each([
    ["?SECRET", "?SECRET", "?***"],
    ["?token=SECRET#part", "?token=SECRET", "?token=***"],
    [`?token=SEC "RET`, `?token=SEC "RET`, "?token=***"],
    [`?token=SEC "RET`, "?token=SEC%20%22RET", "?token=***"],
    ["?SEC'RET", "?SEC%27RET", "?***"],
  ])(
    "masks the query of %s echoed without the host as %s",
    (query, echoed, expected) => {
      const error = new Error(`bad /err${echoed}`);
      maskErrorUrls(error, [`http://host.test/err${query}`]);
      expect(error.message).toBe(`bad /err${expected}`);
    },
  );

  test.each(["http://host.test/err?", "http://[?SECRET"])(
    "does not replace the query of %s",
    (url) => {
      const error = new Error("why? /err?SECRET");
      maskErrorUrls(error, [url]);
      expect(error.message).toBe("why? /err?SECRET");
    },
  );

  test("masks URLs that are not one of the pointers", () => {
    const error = new Error("redirected to https://y.test/?t=SECRET");
    maskErrorUrls(error, ["./schema.graphql"]);
    expect(error.message).toBe("redirected to https://y.test/?t=***");
  });

  test("does not throw on a read-only property", () => {
    const error = Object.defineProperty(new Error("boom"), "input", {
      value: pointer,
      writable: false,
    });
    expect(() => {
      maskErrorUrls(error, [pointer]);
    }).not.toThrow();
  });

  test("ignores values that are not errors", () => {
    const value = { message: pointer };
    maskErrorUrls(value, [pointer]);
    maskErrorUrls(undefined, [pointer]);
    expect(value.message).toBe(pointer);
  });
});

describe("a text that is one URL", () => {
  test.each([
    ["https://h.test/g?a=x)SECRET", "https://h.test/g?a=***"],
    ["https://h.test/g?a=x>SECRET", "https://h.test/g?a=***"],
    [`https://h.test/g?a=x"SECRET`, "https://h.test/g?a=***"],
    ["https://u:a)SECRET@h.test/g", "https://***:***@h.test/g"],
  ])("masks %s as a whole", (text, expected) => {
    expect(maskUrlsInText(text)).toBe(expected);
    expect(maskUrlsInText(expected)).toBe(expected);
  });
});

describe("URLs the parser accepts with typos", () => {
  test.each([
    "https:/h.test/g?t=SECRET",
    "https:h.test/g?t=SECRET",
    "https:\\\\h.test/g?t=SECRET",
    "  https://h.test/g?t=SECRET  ",
    "\u0001https://h.test/g?t=SECRET\u001f",
    "ht\ttps://h.test/g?t=SECRET",
    "htt\nps:/h.test/g?t=SECRET",
    "WSS:h.test/g?t=SECRET",
  ])("masks %j and is stable", (pointer) => {
    const masked = maskPointer(pointer);
    expect(masked).not.toContain("SECRET");
    expect(masked).toContain("h.test/g?t=***");
    expect(maskPointer(masked)).toBe(masked);
  });

  test.each([
    "https:/h.test/g?t=SECRET",
    "https:\\\\h.test/g?t=SECRET",
    "http:/h.test/g?t=SECRET;",
  ])("masks %j inside a text and is stable", (url) => {
    const masked = maskUrlsInText(`in: ${url} - failed`);
    expect(masked).not.toContain("SECRET");
    expect(masked).toMatch(/^in: https?:\/\/h\.test\/g\?t=\*\*\*;? - failed$/);
    expect(maskUrlsInText(masked)).toBe(masked);
  });

  test.each([
    "C:\\dir\\schema.graphql",
    "C:/dir/schema.graphql",
    "./a.graphql",
    "git:main:schema.graphql",
    "github:owner/repo#main:schema.graphql",
    "./**/*.graphql",
    "!./x.graphql",
    `"""See https:h.test""" type Query { a: Int }`,
  ])("leaves %j untouched", (pointer) => {
    expect(maskPointer(pointer)).toBe(pointer);
    expect(maskUrlsInText(pointer)).toBe(pointer);
  });

  test.each(["http:/", "http:/;", `http:/${";".repeat(10)}a `])(
    "handles a long run of %j in linear time",
    (run) => {
      const text = ` ${run.repeat(20_000)}`;
      expect(() => {
        maskUrlsInText(text);
      }).not.toThrow();
    },
  );

  test("handles long runs of spaces in linear time", () => {
    const text = `a${" ".repeat(100_000)}a`;
    expect(maskPointer(text)).toBe(text);
  });
});

describe("maskErrorUrls normalised pointer", () => {
  test.each([
    ["HTTPS://H.test/g?a=x)SECRET", "https://h.test/g?a=x)SECRET"],
    ["https://u:a)SECRET@H.test/a b", "https://u:a)SECRET@h.test/a%20b"],
    ["https://H.test/g?a=)SECRET#f", "https://h.test/g?a=)SECRET"],
    ["https://h.test/g?a=)SECRET#f", "https://h.test/g?a=)SECRET"],
    ["https:/h.test/g?a=)SECRET", "https://h.test/g?a=)SECRET"],
  ])("masks the error of %s that holds %s", (pointer, echoed) => {
    const error = new Error(`failed ${echoed} end`);
    maskErrorUrls(error, [pointer]);
    expect(error.message).not.toContain("SECRET");
    expect(error.message).toMatch(/^failed https:.*h\.test.* end$/);
  });
});

describe("URLs glued to each other", () => {
  test.each([
    ["https://a/)https://u:SECRET@b", "https://a/)https://***:***@b/"],
    ["https://a/g,https://u:SECRET@b/g", "https://a/g,https://***:***@b/g"],
    ["https://a/g?next=https://x/y?token=SECRET", "https://a/g?next=***"],
  ])("masks %s and is stable", (text, expected) => {
    expect(maskUrlsInText(text)).toBe(expected);
    expect(maskUrlsInText(expected)).toBe(expected);
    expect(maskUrlsInText(`in: ${text} - failed`)).toBe(
      `in: ${expected} - failed`,
    );
  });
});

describe("maskUrlsInText surrounding whitespace", () => {
  test.each([
    " https://u:a)SECRET@h.test/g",
    "https://u:a)SECRET@h.test/g\n",
    "https://u:a)SEC\tRET@h.test/g",
  ])("masks %j as one URL and is stable", (text) => {
    const masked = maskUrlsInText(text);
    expect(masked).toBe("https://***:***@h.test/g");
    expect(maskUrlsInText(masked)).toBe(masked);
  });
});

describe("URLs without anything to mask", () => {
  test.each([
    "Read https://graphql.org/learn/. Or http://a.io, then",
    "https://graphql.org/learn/. Or http://a.io, then",
    "HTTPS://H.test",
    " https://h.test/a b\n",
  ])("returns %j as given", (text) => {
    expect(maskUrlsInText(text)).toBe(text);
  });

  test("returns a credential-free pointer as given", () => {
    expect(maskPointer("HTTPS://H.test/a b")).toBe("HTTPS://H.test/a b");
  });
});
