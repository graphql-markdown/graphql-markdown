import { extractAnchor } from "./api-document";

/** The subset of a `queryCollectionSearchSections` item this helper touches. */
export interface SearchSection {
  [key: string]: unknown;
  id: string;
  title: string;
  titles: string[];
  level: number;
  content: string;
}

const stripAnchorMarker = (value: string): string => {
  const anchor = extractAnchor(value);
  return anchor ? anchor.text.trim() : value;
};

/**
 * Removes Shiki theme CSS (`html .shiki span {...}`) that leaks into indexed
 * content. Plain index scanning rather than a regex, so there is no
 * backtracking risk.
 */
export const stripShikiCss = (content: string): string => {
  let result = content;
  let from = 0;
  for (;;) {
    const marker = result.indexOf(".shiki", from);
    if (marker === -1) break;
    const open = result.indexOf("{", marker);
    const close = open === -1 ? -1 : result.indexOf("}", open);
    if (close === -1) break;
    let start = result.lastIndexOf("html", marker);
    if (start === -1 || result.slice(start, marker).includes("}")) {
      start = marker;
    }
    result = `${result.slice(0, start)} ${result.slice(close + 1)}`;
    from = start;
  }
  return result.split(/\s+/).filter(Boolean).join(" ");
};

const anchorFromId = (id: string): string => {
  const base = id.split("#")[0] ?? id;
  return base.split("/").findLast(Boolean) ?? base;
};

/**
 * Replaces characters Nuxt UI's `highlight` HTML-escapes into multi-character
 * entities (quotes, apostrophes, ampersands, angle brackets). Its
 * `truncateHTMLFromStart` (Nuxt UI runtime/utils/search.js) trims escaped
 * text by character count and can cut through an entity, leaving a stray
 * `quot;` in the snippet. Indexed text without such characters avoids it.
 */
export const normalizeSearchText = (value: string): string => {
  return value
    .replaceAll('"', "")
    .replaceAll("'", "\u2019")
    .replaceAll("&", "+")
    .replaceAll("<", "\u2039")
    .replaceAll(">", "\u203A");
};

/**
 * Cleans search sections and, in flat (single-page) mode, points every
 * section at its entry's `#<anchorId>` so it matches the single-page
 * sidebar's leaf paths (Nuxt UI buckets files by `id.split("#")[0]`, which
 * is empty for a bare hash id and falls back to the whole id).
 *
 * Away from the single page a bare hash leads nowhere, and `/base#anchor` would
 * not match its sidebar leaf (same bucketing), so sections point at the entry's
 * own page, which redirects to the anchor. The changelog is a page of its own
 * and keeps its ids.
 */
export const toSinglePageSearchSections = <T extends SearchSection>(
  files: readonly T[],
  isFlat: boolean,
  {
    isOnSinglePage = true,
    changelogPath,
  }: { isOnSinglePage?: boolean; changelogPath?: string } = {},
): T[] => {
  return files.map((file) => {
    const cleaned = {
      ...file,
      title: normalizeSearchText(stripAnchorMarker(file.title)),
      titles: file.titles.map((t) => {
        return normalizeSearchText(stripAnchorMarker(t));
      }),
      content: normalizeSearchText(stripShikiCss(file.content)),
    };
    const pagePath = file.id.split("#")[0] ?? file.id;
    if (!isFlat || pagePath === changelogPath) {
      return cleaned;
    }
    const id = isOnSinglePage ? `#${anchorFromId(file.id)}` : pagePath;
    return { ...cleaned, id };
  });
};

/** Prefix of the synthetic group ids; the node's position keeps them unique. */
const SEARCH_GROUP_ID_PREFIX = "search-group-";

/** The group wrapping a top-level page in the search dialog. */
interface SearchGroup {
  title?: string;
  path: string;
  children: unknown[];
}

/**
 * Shapes the navigation for Nuxt UI's UContentSearch. It keys each
 * CommandPalette group by `group.path` and silently drops groups without an
 * `id`, so a branch without a `path` gets a synthetic one. Once any top-level
 * node has children, it also lists only those children, so a top-level page
 * (the changelog) is wrapped in a group of its own.
 * Returns a shallow copy; the input is not mutated.
 */
export const withSearchGroupIds = <
  T extends { title?: string; path?: string; children?: unknown[] },
>(
  navigation: readonly T[],
): (SearchGroup | T)[] => {
  const isGrouped = navigation.some((node) => {
    return Boolean(node.children?.length);
  });
  return navigation.map((node, index) => {
    const path = `${SEARCH_GROUP_ID_PREFIX}${index}`;
    if (!node.children) {
      return isGrouped
        ? { title: node.title, path, children: [node] }
        : { ...node };
    }
    return node.path ? { ...node } : { ...node, path };
  });
};
