export { NOTICE_VERSION, DEFAULT_ENDPOINT } from "./constants.ts";
export { resolveConfigDir } from "./consent/config-dir.ts";
export { readState, writeState, getStatePath } from "./consent/state.ts";
export type { TelemetryState } from "./consent/state.ts";
export { detectCi } from "./consent/ci.ts";
export type { CiInfo } from "./consent/ci.ts";
export { isEnabled, getEndpoint } from "./consent/enabled.ts";
export type { EnabledContext } from "./consent/enabled.ts";
export { classifyPointer } from "./loader.ts";
export type { LoaderKind } from "./loader.ts";
export { sanitizeConfig, CONFIG_RULES, CLI_RULES } from "./payload/sanitize.ts";
export type { Rule, SanitizeResult } from "./payload/sanitize.ts";
export { buildPayload, fingerprint } from "./payload/payload.ts";
export type { PayloadInput } from "./payload/payload.ts";
export {
  errorTypeOf,
  ERROR_TYPES,
  NO_SCHEMA_ERROR,
  POST_ERROR_PREFIX,
} from "./payload/error-type.ts";
export {
  printDisclaimer,
  isNoticeDue,
  resetDisclaimer,
  FULL_NOTICE,
} from "./consent/disclaimer.ts";
export { track, encodeBody } from "./track.ts";
export type { TrackInput } from "./track.ts";
