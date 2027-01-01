/**
 * Git history of GraphQL schema changes for GraphQL-Markdown.
 *
 * Builds the history of a schema from the SDL files committed to a git
 * repository, for the `"git"` source of `@graphql-markdown/changelog`.
 *
 * @module \@graphql-markdown/diff-git
 */

export { getGitHistory } from "./git/source.ts";
export { VERSION } from "./version.ts";
