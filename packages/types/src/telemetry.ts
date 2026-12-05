/** Entry point that triggered the telemetry event. */
export type TelemetryTrigger =
  "cli" | "create" | "docusaurus" | "nuxt" | "programmatic";

/** Kind of telemetry event. */
export type TelemetryEvent =
  "config" | "create_scaffold" | "create_wire" | "generate";

/** Detected CI provider (`other` for a generic `CI` variable). */
export type CiProvider =
  | "appveyor"
  | "aws-codebuild"
  | "azure-pipelines"
  | "bitbucket"
  | "buildkite"
  | "circleci"
  | "cloudflare-pages"
  | "drone"
  | "github-actions"
  | "gitlab"
  | "jenkins"
  | "netlify"
  | "other"
  | "render"
  | "teamcity"
  | "travis"
  | "vercel";

/** Anonymous telemetry payload, version 1. Contains no identifier. */
export interface TelemetryPayload {
  /** Payload schema version. */
  v: 1;
  event: TelemetryEvent;
  pkg: string;
  pkgVersion: string;
  nodeMajor: number;
  /** GraphQL major version, or `"unknown"`. */
  graphqlMajor: number | "unknown";
  os: string;
  ci: boolean;
  ciProvider?: CiProvider;
  pm: "bun" | "npm" | "pnpm" | "unknown" | "yarn";
  firstRun: boolean;
  trigger: TelemetryTrigger;
  container: boolean;
  wsl: boolean;
  /** Loader kinds of the schema pointer(s). */
  loader?: string[] | string;
  /** Sanitized config sources. */
  config?: Record<string, unknown>;
  cli?: Record<string, unknown>;
  /** Count of dropped unknown top-level keys. */
  unknownKeys?: number;
  /** Create target preset (create events). */
  target?: string;
  /** Docs generator migrated from via `--from` (create events). */
  from?: "magidoc" | "other" | "spectaql";
  /** Create mode (create events). */
  mode?: "scaffold" | "wire";
  /** Pages generated (generate events). */
  pages?: number;
  /** Generation time, rounded to 100 ms (generate events). */
  durationMs?: number;
  /** Failure type, only on failure (generate events). */
  errorType?: string;
}
