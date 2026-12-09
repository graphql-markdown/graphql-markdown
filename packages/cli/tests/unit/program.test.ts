import type * as GraphQLConfig from "graphql-config";
import { ConfigNotFoundError, loadConfig } from "graphql-config";

import {
  buildProgram,
  getCliVersion,
  MISSING_CONFIG_MESSAGE,
  run,
} from "../../src/program";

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
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.exitCode = undefined;
  });

  test("help works without a GraphQL Config file", async () => {
    const program = await buildProgram();
    program.exitOverride();
    await expect(
      program.parseAsync(["node", "gqlmd", "--help"]),
    ).rejects.toMatchObject({ exitCode: 0 });
    expect(stdout).toContain("graphql-to-doc");
  });

  test("version flag prints the package version", async () => {
    const program = await buildProgram();
    program.exitOverride();
    await expect(
      program.parseAsync(["node", "gqlmd", "--version"]),
    ).rejects.toMatchObject({ exitCode: 0 });
    expect(stdout.trim()).toBe(getCliVersion());
    expect(getCliVersion()).toMatch(/^\d+\.\d+\.\d+/);
  });

  test.each(["--help", "--version"])(
    "%s works when config loading fails",
    async (flag) => {
      vi.mocked(loadConfig).mockRejectedValue(new Error("unreadable config"));
      const program = await buildProgram();
      program.exitOverride();
      await expect(
        program.parseAsync(["node", "gqlmd", flag]),
      ).rejects.toMatchObject({ exitCode: 0 });
      expect(stdout).not.toBe("");
    },
  );

  test("creates one command per project when a config exists", async () => {
    vi.mocked(loadConfig).mockResolvedValue({
      projects: { a: {}, b: {} },
    } as never);
    const program = await buildProgram();
    expect(
      program.commands.map((c: { name: () => string }) => {
        return c.name();
      }),
    ).toEqual(["graphql-to-doc:a", "graphql-to-doc:b", "telemetry"]);
  });

  test("reports a missing config as a clear error", async () => {
    const core = await import("@graphql-markdown/core");
    vi.mocked(core.buildConfig).mockRejectedValue(
      new ConfigNotFoundError("not found"),
    );
    await run(["node", "gqlmd", "graphql-to-doc"]);
    expect(stderr).toBe(`Error: ${MISSING_CONFIG_MESSAGE}\n`);
    expect(process.exitCode).toBe(1);
  });
});
