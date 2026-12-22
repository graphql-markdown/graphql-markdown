import { loadChangelogModule } from "../../../src/changelog/loader";
import { writeChangelogPage } from "../../../src/changelog/page";

vi.mock("../../../src/changelog/loader", () => {
  return { loadChangelogModule: vi.fn() };
});

const entries = [{ ref: "v1", date: "2026-01-01", changes: [] }];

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
