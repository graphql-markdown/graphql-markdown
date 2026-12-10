import type * as GraphQLConfig from "graphql-config";
import { ConfigNotFoundError, loadConfig } from "graphql-config";

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { run } from "../../src/program";

const CLI_VERSION = (
  JSON.parse(
    readFileSync(join(__dirname, "..", "..", "package.json"), "utf8"),
  ) as { version: string }
).version;

vi.mock("graphql-config", async (importOriginal) => {
  const actual = await importOriginal<typeof GraphQLConfig>();
  return { ...actual, loadConfig: vi.fn() };
});

vi.mock("@graphql-markdown/core", () => {
  return {
    DEFAULT_POLL_INTERVAL_SEC: 1,
    generateDocFromSchema: vi.fn(),
    buildConfig: vi.fn(),
  };
});

describe("program", () => {
  let stdout: string;
  let stderr: string;

  beforeEach(() => {
    stdout = "";
    stderr = "";
    vi.mocked(loadConfig).mockRejectedValue(
      new ConfigNotFoundError("not found"),
    );
    vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
      stdout += String(chunk);
      return true;
    });
    vi.spyOn(process.stderr, "write").mockImplementation((chunk) => {
      stderr += String(chunk);
      return true;
    });
    // commander exits after printing help or the version: stop it there
    vi.spyOn(process, "exit").mockImplementation((() => {
      throw new Error("process.exit");
    }) as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.exitCode = undefined;
  });

  test("help works without a GraphQL Config file", async () => {
    await run(["node", "gqlmd", "--help"]);
    expect(stdout).toContain("graphql-to-doc");
    expect(process.exit).toHaveBeenCalledWith(0);
  });

  test("version flag prints the package version", async () => {
    await run(["node", "gqlmd", "--version"]);
    expect(stdout.trim()).toBe(CLI_VERSION);
    expect(process.exit).toHaveBeenCalledWith(0);
  });

  test.each(["--help", "--version"])(
    "%s works when config loading fails",
    async (flag) => {
      vi.mocked(loadConfig).mockRejectedValue(new Error("unreadable config"));
      await run(["node", "gqlmd", flag]);
      expect(stdout).not.toBe("");
      expect(process.exit).toHaveBeenCalledWith(0);
    },
  );

  test("creates one command per project when a config exists", async () => {
    vi.mocked(loadConfig).mockResolvedValue({
      projects: { a: {}, b: {} },
    } as never);
    await run(["node", "gqlmd", "--help"]);
    expect(stdout).toContain("graphql-to-doc:a");
    expect(stdout).toContain("graphql-to-doc:b");
    expect(stdout).toContain("telemetry");
  });

  test("config show --id surfaces the config load error, not Unknown project", async () => {
    vi.mocked(loadConfig).mockRejectedValue(new Error("bad yaml at line 3"));
    const core = await import("@graphql-markdown/core");
    vi.mocked(core.buildConfig).mockRejectedValue(
      new Error("bad yaml at line 3"),
    );
    await run(["node", "gqlmd", "config", "show", "--id", "x"]);
    expect(stderr).toContain("Error: bad yaml at line 3");
    expect(stderr).not.toContain("Unknown project");
    expect(process.exitCode).toBe(1);
  });

  test("reports a missing config as a clear error", async () => {
    const core = await import("@graphql-markdown/core");
    vi.mocked(core.buildConfig).mockRejectedValue(
      new ConfigNotFoundError("not found"),
    );
    await run(["node", "gqlmd", "graphql-to-doc"]);
    expect(stderr).toMatch(/^Error: No GraphQL Config file found\./);
    expect(process.exitCode).toBe(1);
  });
});
