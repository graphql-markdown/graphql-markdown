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

  describe("badge settings", () => {
    const render = async (extra: Record<string, unknown>) => {
      renderChangelogPage.mockReturnValue("# Schema changes");
      vi.mocked(loadChangelogModule).mockResolvedValue({
        renderChangelogPage,
      });
      await writeChangelogPage({ ...options, ...extra });
      return renderChangelogPage.mock.calls[0][1];
    };

    test("passes the settings and latest release when the badges are shown", async () => {
      expect.hasAssertions();

      const passed = await render({
        config: { badges: { latest: "release", includeUnreleased: true } },
        releaseInfo: { latestRelease: "v2", source: "git" },
        badgesShown: true,
      });

      expect(passed.badges).toStrictEqual({
        latest: "release",
        includeUnreleased: true,
        latestRelease: "v2",
      });
    });

    test("normalizes badges: true", async () => {
      expect.hasAssertions();

      const passed = await render({
        config: { badges: true },
        badgesShown: true,
      });

      expect(passed.badges).toStrictEqual({ latest: "entry" });
    });

    test("passes none when the badge lookup is undefined", async () => {
      expect.hasAssertions();

      const passed = await render({
        config: { badges: true },
        badgesShown: false,
      });

      expect(passed).not.toHaveProperty("badges");
    });

    test("passes none when the badges are off", async () => {
      expect.hasAssertions();

      const passed = await render({
        config: { badges: false },
        badgesShown: true,
      });

      expect(passed).not.toHaveProperty("badges");
    });
  });

  test("passes a disabled front matter to the renderer", async () => {
    expect.hasAssertions();

    renderChangelogPage.mockReturnValue("# Schema changes");
    vi.mocked(loadChangelogModule).mockResolvedValue({ renderChangelogPage });

    await writeChangelogPage({ ...options, frontMatter: false });

    expect(renderChangelogPage).toHaveBeenCalledWith(
      entries,
      expect.objectContaining({ frontMatter: false }),
    );
  });

  test("returns false when writing the page fails", async () => {
    expect.hasAssertions();

    renderChangelogPage.mockReturnValue("# Schema changes");
    writePage.mockRejectedValue(new Error("disk full"));
    vi.mocked(loadChangelogModule).mockResolvedValue({ renderChangelogPage });

    await expect(writeChangelogPage(options)).resolves.toBe(false);
  });
});
