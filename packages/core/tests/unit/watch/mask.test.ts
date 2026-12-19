import { maskPointer, maskUrlsInText } from "../../../src/watch/mask";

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

  test("leaves text without URL unchanged", () => {
    expect(maskUrlsInText("socket hang up at ./schema.graphql")).toBe(
      "socket hang up at ./schema.graphql",
    );
  });
});
