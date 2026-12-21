import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

import type {
  CliOptions,
  ConfigOptions,
  TelemetryEvent,
  TelemetryPayload,
  TelemetryTrigger,
} from "@graphql-markdown/types";

import { detectCi } from "../consent/ci.ts";
import { classifyPointer } from "../loader.ts";
import { CLI_RULES, CONFIG_RULES, sanitizeConfig } from "./sanitize.ts";

export interface PayloadInput {
  event?: TelemetryEvent;
  trigger: TelemetryTrigger;
  pkg: string;
  pkgVersion: string;
  /** `versionInfo.major` of the loaded `graphql`. */
  graphqlMajor?: unknown;
  config?: ConfigOptions;
  cli?: CliOptions;
  /** Create events only. */
  target?: string;
  /** Create events only: the docs generator migrated from (--from). */
  from?: string;
  mode?: "scaffold" | "wire";
  /** Generate events only. */
  pages?: number;
  durationMs?: number;
  errorType?: string;
  /** True only when no state file existed before this run. */
  noStateBefore?: boolean;
  env?: NodeJS.ProcessEnv;
}

const detectPm = (env: NodeJS.ProcessEnv): TelemetryPayload["pm"] => {
  const name = /^(npm|pnpm|yarn|bun)\//.exec(env.npm_config_user_agent ?? "");
  return (name?.[1] as TelemetryPayload["pm"] | undefined) ?? "unknown";
};

const isWsl = (env: NodeJS.ProcessEnv): boolean => {
  if (env.WSL_DISTRO_NAME) {
    return true;
  }
  try {
    return readFileSync("/proc/version", "utf8")
      .toLowerCase()
      .includes("microsoft");
  } catch {
    return false;
  }
};

const isContainer = (env: NodeJS.ProcessEnv): boolean => {
  return (
    existsSync("/.dockerenv") ||
    env.CODESPACES !== undefined ||
    env.REMOTE_CONTAINERS !== undefined
  );
};

const applySanitizedSection = (
  payload: TelemetryPayload,
  section: "cli" | "config",
  source: CliOptions | ConfigOptions,
  rules: Parameters<typeof sanitizeConfig>[1],
): number => {
  const result = sanitizeConfig(source, rules);
  if (section === "config") {
    payload.config = result.value;
  } else {
    payload.cli = result.value;
  }
  if (payload.loader === undefined && source.schema !== undefined) {
    payload.loader = classifyPointer(source.schema);
  }
  return result.unknownKeys;
};

// Durations are rounded to 100 ms so exact timings cannot fingerprint a machine.
const DURATION_BUCKET_MS = 100;
// Sanity cap: anything at or above this is not a real graphql major version.
const MAX_GRAPHQL_MAJOR = 100;

const applyGenerateFields = (
  payload: TelemetryPayload,
  input: PayloadInput,
): void => {
  const { pages, durationMs, errorType } = input;
  if (typeof pages === "number" && Number.isInteger(pages) && pages >= 0) {
    payload.pages = pages;
  }
  if (
    typeof durationMs === "number" &&
    Number.isFinite(durationMs) &&
    durationMs >= 0
  ) {
    payload.durationMs =
      Math.round(durationMs / DURATION_BUCKET_MS) * DURATION_BUCKET_MS;
  }
  if (typeof errorType === "string" && errorType !== "") {
    payload.errorType = errorType;
  }
};

const VERSION_RE =
  /^(\d{1,4}\.\d{1,4})(?:\.\d{1,4})?(?:-(alpha|beta|rc|canary|next)(?:\.\d{1,3})?(?![0-9A-Za-z]))?/;

/** Reduces a package version to `major.minor` (patch and prerelease dropped), else "unknown". */
const truncateVersion = (value: string): string => {
  const m = VERSION_RE.exec(value);
  if (m === null) return "unknown";
  if (m[2]) return m[1];
  return /^\d{1,4}\.\d{1,4}(\.\d{1,4})?$/.test(value) ? m[1] : "unknown";
};

/** Known `--from` tools; anything else is sent as "other", never as free text. */
const MIGRATION_SOURCES = new Set(["spectaql", "magidoc"]);

export const buildPayload = (input: PayloadInput): TelemetryPayload => {
  const env = input.env ?? process.env;
  const { ci, ciProvider } = detectCi(env);
  const major = input.graphqlMajor;
  const payload: TelemetryPayload = {
    v: 1,
    event: input.event ?? "config",
    pkg: input.pkg,
    pkgVersion: truncateVersion(input.pkgVersion),
    nodeMajor: Number.parseInt(process.versions.node, 10),
    graphqlMajor:
      typeof major === "number" &&
      Number.isInteger(major) &&
      major >= 0 &&
      major < MAX_GRAPHQL_MAJOR
        ? major
        : "unknown",
    os: process.platform,
    ci,
    pm: detectPm(env),
    firstRun: !ci && input.noStateBefore === true,
    trigger: input.trigger,
    container: isContainer(env),
    wsl: isWsl(env),
  };
  if (ciProvider) {
    payload.ciProvider = ciProvider;
  }
  let unknownKeys = 0;
  if (input.config) {
    unknownKeys += applySanitizedSection(
      payload,
      "config",
      input.config,
      CONFIG_RULES,
    );
  }
  if (input.cli) {
    unknownKeys += applySanitizedSection(payload, "cli", input.cli, CLI_RULES);
  }
  if (unknownKeys > 0) {
    payload.unknownKeys = unknownKeys;
  }
  if (input.target !== undefined) {
    payload.target = input.target;
  }
  if (input.from !== undefined) {
    payload.from = MIGRATION_SOURCES.has(input.from)
      ? (input.from as "magidoc" | "spectaql")
      : "other";
  }
  if (input.mode !== undefined) {
    payload.mode = input.mode;
  }
  applyGenerateFields(payload, input);
  return payload;
};

/** Locale-independent code-unit comparison, so fingerprints are deterministic. */
const compareKeys = (a: string, b: string): number => {
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
};

const canonical = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(canonical);
  }
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(
      Object.keys(value)
        .sort(compareKeys)
        .map((k) => {
          return [k, canonical((value as Record<string, unknown>)[k])];
        }),
    );
  }
  return value;
};

/** SHA-256 of the canonical sorted-key JSON, excluding `firstRun`. */
export const fingerprint = (payload: TelemetryPayload): string => {
  const rest: Partial<TelemetryPayload> = { ...payload };
  delete rest.firstRun;
  return createHash("sha256")
    .update(JSON.stringify(canonical(rest)))
    .digest("hex");
};
