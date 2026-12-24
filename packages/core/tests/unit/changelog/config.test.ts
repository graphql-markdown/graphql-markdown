import type { ChangelogConfig } from "@graphql-markdown/types";

import { getChangelogOption } from "../../../src/changelog/config";
import { loadChangelogModule } from "../../../src/changelog/loader";

vi.mock("../../../src/changelog/loader", () => {
  return { loadChangelogModule: vi.fn() };
});

describe("getChangelogOption() changelog.diff validation", () => {
  // stands for the package, handing `diff` to core's validation
  const resolveDiff = async (diff: unknown): Promise<unknown> => {
    vi.mocked(loadChangelogModule).mockResolvedValue({
      parseChangelogConfig: (
        raw: { diff?: unknown },
        parseDiff: (rawDiff: unknown) => unknown,
      ) => {
        return parseDiff(raw.diff);
      },
    } as never);
    return getChangelogOption({ diff } as ChangelogConfig, true);
  };

  test("returns undefined when no diff is configured", async () => {
    expect(await resolveDiff(undefined)).toBeUndefined();
  });

  test("keeps a valid { module, method } object", async () => {
    expect(
      await resolveDiff({ module: "@acme/diff", method: "diff" }),
    ).toStrictEqual({ module: "@acme/diff", method: "diff" });
  });

  test.each([["NONE"], [[]], [3], [null]])(
    "rejects the non-object value %j",
    async (value) => {
      await expect(resolveDiff(value)).rejects.toThrow("changelog.diff");
    },
  );
});

describe("getChangelogOption()", () => {
  const parseChangelogConfig = vi.fn();

  beforeEach(() => {
    parseChangelogConfig.mockReset();
    vi.mocked(loadChangelogModule).mockReset();
  });

  test("returns undefined without loading the package when the option is absent", async () => {
    expect(await getChangelogOption(undefined)).toBeUndefined();
    expect(await getChangelogOption(null as never)).toBeUndefined();
    expect(loadChangelogModule).not.toHaveBeenCalled();
  });

  test("ignores the option when the package is not installed", async () => {
    vi.mocked(loadChangelogModule).mockResolvedValue(undefined);
    const raw = { source: "svn" } as unknown as ChangelogConfig;

    expect(await getChangelogOption(raw)).toBe(raw);
    // probes quietly: the warning is logged once, at page generation
    expect(loadChangelogModule).toHaveBeenCalledWith(true);
  });

  test("lets the installed package validate and normalize the option", async () => {
    const normalized = { source: "git", labels: "tags" } as const;
    parseChangelogConfig.mockReturnValue(normalized);
    vi.mocked(loadChangelogModule).mockResolvedValue({
      parseChangelogConfig,
    } as never);

    expect(await getChangelogOption({}, true)).toBe(normalized);
    expect(parseChangelogConfig).toHaveBeenCalledWith({}, expect.any(Function));
  });

  test("hands the package core's diff validation, with the trust flag", async () => {
    parseChangelogConfig.mockImplementation(
      (_raw: unknown, parseDiff: (rawDiff: unknown) => unknown) => {
        return { diff: parseDiff({ module: "@acme/diff", method: "diff" }) };
      },
    );
    vi.mocked(loadChangelogModule).mockResolvedValue({
      parseChangelogConfig,
    } as never);

    expect(await getChangelogOption({}, true)).toStrictEqual({
      diff: { module: "@acme/diff", method: "diff" },
    });
  });

  test("propagates the package's validation errors", async () => {
    parseChangelogConfig.mockImplementation(() => {
      throw new TypeError("Option 'changelog' must be an object.");
    });
    vi.mocked(loadChangelogModule).mockResolvedValue({
      parseChangelogConfig,
    } as never);

    await expect(getChangelogOption({})).rejects.toThrow(
      "Option 'changelog' must be an object.",
    );
  });
});
