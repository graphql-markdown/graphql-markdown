/**
 * Module providing utilities for handling GraphQL example directives and printing example values.
 *
 * @packageDocumentation
 */

import type {
  DirectiveExampleParserFunction,
  GraphQLOperationType,
  GraphQLType,
  Maybe,
  PrintTypeOptions,
  TypeDirectiveExample,
} from "@graphql-markdown/types";

import {
  getFields,
  getNamedType,
  getNullableType,
  getTypeDirectiveArgValue,
  GraphQLSchema,
  hasDirective,
  instanceOf,
  IntrospectionError,
  isListType,
  isNode,
  isNonNullType,
  isOperation,
  isType,
  parse,
  print,
} from "@graphql-markdown/graphql";

import { hasStringProperty, toString } from "@graphql-markdown/utils";

import { hasPrintableDirective } from "./link.ts";

/**
 * Retrieves directive example options from the provided print type options.
 *
 * @param options - Configuration options
 * @returns The directive example configuration if valid, otherwise `undefined`
 */
// Used only by unit tests for direct whitebox coverage; not part of the production public API.
export const getDirectiveExampleOption = ({
  exampleSection,
  schema,
}: PrintTypeOptions): Maybe<TypeDirectiveExample> => {
  let directiveName: string = "example",
    argName: string = "value",
    parserFunc: Maybe<DirectiveExampleParserFunction> = undefined;
  if (exampleSection && typeof exampleSection === "object") {
    if ("directive" in exampleSection && exampleSection.directive) {
      directiveName = exampleSection.directive;
    }
    if ("field" in exampleSection && exampleSection.field) {
      argName = exampleSection.field;
    }
    if ("parser" in exampleSection && exampleSection.parser) {
      parserFunc = exampleSection.parser;
    }
  }
  const directive =
    schema && instanceOf(schema, GraphQLSchema as never)
      ? schema.getDirective(directiveName)
      : undefined;

  if (!directive) {
    return undefined;
  }

  return {
    directive,
    field: argName,
    parser: parserFunc,
  };
};

/**
 * Parses fields of a GraphQL type to generate example values.
 *
 * @internal
 * @param type - The GraphQL type to parse
 * @param options - Print type options for configuration
 * @param mappedTypes - Array of already processed type names to prevent recursion
 * @returns Record of field names and their example values, or `undefined`
 */
const parseTypeFields = (
  type: Maybe<GraphQLType>,
  options: PrintTypeOptions,
  mappedTypes: string[] = [],
): Maybe<unknown> => {
  const directiveExample = getDirectiveExampleOption(options);
  if (!directiveExample) {
    return undefined;
  }

  const fields = getFields(type) as {
    astNode: unknown;
    name: string;
    type: unknown;
  }[];

  if (fields.length === 0) {
    return undefined;
  }

  let example: Record<string, unknown> = {};
  fields
    .filter((field) => {
      return hasPrintableDirective(field, options);
    })
    .forEach((field) => {
      const fieldType = hasDirective(field, [directiveExample.directive])
        ? field
        : field.type;
      const graphQLFieldType = fieldType as GraphQLType;
      // GraphQL overload resolution can include a void branch in this monorepo; runtime value is used only for list checks.
      // eslint-disable-next-line @typescript-eslint/no-confusing-void-expression
      const nullableFieldType = getNullableType(graphQLFieldType as never);
      // eslint-disable-next-line @typescript-eslint/no-use-before-define
      const value = parseExampleDirective(
        graphQLFieldType,
        options,
        mappedTypes,
      );

      let structuredValue: unknown = value;
      if (isListType(nullableFieldType)) {
        if (!value && isNonNullType(graphQLFieldType)) {
          structuredValue = [];
        } else {
          structuredValue = value ? [value] : undefined;
        }
      }

      example = {
        ...example,
        [field.name]: structuredValue,
      };
    });

  return example;
};

/**
 * Parses example value from a string into appropriate type.
 *
 * @internal
 * @param value - The raw example value
 * @param type - The GraphQL type or operation
 * @returns Parsed value, or `undefined` if parsing fails
 */
const parseExampleValue = (
  value: unknown,
  type: GraphQLOperationType | GraphQLType,
): unknown => {
  if (!value || typeof value !== "string") {
    return undefined;
  }

  try {
    return JSON.parse(value);
  } catch {
    if (isOperation(type)) {
      try {
        return parse(value, { noLocation: true });
      } catch {
        /* empty */
      }
    }
  }

  return value;
};

/**
 * Resolves the display name used to track already processed types.
 *
 * @internal
 * @param namedType - The named GraphQL type or operation
 * @returns The type name, or its string representation when it has none
 */
const getExampleTypeName = (namedType: unknown): string => {
  return hasStringProperty(namedType, "name")
    ? toString(namedType.name)
    : toString(namedType);
};

/**
 * Handles an error raised while reading the example directive: when the
 * directive is missing (introspection error) the example is built from the
 * type fields, any other error is rethrown.
 *
 * @internal
 * @param err - The caught error
 * @param namedType - The named GraphQL type or operation
 * @param options - Print type options for configuration
 * @param mappedTypes - Array of already processed type names to prevent recursion
 * @returns Example built from the type fields, or `undefined`
 */
const recoverFromMissingDirective = (
  err: unknown,
  namedType: unknown,
  options: PrintTypeOptions,
  mappedTypes: string[],
): Maybe<unknown> => {
  if (!(err instanceof IntrospectionError)) {
    throw err;
  }
  if (!isType(namedType)) {
    return undefined;
  }
  return parseTypeFields(namedType as never, options, mappedTypes);
};

/**
 * Parses example directive from a GraphQL type or operation.
 *
 * @internal
 * @param type - The GraphQL type or operation to parse
 * @param options - Print type options for configuration
 * @param mappedTypes - Array of already processed type names to prevent recursion
 * @returns Parsed example value, or `undefined`
 */
const parseExampleDirective = (
  type: Maybe<GraphQLOperationType | GraphQLType>,
  options: PrintTypeOptions,
  mappedTypes: string[] = [],
): Maybe<unknown> => {
  const directiveExample = getDirectiveExampleOption(options);
  if (!directiveExample || !hasPrintableDirective(type, options)) {
    return undefined;
  }

  const parser =
    typeof directiveExample.parser === "function"
      ? directiveExample.parser
      : parseExampleValue;

  // get parent type
  const namedType = isType(type) ? getNamedType(type) : type;
  if (!namedType) {
    return undefined;
  }

  const typename = getExampleTypeName(namedType);

  // recursion check
  if (mappedTypes.includes(typename)) {
    return undefined;
  }
  mappedTypes.push(typename);

  try {
    const arg = getTypeDirectiveArgValue(
      directiveExample.directive,
      namedType,
      directiveExample.field,
    ) as unknown;

    return parser(arg, namedType as never);
  } catch (err: unknown) {
    return recoverFromMissingDirective(err, namedType, options, mappedTypes);
  }
};

/**
 * Prints an example value for a given GraphQL type or operation.
 *
 * @param type - The GraphQL type or operation to generate an example for
 * @param options - Configuration options for printing the example
 * @returns Stringified example if available, otherwise `undefined`
 *
 * @example
 * ```ts
 * const example = printExample(type, { schema, exampleSection });
 * if (example) {
 *   console.log(example);
 * }
 * ```
 */
export const printExample = (
  type: unknown,
  options: PrintTypeOptions,
): Maybe<string> => {
  if (!isType(type) && !isOperation(type)) {
    return undefined;
  }

  const example = parseExampleDirective(type as never, options);

  if (!example) {
    return undefined;
  }

  if (isOperation(type) && isNode(example)) {
    return print(example);
  }

  return JSON.stringify(example, undefined, 2);
};
