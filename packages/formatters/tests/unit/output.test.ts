import { createInternalLinksRewriter } from "../../src/output";

describe("createInternalLinksRewriter", () => {
  const rewrite = createInternalLinksRewriter(".md");
  const filePath = "/workspace/docs/graphql/types/objects/country.md";
  const outputDir = "/workspace/docs/graphql";

  test("rewrites absolute internal links and keeps the hash", () => {
    const result = rewrite(
      "[ID!](/graphql/types/scalars/id.md#field) scalar",
      filePath,
      outputDir,
      "graphql",
    );

    expect(result).toBe("[ID!](../scalars/id.md#field) scalar");
  });

  test("leaves external and unmatched link syntax untouched", () => {
    const input = "[site](https://example.com/a) and [x](/broken";

    expect(rewrite(input, filePath, outputDir, "graphql")).toBe(input);
  });

  test("stays linear on repeated link starts without a terminator", () => {
    const input = "](/".repeat(50_000);

    const start = performance.now();
    const result = rewrite(input, filePath, outputDir, "graphql");
    const elapsed = performance.now() - start;

    expect(result).toBe(input);
    expect(elapsed).toBeLessThan(200);
  });

  test("stays linear on repeated link starts with a hash and no terminator", () => {
    const input = "](/!#".repeat(50_000);

    const start = performance.now();
    const result = rewrite(input, filePath, outputDir, "graphql");
    const elapsed = performance.now() - start;

    expect(result).toBe(input);
    expect(elapsed).toBeLessThan(200);
  });
});
