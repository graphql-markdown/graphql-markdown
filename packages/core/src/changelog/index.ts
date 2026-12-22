/**
 * The schema changelog page: option validation, module loading and page
 * generation. Everything that builds the changelog itself lives in the
 * optional `@graphql-markdown/changelog` package.
 *
 * @packageDocumentation
 */
export { getChangelogOption } from "./config.ts";
export {
  CHANGELOG_PAGE_NAME,
  loadChangelogEntries,
  writeChangelogPage,
} from "./page.ts";
export { loadChangeBadges, resolveChangeBadges } from "./badges.ts";
