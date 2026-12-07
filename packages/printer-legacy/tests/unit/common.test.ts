import { GraphQLDirective, GraphQLScalarType } from "graphql/type";

import {
  printDeprecation,
  printDescription,
  printWarning,
} from "../../src/common";

import { DEFAULT_OPTIONS } from "../../src/const/options";

import * as GraphQL from "@graphql-markdown/graphql";
vi.mock("@graphql-markdown/graphql", async (importOriginal) => {
  return {
    ...(await importOriginal<Record<string, unknown>>()),
    isDeprecated: vi.fn(),
    hasDirective: vi.fn(),
  };
});
const mockGraphQL = vi.mocked(GraphQL);

describe("common", () => {
  beforeEach(() => {
    mockGraphQL.isDeprecated.mockReturnValue(false);
  });

  afterAll(() => {
    vi.resetAllMocks();
    vi.restoreAllMocks();
  });

  describe("printDescription()", () => {
    test("returns the type description text", () => {
      expect.hasAssertions();

      const type = new GraphQLDirective({
        name: "TestDirective",
        locations: [],
        description: "Lorem ipsum",
      });
      const description = printDescription(type, DEFAULT_OPTIONS);

      expect(description).toMatchInlineSnapshot(`
        "

        Lorem ipsum"
      `);
    });

    test("returns the default text if no description", () => {
      expect.hasAssertions();

      const type = new GraphQLDirective({
        name: "TestDirective",
        locations: [],
      });
      const description = printDescription(type, DEFAULT_OPTIONS);

      expect(description).toMatchInlineSnapshot(`
        "

        No description"
      `);
    });

    test("returns the defined text if no description", () => {
      expect.hasAssertions();

      const type = new GraphQLDirective({
        name: "TestDirective",
        locations: [],
      });
      const description = printDescription(type, DEFAULT_OPTIONS, "");

      expect(description).toMatchInlineSnapshot(`
        "

        "
      `);
    });

    test("returns the default text if description is undefined", () => {
      expect.hasAssertions();

      const type = new GraphQLDirective({
        name: "TestDirective",
        locations: [],
        description: undefined,
      });
      const description = printDescription(type, DEFAULT_OPTIONS);

      expect(description).toMatchInlineSnapshot(`
        "

        No description"
      `);
    });

    test("returns the custom noText if description is undefined", () => {
      expect.hasAssertions();

      const type = new GraphQLDirective({
        name: "TestDirective",
        locations: [],
        description: undefined,
      });
      const description = printDescription(
        type,
        DEFAULT_OPTIONS,
        "Not documented",
      );

      expect(description).toMatchInlineSnapshot(`
        "

        Not documented"
      `);
    });

    test("return DEPRECATED tag if deprecated", () => {
      expect.hasAssertions();

      mockGraphQL.isDeprecated.mockReturnValue(true);

      const type = {
        description: "Lorem ipsum",
        isDeprecated: true,
        deprecationReason: "{ Foobar }",
      };
      const description = printDescription(type, DEFAULT_OPTIONS);

      expect(description).toMatchInlineSnapshot(`
        "

        <fieldset class="gqlmd-mdx-admonition-fieldset">
        <legend class="gqlmd-mdx-admonition-legend"><span class="gqlmd-mdx-admonition-legend-type gqlmd-mdx-admonition-legend-type-warning">⚠️ DEPRECATED</span></legend>

        &#x007B; Foobar &#x007D;

        </fieldset>

        Lorem ipsum"
      `);
    });
  });

  describe("printDeprecation()", () => {
    test("prints deprecated badge if type is deprecated", () => {
      expect.hasAssertions();

      mockGraphQL.isDeprecated.mockReturnValue(true);

      const type = {
        name: "EntityTypeName",
        isDeprecated: true,
      };
      const deprecation = printDeprecation(type, DEFAULT_OPTIONS);

      expect(deprecation).toMatchInlineSnapshot(`
        "

        <fieldset class="gqlmd-mdx-admonition-fieldset">
        <legend class="gqlmd-mdx-admonition-legend"><span class="gqlmd-mdx-admonition-legend-type gqlmd-mdx-admonition-legend-type-warning">⚠️ DEPRECATED</span></legend>



        </fieldset>"
      `);
    });

    test("prints deprecation reason if type is deprecated with reason", () => {
      expect.hasAssertions();

      mockGraphQL.isDeprecated.mockReturnValue(true);

      const type = {
        name: "EntityTypeName",
        isDeprecated: true,
        deprecationReason: "{ foobar }",
      };
      const deprecation = printDeprecation(type, DEFAULT_OPTIONS);

      expect(deprecation).toMatchInlineSnapshot(`
        "

        <fieldset class="gqlmd-mdx-admonition-fieldset">
        <legend class="gqlmd-mdx-admonition-legend"><span class="gqlmd-mdx-admonition-legend-type gqlmd-mdx-admonition-legend-type-warning">⚠️ DEPRECATED</span></legend>

        &#x007B; foobar &#x007D;

        </fieldset>"
      `);
    });

    test("does not print deprecated badge if type is not deprecated", () => {
      expect.hasAssertions();

      const type = new GraphQLScalarType({
        name: "LoremScalar",
        description: "Lorem Ipsum",
        specifiedByURL: "https://lorem.ipsum",
      });

      const deprecation = printDeprecation(type, DEFAULT_OPTIONS);

      expect(deprecation).toBe("");
    });
  });

  describe("printWarning()", () => {
    test("prints admonition warning", () => {
      expect.assertions(1);

      expect(
        printWarning({ text: "test", title: "DEPRECATED" }, DEFAULT_OPTIONS),
      ).toMatchInlineSnapshot(`
        "

        <fieldset class="gqlmd-mdx-admonition-fieldset">
        <legend class="gqlmd-mdx-admonition-legend"><span class="gqlmd-mdx-admonition-legend-type gqlmd-mdx-admonition-legend-type-warning">⚠️ DEPRECATED</span></legend>

        test

        </fieldset>"
      `);
    });
  });
});
