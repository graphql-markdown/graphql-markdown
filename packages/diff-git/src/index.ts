/**
 * Git history of GraphQL schema changes for GraphQL-Markdown.
 *
 * Builds the history of a schema from the SDL files committed to a git
 * repository, for the `"git"` source of `@graphql-markdown/changelog`.
 *
 * Also a diff module ({@link DiffModule}): the documentation is outdated when
 * the schema differs from the last generated one or, without such a record,
 * from the one committed at the `ref` option.
 *
 * @module \@graphql-markdown/diff-git
 */

export { getSchemaHash } from "@graphql-markdown/diff";
export {
  checkSchemaChanges,
  getSchemaChanges,
  updateSchemaReference,
  validateOptions,
} from "./diff-method.ts";
export { getGitHistory } from "./git/source.ts";
export { VERSION } from "./version.ts";
