import { Command } from "commander";
import { log } from "@graphql-markdown/logger";

import { addOverrideOptions } from "../../../src/config/override-options";

vi.mock("@graphql-markdown/logger", () => {
  return {
    log: vi.fn(),
    LogLevel: { warn: "warn" },
  };
});

const build = (
  addOptions: typeof addOverrideOptions = addOverrideOptions,
): { root: Command; out: string[] } => {
  const out: string[] = [];
  const command = addOptions(new Command("cmd")).action(() => {});
  command.exitOverride().configureOutput({
    writeOut: (text: string) => {
      out.push(text);
    },
    writeErr: () => {},
  });
  const root = new Command().exitOverride().addCommand(command);
  return { root, out };
};

const parse = (
  args: string[],
  addOptions: typeof addOverrideOptions = addOverrideOptions,
): Record<string, unknown> => {
  const { root } = build(addOptions);
  root.parse(["node", "gqlmd", "cmd", ...args]);
  return root.commands[0].opts();
};

describe("override options -h", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  test.each([["-h"], ["--pretty", "-h"], ["-h", "--pretty"]])(
    "%s shows the help and exits 0",
    (...args) => {
      expect.assertions(4);

      const { root, out } = build();

      expect(() => {
        root.parse(["node", "gqlmd", "cmd", ...args]);
      }).toThrow(expect.objectContaining({ exitCode: 0 }));
      expect(out.join("")).toContain("--homepage <homepage>");
      expect(out.join("")).not.toContain("-h,");
      expect(log).not.toHaveBeenCalled();
    },
  );

  test("--homepage sets the homepage without warning", () => {
    expect.assertions(2);

    expect(parse(["--homepage", "./home.md"])).toStrictEqual({
      homepage: "./home.md",
    });
    expect(log).not.toHaveBeenCalled();
  });

  test("-h <file> sets the homepage and warns once", async () => {
    expect.assertions(4);

    // The warning is once per process: load a fresh module so tests that ran
    // before (in any order) have not used it up.
    vi.resetModules();
    const fresh = await import("../../../src/config/override-options");

    expect(parse(["-h", "./home.md"], fresh.addOverrideOptions)).toStrictEqual({
      homepage: "./home.md",
    });
    expect(parse(["-h", "./other.md"], fresh.addOverrideOptions)).toStrictEqual(
      { homepage: "./other.md" },
    );
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining("use --homepage <file> instead"),
      "warn",
    );
  });

  test.each([
    [["-h", "./a.md", "--homepage", "./b.md"]],
    [["--homepage", "./b.md", "-h", "./a.md"]],
  ])("--homepage wins over -h in %j", (args) => {
    expect.assertions(1);

    expect(parse(args)).toStrictEqual({ homepage: "./b.md" });
  });
});
