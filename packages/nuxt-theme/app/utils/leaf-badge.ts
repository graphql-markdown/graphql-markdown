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

/**
 * Colour and variant of each change badge: the one source for the sidebar leaf
 * and the page body (`BADGE_STYLES`). Solid for visibility.
 */
export const CHANGE_BADGE_STYLES: Record<
  ChangeBadge,
  { color: LeafBadge["color"]; variant: LeafBadge["variant"] }
> = {
  new: { color: "success", variant: "solid" },
  updated: { color: "info", variant: "solid" },
};

/** `deprecated` keeps its subtle error style. */
const DEPRECATED_BADGE_STYLE: Pick<LeafBadge, "color" | "variant"> = {
  color: "error",
  variant: "subtle",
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
  const badge: LeafBadge | undefined = isDeprecated
    ? { label: DEPRECATED_BADGE_LABEL, ...DEPRECATED_BADGE_STYLE }
    : changeBadge
      ? {
          label: CHANGE_BADGE_LABELS[changeBadge],
          ...CHANGE_BADGE_STYLES[changeBadge],
        }
      : undefined;
  if (badge === undefined) return {};
  return { badge, "aria-label": `${title} (${badge.label})` };
};
