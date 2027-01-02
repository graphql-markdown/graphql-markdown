/**
 * Messages shown when polling a remote schema fails.
 *
 * @module watch/poll-messages
 */
import { maskUrlsInText } from "@graphql-markdown/utils";
import type { PollerStateInfo } from "./poller.ts";

const AUTH_HINT = "Check the loader headers or token.";
const NOT_FOUND_HINT = "Check the URL or path.";
// GitHub answers 404, not 403, when the token cannot read a private repository.
const GIT_HOST_HINT = "For a private repository, check the token can read it.";

const hintsFor = (info: PollerStateInfo | undefined): string[] => {
  if (info?.hint === "auth") return [AUTH_HINT];
  if (info?.hint !== "not-found") return [];
  return info.gitHost ? [NOT_FOUND_HINT, GIT_HOST_HINT] : [NOT_FOUND_HINT];
};

/**
 * Builds the message logged when a polled schema becomes unreachable.
 *
 * @param error - Error raised by the failed load.
 * @param info - Failure hint reported by the poller.
 * @returns The message, with a hint on what to check when one is known.
 */
export const pollerDownMessage = (
  error: unknown,
  info?: PollerStateInfo,
): string => {
  const reason = maskUrlsInText(
    error instanceof Error ? error.message : String(error),
  );
  return [
    `Cannot reach the remote schema: ${reason}`,
    "Keeping the last generated documentation and retrying.",
    ...hintsFor(info),
  ].join(" ");
};
