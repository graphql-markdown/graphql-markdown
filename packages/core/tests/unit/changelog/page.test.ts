import type { ChangelogConfig, GraphQLSchema } from "@graphql-markdown/types";

import { loadChangelogModule } from "../../../src/changelog/loader";
import {
  loadChangelogEntries,
  writeChangelogPage,
} from "../../../src/changelog/page";

vi.mock("../../../src/changelog/loader", () => {
  return { loadChangelogModule: vi.fn() };
});

const loadOptions = {
  config: {} as ChangelogConfig,
  schema: {} as GraphQLSchema,
  schemaLocation: "schema.graphql",
  tmpDir: "/tmp/cache",
  isDefaultTmpDir: true,
  cwd: "/project",
  trusted: true,
  instanceId: "default",
};

const entries = [{ ref: "v1", date: "2026-01-01", changes: [] }];

describe("loadChangelogEntries()", () => {
  const generateChangelog = vi.fn();

  beforeEach(() => {
    generateChangelog.mockReset();
    vi.mocked(loadChangelogModule).mockReset();
  });

  test("returns undefined when the package is not installed", async () => {
    expect.hasAssertions();

    vi.mocked(loadChangelogModule).mockResolvedValue(undefined);

    await expect(loadChangelogEntries(loadOptions)).resolves.toBeUndefined();
  });

  test("returns the entries with the runtime options", async () => {
    expect.hasAssertions();

    generateChangelog.mockResolvedValue(entries);
    vi.mocked(loadChangelogModule).mockResolvedValue({ generateChangelog });

    await expect(loadChangelogEntries(loadOptions)).resolves.toBe(entries);
    expect(generateChangelog).toHaveBeenCalledWith(
      loadOptions.config,
      loadOptions.schema,
      "schema.graphql",
      "/tmp/cache",
      null,
      {
        cwd: "/project",
        trusted: true,
        isDefaultTmpDir: true,
        instanceId: "default",
      },
    );
  });

  test("returns undefined when loading the entries fails", async () => {
    expect.hasAssertions();

    generateChangelog.mockRejectedValue(new Error("git failed"));
    vi.mocked(loadChangelogModule).mockResolvedValue({ generateChangelog });

    await expect(loadChangelogEntries(loadOptions)).resolves.toBeUndefined();
  });
});

describe("writeChangelogPage()", () => {
  const renderChangelogPage = vi.fn();
  const writePage = vi.fn();
  const options = {
    entries,
    formatter: undefined,
    frontMatter: undefined,
    writePage,
  };

  beforeEach(() => {
    renderChangelogPage.mockReset();
    writePage.mockReset();
    vi.mocked(loadChangelogModule).mockReset();
  });

  test("returns false when the package is not installed", async () => {
    expect.hasAssertions();

    vi.mocked(loadChangelogModule).mockResolvedValue(undefined);

    await expect(writeChangelogPage(options)).resolves.toBe(false);
    expect(writePage).not.toHaveBeenCalled();
  });

  test("renders the entries and writes the page", async () => {
    expect.hasAssertions();

    renderChangelogPage.mockReturnValue("# Schema changes");
    vi.mocked(loadChangelogModule).mockResolvedValue({ renderChangelogPage });

    await expect(writeChangelogPage(options)).resolves.toBe(true);
    expect(renderChangelogPage).toHaveBeenCalledWith(entries, {
      formatter: undefined,
      frontMatter: undefined,
      resolveLink: undefined,
    });
    expect(writePage).toHaveBeenCalledWith("# Schema changes");
  });

  test("returns false when writing the page fails", async () => {
    expect.hasAssertions();

    renderChangelogPage.mockReturnValue("# Schema changes");
    writePage.mockRejectedValue(new Error("disk full"));
    vi.mocked(loadChangelogModule).mockResolvedValue({ renderChangelogPage });

    await expect(writeChangelogPage(options)).resolves.toBe(false);
  });
});
