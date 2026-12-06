import { maskPointer } from "../../../src/watch/mask";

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
