import { DEFAULT_SNAPSHOT_DIR } from "./snapshot.ts";

/** Instance id of the default project, which keeps the unsuffixed directory. */
const DEFAULT_INSTANCE_ID = "default";

/** Characters allowed in the instance suffix of a snapshot directory. */
const UNSAFE_ID_CHARS = /[^A-Za-z0-9._-]/g;

/** Replacement for unsafe characters and for ids that are not a usable name. */
const ID_REPLACEMENT = "_";

/**
 * Default snapshot directory of a project instance, relative to the project
 * root, used when `changelog.file` is not set. Two instances (graphql-config
 * projects, Docusaurus plugin instances) must not share one directory.
 *
 * The default instance keeps `.graphql-markdown/changelog`; any other id gets
 * `.graphql-markdown/changelog-<id>`, with the id restricted to
 * `[A-Za-z0-9._-]` (other characters become `_`; an empty, `.` or `..` id
 * becomes `_`) so it cannot traverse out of the directory.
 *
 * @param instanceId - The project instance id, when known.
 * @returns The snapshot directory relative to the project root.
 */
export const defaultSnapshotDir = (instanceId?: string | null): string => {
  if (
    instanceId === undefined ||
    instanceId === null ||
    instanceId === DEFAULT_INSTANCE_ID
  ) {
    return DEFAULT_SNAPSHOT_DIR;
  }
  let safe = instanceId.replaceAll(UNSAFE_ID_CHARS, ID_REPLACEMENT);
  if (safe === "" || safe === "." || safe === "..") {
    safe = ID_REPLACEMENT;
  }
  return `${DEFAULT_SNAPSHOT_DIR}-${safe}`;
};
