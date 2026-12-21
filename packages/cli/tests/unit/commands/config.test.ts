import * as printConfig from "../../../src/config/print";

import { getConfigCommand } from "../../../src/commands/config";

vi.mock("../../../src/config/print", async (importOriginal) => {
  const actual = await importOriginal<typeof printConfig>();
  return { ...actual, printGraphQLMarkdownConfig: vi.fn() };
});

const silence = (command: {
  exitOverride: () => unknown;
  configureOutput: (output: object) => unknown;
  commands: unknown[];
}): void => {
  command.exitOverride();
  command.configureOutput({
    writeOut: () => {},
    writeErr: () => {},
  });
  for (const sub of command.commands as (typeof command)[]) {
    silence(sub);
  }
};

describe("config command", () => {
  beforeEach(() => {
    vi.mocked(printConfig.printGraphQLMarkdownConfig).mockResolvedValue(
      {} as never,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  const build = (projects: string[] = ["default", "admin"]) => {
    const command = getConfigCommand(projects);
    silence(command as never);
    return command;
  };

  test("show subcommand exposes --id and --format", () => {
    const show = build().commands.find((c) => {
      return c.name() === "show";
    })!;
    const flags = show.options.map((o) => {
      return o.long;
    });
    expect(flags).toEqual(
      expect.arrayContaining(["--id", "--format", "--schema", "--homepage"]),
    );
  });

  test("show subcommand has no --watch, --config or --no-telemetry", () => {
    const show = build().commands.find((c) => {
      return c.name() === "show";
    })!;
    const flags = show.options.map((o) => {
      return o.long;
    });
    expect(flags).not.toContain("--watch");
    expect(flags).not.toContain("--config");
    expect(flags).not.toContain("--no-telemetry");
  });

  test("show with no flags prints the default project with the cli trigger", async () => {
    await build().parseAsync(["node", "config", "show"]);

    expect(printConfig.printGraphQLMarkdownConfig).toHaveBeenCalledWith(
      { id: "default" },
      expect.objectContaining({ format: "inspect" }),
      undefined,
      { trigger: "cli" },
    );
  });

  test("config with no subcommand prints the default project", async () => {
    await build().parseAsync(["node", "config"]);

    expect(printConfig.printGraphQLMarkdownConfig).toHaveBeenCalledWith(
      { id: "default" },
      expect.objectContaining({ format: "inspect" }),
      undefined,
      { trigger: "cli" },
    );
  });

  test("--id admin with schema and json format is passed through", async () => {
    await build().parseAsync([
      "node",
      "config",
      "show",
      "--id",
      "admin",
      "-s",
      "x.graphql",
      "--format",
      "json",
    ]);

    expect(printConfig.printGraphQLMarkdownConfig).toHaveBeenCalledWith(
      { id: "admin" },
      expect.objectContaining({ schema: "x.graphql", format: "json" }),
      undefined,
      { trigger: "cli" },
    );
  });

  test("unknown project id rejects with the unknown project message", async () => {
    await expect(
      build().parseAsync(["node", "config", "show", "--id", "ghost"]),
    ).rejects.toThrow('Unknown project "ghost". Known: default, admin.');

    expect(printConfig.printGraphQLMarkdownConfig).not.toHaveBeenCalled();
  });

  test("skips the project check when the config could not be loaded", async () => {
    expect.assertions(1);

    const command = getConfigCommand(["default"], false);
    silence(command as never);
    await command.parseAsync(["node", "config", "show", "--id", "ghost"]);

    expect(printConfig.printGraphQLMarkdownConfig).toHaveBeenCalledWith(
      { id: "ghost" },
      expect.anything(),
      undefined,
      { trigger: "cli" },
    );
  });

  test("show --help ends with usage examples", async () => {
    expect.assertions(2);

    const command = getConfigCommand(["default"]);
    let help = "";
    silence(command as never);
    command.commands[0].configureOutput({
      writeOut: (text: string) => {
        help += text;
      },
      writeErr: () => {},
    });

    await expect(
      command.parseAsync(["node", "config", "show", "--help"]),
    ).rejects.toThrow();
    expect(help.trimEnd()).toMatch(
      /Examples:\n.*\$ gqlmd config show --id <project>$/s,
    );
  });

  test("--watch is rejected as an unknown option", async () => {
    await expect(
      build().parseAsync(["node", "config", "show", "--watch"]),
    ).rejects.toThrow(/unknown option '--watch'/);

    expect(printConfig.printGraphQLMarkdownConfig).not.toHaveBeenCalled();
  });
});
