import type { hashConfig as HashConfig } from "../../../src/git/cache";

const INPUT: Parameters<typeof HashConfig>[0] = {
  repoRoot: "/repo",
  sinceSha: undefined,
  labels: "tags",
  schemaPaths: ["schema.graphql"],
  maxEntries: 100,
  diff: undefined,
  tagsHash: "tags",
  diffModuleHash: undefined,
};

const hashWithVersions = async (
  changelogVersion: string,
  diffVersion: string,
): Promise<string> => {
  vi.resetModules();
  vi.doMock("../../../src/version", () => {
    return { VERSION: changelogVersion };
  });
  vi.doMock("@graphql-markdown/diff", () => {
    return { VERSION: diffVersion };
  });
  const { hashConfig } = await import("../../../src/git/cache");
  return hashConfig(INPUT);
};

describe("hashConfig", () => {
  afterEach(() => {
    vi.doUnmock("../../../src/version");
    vi.doUnmock("@graphql-markdown/diff");
    vi.resetModules();
  });

  test("is stable for the same versions", async () => {
    expect.assertions(1);
    const first = await hashWithVersions("1.0.0", "1.0.0");
    const second = await hashWithVersions("1.0.0", "1.0.0");
    expect(second).toBe(first);
  });

  test("changes with the changelog package version", async () => {
    expect.assertions(1);
    const first = await hashWithVersions("1.0.0", "1.0.0");
    const second = await hashWithVersions("1.0.1", "1.0.0");
    expect(second).not.toBe(first);
  });

  test("changes with the diff package version", async () => {
    expect.assertions(1);
    const first = await hashWithVersions("1.0.0", "1.0.0");
    const second = await hashWithVersions("1.0.0", "1.0.1");
    expect(second).not.toBe(first);
  });
});
