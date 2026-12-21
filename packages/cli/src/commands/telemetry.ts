/**
 * `telemetry` command, with its `enable`, `disable` and `status` subcommands.
 * All output goes to stderr so piped stdout stays clean.
 *
 * @module telemetry-command
 */

import { Command } from "../commander";
import {
  detectCi,
  getStatePath,
  readState,
  resolveConfigDir,
  writeState,
} from "@graphql-markdown/telemetry";

const isSet = (value: string | undefined): boolean => {
  return (
    value !== undefined && value !== "" && value !== "0" && value !== "false"
  );
};

/**
 * Tells which source disables telemetry, if any.
 */
const getDisabledSource = (
  env: NodeJS.ProcessEnv,
  state: ReturnType<typeof readState>,
): string | undefined => {
  if (isSet(env.DO_NOT_TRACK)) {
    return "env (DO_NOT_TRACK)";
  }
  if (isSet(env.GRAPHQL_MARKDOWN_TELEMETRY_DISABLED)) {
    return "env (GRAPHQL_MARKDOWN_TELEMETRY_DISABLED)";
  }
  if (state === null) {
    return "file (unreadable telemetry.json)";
  }
  if (state?.reason === "sunset") {
    return "file (sunset)";
  }
  if (state && !state.enabled) {
    return "file (gqlmd telemetry disable)";
  }
  return undefined;
};

/**
 * Description of the `telemetry enable` subcommand.
 */
const ENABLE_DESCRIPTION = "Enable anonymous usage telemetry" as const;

/**
 * Description of the `telemetry disable` subcommand.
 */
const DISABLE_DESCRIPTION = "Disable anonymous usage telemetry" as const;

/**
 * Description of the `telemetry status` subcommand.
 */
const STATUS_DESCRIPTION =
  "Show whether telemetry is enabled and what disables it" as const;

/**
 * Builds the `telemetry` command.
 *
 * @param env - Environment, injectable for tests.
 */
export const getTelemetryCommand = (
  env: NodeJS.ProcessEnv = process.env,
): Command => {
  const write = (message: string): void => {
    process.stderr.write(`${message}\n`);
  };

  const enable = new Command("enable")
    .description(ENABLE_DESCRIPTION)
    .action(() => {
      writeState({ enabled: true, reason: undefined });
      write("Telemetry enabled.");
    });

  const disable = new Command("disable")
    .description(DISABLE_DESCRIPTION)
    .action(() => {
      writeState({ enabled: false, reason: "user" });
      write("Telemetry disabled.");
    });

  const status = new Command("status")
    .description(STATUS_DESCRIPTION)
    .action(() => {
      const state = readState();
      const source = getDisabledSource(env, state);
      const { ci, ciProvider } = detectCi(env);
      write(`Telemetry: ${source ? "disabled" : "enabled"}`);
      write(`Disabled by: ${source ?? "-"}`);
      write(`CI provider: ${ci ? (ciProvider ?? "other") : "none"}`);
      write(`Config dir: ${resolveConfigDir()}`);
      write(`State file: ${getStatePath()}`);
    });

  // Only registered under gqlmd (commander v15), so no foreign-ancestor handling is needed.
  return new Command("telemetry")
    .description("Manage anonymous usage telemetry")
    .addCommand(enable)
    .addCommand(disable)
    .addCommand(status);
};
