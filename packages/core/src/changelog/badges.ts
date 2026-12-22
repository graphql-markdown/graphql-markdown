/**
 * Change badges ("new" / "updated"): resolves the name-keyed badge index built
 * by the optional `@graphql-markdown/changelog` package into a lookup keyed by
 * the schema objects the printer renders, so namespaced operations, custom
 * root types and grouped types are matched by identity, not by name.
 *
 * @packageDocumentation
 */
import {
  isEnumType,
  isInputObjectType,
  isInterfaceType,
  isObjectType,
} from "graphql";

import type {
  ChangeBadge,
  ChangeBadgeIndex,
  ChangeBadgeLookup,
  ChangelogBadgesSettings,
  ChangelogConfig,
  GraphQLSchema,
  Maybe,
} from "@graphql-markdown/types";

import { log, LogLevel } from "@graphql-markdown/logger";

import type { ChangelogReleaseInfo } from "./entries.ts";
import {
  loadChangelogModule,
  type ChangelogEntryLike,
  type BadgeWindowOptionsLike,
  type ChangelogModule,
} from "./loader.ts";

/** Prefix of every change badge log line. */
const BADGES_LOG_PREFIX = "Change badges:";

/** Fallback reason when the git source has no reachable tag. */
const NO_TAGS_REASON = "no git tags are reachable";

/** Fallback reason when the entries come from a snapshot. */
const SNAPSHOT_REASON = "the snapshot source has no tags";

/** Fallback reason when the changelog package gives no release information. */
const NO_RELEASE_INFO_REASON = "no release information is available";

/**
 * Normalizes the `changelog.badges` option.
 *
 * @param badges - The configured value
 * @returns The settings (`true` is `{ latest: "entry" }`), or `undefined`
 *   when the badges are off
 */
export const normalizeBadgesSettings = (
  badges: ChangelogConfig["badges"],
): ChangelogBadgesSettings | undefined => {
  if (badges === true) {
    return { latest: "entry" };
  }
  if (badges === undefined || badges === false) {
    return undefined;
  }
  return badges;
};

/**
 * The window options of the badges: the one place that combines the settings
 * with the latest release, shared by the badge index and the changelog page.
 *
 * @param settings - The normalized badge settings
 * @param releaseInfo - The release information of the entries, when known
 * @returns The options of the changelog package's `selectBadgeWindow`
 */
export const badgeWindowOptions = (
  settings: ChangelogBadgesSettings,
  releaseInfo: ChangelogReleaseInfo | undefined,
): BadgeWindowOptionsLike => {
  const latestRelease = releaseInfo?.latestRelease;
  return {
    ...settings,
    ...(latestRelease === undefined ? {} : { latestRelease }),
  };
};

/**
 * Display label of an entry: its label, else its date, else its ref.
 *
 * @param entry - The changelog entry
 * @returns The label
 */
const entryLabel = (entry: ChangelogEntryLike): string => {
  return entry.label ?? (entry.date || entry.ref);
};

/**
 * Pluralizes a changelog entry count.
 *
 * @param count - The number of entries
 * @returns `1 entry` or `n entries`
 */
const countEntries = (count: number): string => {
  return count === 1 ? "1 entry" : `${count} entries`;
};

/**
 * Reports when `changelog.since` or the entry cap may have cut the oldest
 * entries of the latest release: the window then ends at the oldest loaded
 * entry. A history that starts at the `initial` entry is complete.
 *
 * @param entries - The loaded entries, newest first
 * @param window - The window entries
 * @param config - The changelog configuration
 * @param cap - The cap of the history entries
 */
const reportTruncatedWindow = (
  entries: ChangelogEntryLike[],
  window: ChangelogEntryLike[],
  config: ChangelogConfig,
  cap: number,
): void => {
  const oldest = entries.at(-1);
  if (oldest === undefined || oldest.initial === true) {
    return;
  }
  if (!window.includes(oldest)) {
    return;
  }
  if (config.since !== undefined) {
    log(
      `${BADGES_LOG_PREFIX} the window starts at changelog.since (${config.since}); remove changelog.since to cover the whole release.`,
      LogLevel.info,
    );
  } else if (entries.length >= cap) {
    log(
      `${BADGES_LOG_PREFIX} the changelog is capped at ${cap} entries and the latest release may start earlier; raise the cap to cover the whole release.`,
      LogLevel.warn,
    );
  }
};

/**
 * Why no release is reachable.
 *
 * @param releaseInfo - The release information of the entries, when known
 * @returns The reason, to include in the warning
 */
const noReleaseReason = (
  releaseInfo: ChangelogReleaseInfo | undefined,
): string => {
  if (releaseInfo === undefined) {
    return NO_RELEASE_INFO_REASON;
  }
  return releaseInfo.source === "snapshot" ? SNAPSHOT_REASON : NO_TAGS_REASON;
};

/**
 * Builds the badge index of the window and logs which window is in use.
 *
 * @param changelogModule - The changelog package
 * @param entries - The loaded entries, newest first
 * @param settings - The badge settings
 * @param config - The changelog configuration
 * @param releaseInfo - The release information of the entries, when known
 * @returns The index
 */
const buildIndex = (
  changelogModule: ChangelogModule,
  entries: ChangelogEntryLike[],
  settings: ChangelogBadgesSettings,
  config: ChangelogConfig,
  releaseInfo: ChangelogReleaseInfo | undefined,
): ChangeBadgeIndex => {
  if (settings.latest === "entry") {
    const newest = entries.find((entry) => {
      return entry.changes.length > 0;
    });
    if (newest !== undefined) {
      log(
        `${BADGES_LOG_PREFIX} newest entry ${entryLabel(newest)}`,
        LogLevel.info,
      );
    }
    return changelogModule.buildChangeBadgeIndex(entries);
  }
  const { latestRelease } = releaseInfo ?? {};
  const window = changelogModule.selectBadgeWindow(
    entries,
    badgeWindowOptions(settings, releaseInfo),
  );
  if (window.reason === "no-release") {
    log(
      `${BADGES_LOG_PREFIX} changelog.badges.latest is "release" but ${noReleaseReason(releaseInfo)}; badges follow the newest entry.`,
      LogLevel.warn,
    );
  } else if (window.reason === "empty-release") {
    log(
      `${BADGES_LOG_PREFIX} latest release ${latestRelease} has no schema change, no badge shown.`,
      LogLevel.info,
    );
  } else {
    const label =
      settings.includeUnreleased === true
        ? `${latestRelease} + unreleased`
        : latestRelease;
    log(
      `${BADGES_LOG_PREFIX} ${label} (${countEntries(window.entries.length)})`,
      LogLevel.info,
    );
    reportTruncatedWindow(
      entries,
      window.entries,
      config,
      changelogModule.MAX_CHANGELOG_ENTRIES,
    );
  }
  return changelogModule.buildBadgeIndexFromWindow(window);
};

/**
 * Finds the schema object of a member (field, input field or enum value).
 *
 * @param schema - The current schema
 * @param typeName - The name of the parent type
 * @param memberName - The name of the member
 * @returns The member object, or `undefined` when the schema has none
 */
const findMember = (
  schema: GraphQLSchema,
  typeName: string,
  memberName: string,
): object | undefined => {
  const type = schema.getType(typeName);
  if (isEnumType(type)) {
    return type.getValue(memberName) ?? undefined;
  }
  if (isObjectType(type) || isInterfaceType(type) || isInputObjectType(type)) {
    const fields = type.getFields();
    // `hasOwn` keeps names such as "constructor" from matching the prototype
    return Object.hasOwn(fields, memberName) ? fields[memberName] : undefined;
  }
  return undefined;
};

/**
 * Resolves a structured badge index against a schema.
 *
 * Entries naming an entity absent from the schema (removed, renamed) are skipped.
 *
 * @param index - The badges by type name, and by member name within each type
 * @param schema - The current schema
 * @returns The badges by schema object
 */
export const resolveChangeBadges = (
  index: ChangeBadgeIndex,
  schema: GraphQLSchema,
): Map<object, ChangeBadge> => {
  const badges = new Map<object, ChangeBadge>();
  for (const [typeName, badge] of index.types) {
    const type = schema.getType(typeName);
    if (type) {
      badges.set(type, badge);
    }
  }
  for (const [typeName, members] of index.members) {
    for (const [memberName, badge] of members) {
      const member = findMember(schema, typeName, memberName);
      if (member !== undefined) {
        badges.set(member, badge);
      }
    }
  }
  return badges;
};

/**
 * Whether any change of the entries reports a change path and a category,
 * which the badges are built from.
 *
 * @param entries - The changelog entries
 * @returns `true` when at least one change carries both
 */
const hasStructuredChanges = (entries: ChangelogEntryLike[]): boolean => {
  return entries.some((entry) => {
    return entry.changes.some((change) => {
      return change.changePath !== undefined && change.category !== undefined;
    });
  });
};

/** Options of {@link loadChangeBadges}. */
interface LoadChangeBadgesOptions {
  /** The changelog configuration, the badges are off unless `badges` is set to `true` or an object. */
  config: Maybe<ChangelogConfig>;
  /** The loaded changelog entries, `undefined` when unavailable. */
  entries: ChangelogEntryLike[] | undefined;
  /** The current schema. */
  schema: GraphQLSchema;
  /** The release information of the entries, when the changelog package provides it. */
  releaseInfo?: ChangelogReleaseInfo;
}

/**
 * Builds the change badge lookup of the latest schema version.
 *
 * Never throws: when the changelog package or the structured changes are
 * unavailable, a warning is logged and no badges are shown. Unavailable
 * entries are silent, the cause is already logged when they are loaded.
 *
 * @param options - The changelog configuration, entries and schema
 * @returns The lookup, or `undefined` when there is no badge to show
 *
 * @internal
 */
export const loadChangeBadges = async ({
  config,
  entries,
  schema,
  releaseInfo,
}: LoadChangeBadgesOptions): Promise<ChangeBadgeLookup | undefined> => {
  const settings = normalizeBadgesSettings(config?.badges);
  if (
    config === undefined ||
    config === null ||
    settings === undefined ||
    entries === undefined
  ) {
    return undefined;
  }
  try {
    if (
      entries.some((entry) => {
        return entry.changes.length > 0;
      }) &&
      !hasStructuredChanges(entries)
    ) {
      log(
        "The change badges are not shown: the changelog entries have no changePath and category. They were recorded before change paths existed, or the diff module does not report them. Run `gqlmd changelog update` after the next schema change to record an entry that does.",
        LogLevel.warn,
      );
      return undefined;
    }
    const changelogModule = await loadChangelogModule(true);
    if (changelogModule === undefined) {
      return undefined;
    }
    const index = buildIndex(
      changelogModule,
      entries,
      settings,
      config,
      releaseInfo,
    );
    const badges = resolveChangeBadges(index, schema);
    return badges.size > 0 ? badges : undefined;
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : String(error);
    log(`The change badges are not shown: ${detail}.`, LogLevel.warn);
    return undefined;
  }
};
