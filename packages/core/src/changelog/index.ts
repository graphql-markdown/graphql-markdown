/**
 * The schema changelog page: option validation, module loading and page
 * generation. Everything that builds the changelog itself lives in the
 * optional `@graphql-markdown/changelog` package.
 *
 * @packageDocumentation
 */
export { getChangelogOption } from "./config.ts";
export { loadChangelogEntries } from "./entries.ts";
export type { ChangelogReleaseInfo } from "./entries.ts";
export { CHANGELOG_PAGE_NAME, writeChangelogPage } from "./page.ts";
export { loadChangeBadges } from "./badges.ts";
