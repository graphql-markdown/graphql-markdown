#!/usr/bin/env node

/* istanbul ignore file */

/**
 * Entry point for the GraphQL Markdown CLI.
 * Loads configuration from graphql-config and sets up command-line interface.
 * @module
 */

import type { GraphQLExtensionDeclaration } from "@graphql-markdown/types";

import { EXTENSION_NAME, run } from "./program";

export { EXTENSION_NAME };

/**
 * GraphQL config extension declaration for GraphQL Markdown
 * @returns Extension configuration object
 */
export const graphQLConfigExtension: GraphQLExtensionDeclaration = () => {
  return { name: EXTENSION_NAME } as GraphQLExtensionDeclaration;
};

void run(process.argv);
