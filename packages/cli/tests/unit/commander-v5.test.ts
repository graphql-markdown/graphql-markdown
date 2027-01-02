// Docusaurus ships commander v5: the command must work as its subcommand.
import { Command as V5 } from "commander5";
import { Command } from "commander";
import * as core from "@graphql-markdown/core";

import { getGraphQLMarkdownCli } from "../../src/index";

vi.mock("@graphql-markdown/core", () => {
  return {
    buildConfig: vi.fn(),
    maskPointer: (pointer: string) => {
      return pointer;
    },
    maskUrlsInText: (text: string) => {
      return text;
    },
    generateDocFromSchema: vi.fn(),
    startWatchSession: vi.fn(),
    createFileWatcher: vi.fn(),
    createScheduler: vi.fn(),
    DEFAULT_POLL_INTERVAL_SEC: 60,
    MIN_POLL_INTERVAL_SEC: 20,
  };
});

vi.mock("@graphql-markdown/logger", () => {
  return {
    default: vi.fn().mockResolvedValue({}),
    log: vi.fn(),
    LogLevel: { warn: "warn", error: "error" },
  };
});

const FORMATTER = "@graphql-markdown/formatters/docusaurus";

const buildV5 = (): InstanceType<typeof V5> => {
  return new V5("docusaurus").addCommand(
    getGraphQLMarkdownCli({ id: "default" }, undefined, FORMATTER),
  );
};

describe("commander v5 host", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(core.buildConfig).mockResolvedValue({ id: "default" } as never);
    vi.spyOn(globalThis.console, "dir").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("--print-config prints without generating", async () => {
    expect.hasAssertions();

    buildV5().parse(["node", "docusaurus", "graphql-to-doc", "--print-config"]);
    await vi.waitFor(() => {
      expect(core.buildConfig).toHaveBeenCalled();
    });

    expect(core.generateDocFromSchema).not.toHaveBeenCalled();
  });

  test("forwards override flags and --format", async () => {
    expect.hasAssertions();

    buildV5().parse([
      "node",
      "docusaurus",
      "graphql-to-doc",
      "--print-config",
      "-b",
      "/x",
      "--format",
      "json",
    ]);
    await vi.waitFor(() => {
      expect(core.buildConfig).toHaveBeenCalledWith(
        { id: "default" },
        expect.objectContaining({ base: "/x", format: "json" }),
        "default",
        expect.anything(),
      );
    });
  });

  test("--config warns with the --print-config wording", async () => {
    expect.assertions(1);

    vi.resetModules();
    const fresh = await import("../../src/index");
    const freshLog = vi.mocked((await import("@graphql-markdown/logger")).log);
    const freshCore = await import("@graphql-markdown/core");
    vi.mocked(freshCore.buildConfig).mockResolvedValue({
      id: "default",
    } as never);
    new V5("docusaurus")
      .addCommand(
        fresh.getGraphQLMarkdownCli({ id: "default" }, undefined, FORMATTER),
      )
      .parse(["node", "docusaurus", "graphql-to-doc", "--config"]);
    await vi.waitFor(() => {
      expect(freshLog).toHaveBeenCalledWith(
        expect.stringContaining("Use --print-config instead."),
        "warn",
      );
    });
  });

  test("an invalid --format is a clean commander error, not an uncaught Error", () => {
    expect.assertions(2);

    const errors: string[] = [];
    const exit = vi.spyOn(process, "exit").mockImplementation((() => {
      throw new Error("process.exit");
    }) as never);
    const stderr = vi
      .spyOn(process.stderr, "write")
      .mockImplementation((chunk: Uint8Array | string) => {
        errors.push(String(chunk));
        return true;
      });

    expect(() => {
      buildV5().parse([
        "node",
        "docusaurus",
        "graphql-to-doc",
        "--print-config",
        "--format",
        "bad",
      ]);
    }).toThrow("process.exit");

    stderr.mockRestore();
    exit.mockRestore();
    expect(errors.join("")).toContain("--format expects one of");
  });

  test("bare -h shows the command help under a v5 root", () => {
    expect.assertions(4);

    const out: string[] = [];
    const exit = vi.spyOn(process, "exit").mockImplementation((() => {
      throw new Error("process.exit");
    }) as never);
    const stdout = vi
      .spyOn(process.stdout, "write")
      .mockImplementation((chunk: Uint8Array | string) => {
        out.push(String(chunk));
        return true;
      });

    expect(() => {
      buildV5().parse(["node", "docusaurus", "graphql-to-doc", "-h"]);
    }).toThrow("process.exit");

    stdout.mockRestore();
    exit.mockRestore();
    expect(out.join("")).toContain("--homepage <homepage>");
    expect(out.join("").trimEnd()).toMatch(
      /Examples:\n.*\$ gqlmd graphql-to-doc --watch$/s,
    );
    expect(core.generateDocFromSchema).not.toHaveBeenCalled();
  });

  test("-h <file> sets the homepage under a v5 root", async () => {
    expect.hasAssertions();

    buildV5().parse([
      "node",
      "docusaurus",
      "graphql-to-doc",
      "--print-config",
      "-h",
      "./home.md",
    ]);
    await vi.waitFor(() => {
      expect(core.buildConfig).toHaveBeenCalledWith(
        { id: "default" },
        expect.objectContaining({ homepage: "./home.md" }),
        "default",
        expect.anything(),
      );
    });
  });

  test("an unknown option is a clean commander error, not a TypeError", () => {
    expect.assertions(2);

    const errors: string[] = [];
    const exit = vi.spyOn(process, "exit").mockImplementation((() => {
      throw new Error("process.exit");
    }) as never);
    const stderr = vi
      .spyOn(process.stderr, "write")
      .mockImplementation((chunk: Uint8Array | string) => {
        errors.push(String(chunk));
        return true;
      });

    expect(() => {
      buildV5().parse(["node", "docusaurus", "graphql-to-doc", "--typo"]);
    }).toThrow("process.exit");

    stderr.mockRestore();
    exit.mockRestore();
    expect(errors.join("")).toContain("unknown option '--typo'");
  });
});

describe("commander v5 host action errors", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.exitCode = undefined;
  });

  test.each([
    ["--watch-clean", ["--watch-clean"], "--watch-clean requires --watch."],
    [
      "--format without --print-config",
      ["--format", "json"],
      "--format requires --print-config.",
    ],
  ])(
    "%s logs one error line and sets the exit code, without rejecting",
    async (_name, flags, message) => {
      expect.hasAssertions();

      const unhandled = vi.fn();
      process.on("unhandledRejection", unhandled);
      const logger = await import("@graphql-markdown/logger");

      buildV5().parse(["node", "docusaurus", "graphql-to-doc", ...flags]);
      await vi.waitFor(() => {
        expect(process.exitCode).toBe(1);
      });
      await new Promise((resolve) => {
        return setImmediate(resolve);
      });
      process.off("unhandledRejection", unhandled);

      expect(unhandled).not.toHaveBeenCalled();
      expect(logger.log).toHaveBeenCalledTimes(1);
      expect(logger.log).toHaveBeenCalledWith(message, "error");
    },
  );
});

describe("commander v15 host", () => {
  test("help ends with usage examples", () => {
    expect.assertions(2);

    const out: string[] = [];
    const cli = getGraphQLMarkdownCli({ id: "default" });
    cli.exitOverride().configureOutput({
      writeOut: (text: string) => {
        out.push(text);
      },
    });
    const root = new Command().exitOverride().addCommand(cli);

    expect(() => {
      root.parse(["node", "gqlmd", "graphql-to-doc", "--help"]);
    }).toThrow();
    expect(out.join("").trimEnd()).toMatch(
      /Examples:\n.*\$ gqlmd graphql-to-doc --watch$/s,
    );
  });

  test("suggests the closest option for a typo", () => {
    expect.assertions(2);

    const errors: string[] = [];
    const cli = getGraphQLMarkdownCli({ id: "default" });
    cli.exitOverride().configureOutput({
      writeErr: (text: string) => {
        errors.push(text);
      },
    });
    const root = new Command().exitOverride().addCommand(cli);

    expect(() => {
      root.parse(["node", "gqlmd", "graphql-to-doc", "--prnt-config"]);
    }).toThrow();
    expect(errors.join("")).toContain("Did you mean --print-config?");
  });
});
