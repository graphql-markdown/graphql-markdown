/** Change badge kinds the printer emits as `gqlmd-mdx-badge-<kind>` classes. */
export type ChangeBadge = "new" | "updated";

/** Every change badge kind. */
export const CHANGE_BADGES: readonly ChangeBadge[] = ["new", "updated"];

/** Class prefix of the printer's change badge mark, followed by the kind. */
export const CHANGE_BADGE_CLASS_PREFIX = "gqlmd-mdx-badge-";

/**
 * Sidebar label per change badge: lowercase words, like the `deprecated`
 * badge. Matches the text the printer renders in the page body.
 */
export const CHANGE_BADGE_LABELS: Record<ChangeBadge, string> = {
  new: "new",
  updated: "updated",
};

/** Label of the sidebar badge on a deprecated leaf. */
export const DEPRECATED_BADGE_LABEL = "deprecated";

export interface LeafBadge {
  label: string;
  color: "error" | "info" | "success";
  variant: "solid" | "subtle";
}

/** Sidebar badge colour per label; one source for the leaf and body styles. */
const LEAF_BADGE_COLORS: Record<string, LeafBadge["color"]> = {
  [DEPRECATED_BADGE_LABEL]: "error",
  [CHANGE_BADGE_LABELS.new]: "success",
  [CHANGE_BADGE_LABELS.updated]: "info",
};

/** Change badges are solid for visibility; `deprecated` stays subtle. */
const LEAF_BADGE_VARIANT = "solid";

const toLeafBadge = (label: string): LeafBadge => {
  return {
    label,
    color: LEAF_BADGE_COLORS[label]!,
    variant: label === DEPRECATED_BADGE_LABEL ? "subtle" : LEAF_BADGE_VARIANT,
  };
};

/**
 * The single badge and accessible name of a sidebar leaf. A leaf shows one
 * badge: `deprecated` wins over a change badge.
 */
export const buildLeafBadge = (
  title: string,
  isDeprecated: boolean,
  changeBadge?: ChangeBadge,
): { badge?: LeafBadge; "aria-label"?: string } => {
  const label = isDeprecated
    ? DEPRECATED_BADGE_LABEL
    : changeBadge
      ? CHANGE_BADGE_LABELS[changeBadge]
      : undefined;
  if (label === undefined) return {};
  return { badge: toLeafBadge(label), "aria-label": `${title} (${label})` };
};
