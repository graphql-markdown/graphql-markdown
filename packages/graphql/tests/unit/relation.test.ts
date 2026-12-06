import { buildSchema } from "graphql/utilities";

import { getSchemaMap } from "../../src/introspection";

import {
  getRelationOfField,
  getRelationOfImplementation,
  getRelationOfInterface,
  getRelationOfReturn,
  getRelationOfUnion,
} from "../../src/relation";

// Projects a GraphQLField down to the properties this suite cares about,
// so assertions stay stable across graphql-js versions that change the
// field/argument objects' internal shape (see relation.ts:211 history).
const projectField = (field: any) => {
  return {
    name: field.name,
    type: String(field.type),
    args: field.args.map((arg: any) => {
      return arg.name;
    }),
  };
};

describe("relation", () => {
  describe("getRelationOfInterface()", () => {
    test("returns types and interfaces extending an interface", () => {
      expect.hasAssertions();

      const schema = buildSchema(`
        interface Being {
          name(surname: Boolean): String
        }
        
        interface Mammal {
          mother: Mammal
          father: Mammal
        }

        interface Pet implements Being {
          name(surname: Boolean): String
        }
        
        interface Canine implements Mammal & Being {
          name(surname: Boolean): String
          mother: Canine
          father: Canine
        }
        
        type Dog implements Being & Pet & Mammal & Canine {
          name(surname: Boolean): String
          nickname: String
          mother: Dog
          father: Dog
        }
      `);

      const schemaMap = getSchemaMap(schema);

      const interfaceType = schema.getType("Mammal");

      const relations = getRelationOfInterface(interfaceType, schemaMap);

      expect(relations).toMatchInlineSnapshot(`
        {
          "interfaces": [
            "Canine",
          ],
          "objects": [
            "Dog",
          ],
        }
      `);
    });
  });

  describe("getRelationOfUnion", () => {
    test("returns unions using a type", () => {
      expect.hasAssertions();

      const schema = buildSchema(`
        type StudyItem {
          id: ID!
          subject: String!
          duration: Int!
        }
        
        type Meeting {
          id: ID!
          topic: String!
        }
        
        type Shopping {
          id: ID!
        }
        
        union Task = StudyItem | Meeting | Shopping
        
        type Schedule {
          task: Task
        }
      `);

      const schemaMap = getSchemaMap(schema);

      const compositeType = schema.getType("Meeting");

      const relations = getRelationOfUnion(compositeType, schemaMap);

      expect(relations).toMatchInlineSnapshot(`
        {
          "unions": [
            "Task",
          ],
        }
      `);
    });
  });

  describe("getRelationOfImplementation", () => {
    test("returns implementations compatible with type", () => {
      expect.hasAssertions();

      const schema = buildSchema(`
        interface Being {
          name(surname: Boolean): String
        }

        interface Mammal {
          mother: Mammal
          father: Mammal
        }

        interface Canine implements Mammal & Being {
          name(surname: Boolean): String
          mother: Canine
          father: Canine
        }
        
        type Dog implements Being & Mammal & Canine {
          name(surname: Boolean): String
          nickname: String
          mother: Dog
          father: Dog
        }

        type Cat implements Being & Mammal {
          name(surname: Boolean): String
          nickname: String
          mother: Dog
          father: Dog
        }

        union Pet = Dog | Cat | Being
      `);

      const schemaMap = getSchemaMap(schema);

      const compositeType = schema.getType("Being");

      const relations = getRelationOfImplementation(compositeType, schemaMap);

      expect(relations).toMatchInlineSnapshot(`
        {
          "interfaces": [
            "Canine",
          ],
          "objects": [
            "Dog",
            "Cat",
          ],
          "unions": [
            "Pet",
          ],
        }
      `);
    });
  });

  describe("getRelationOfReturn", () => {
    test("returns queries, subscriptions and mutations using a type", () => {
      expect.hasAssertions();

      const schema = buildSchema(`
        type StudyItem {
          id: ID!
          subject: String!
          duration: Int!
        }
        
        type Query {
          getStudyItems(subject: String): [StudyItem!]
          getStudyItem(id: ID!): StudyItem
        }

        type Mutation {
          addStudyItem(subject: String!, duration: Int!): StudyItem
        }
    
        type Subscription {
          listStudyItems: [StudyItem!]
        }
      `);

      const schemaMap = getSchemaMap(schema);

      const compositeType = schema.getType("StudyItem");

      const relations = getRelationOfReturn(compositeType, schemaMap);

      expect({
        queries: relations.queries.map(projectField),
        mutations: relations.mutations.map(projectField),
        subscriptions: relations.subscriptions.map(projectField),
      }).toMatchInlineSnapshot(`
        {
          "mutations": [
            {
              "args": [
                "subject",
                "duration",
              ],
              "name": "addStudyItem",
              "type": "StudyItem",
            },
          ],
          "queries": [
            {
              "args": [
                "subject",
              ],
              "name": "getStudyItems",
              "type": "[StudyItem!]",
            },
            {
              "args": [
                "id",
              ],
              "name": "getStudyItem",
              "type": "StudyItem",
            },
          ],
          "subscriptions": [
            {
              "args": [],
              "name": "listStudyItems",
              "type": "[StudyItem!]",
            },
          ],
        }
      `);
    });

    test("preserves nested query namespace name for operation relations", () => {
      expect.hasAssertions();

      const schema = buildSchema(`
        type StudyItem {
          id: ID!
        }

        type Query {
          analytics: AnalyticsQuery!
        }

        type AnalyticsQuery {
          getStudyItem: StudyItem
        }
      `);

      const schemaMap = getSchemaMap(schema);
      const compositeType = schema.getType("StudyItem");

      const relations = getRelationOfReturn(compositeType, schemaMap);

      expect(
        relations.queries.map((q) => {
          return q.name;
        }),
      ).toEqual(["analytics.getStudyItem"]);
    });

    test("ignores operation entries with unresolved return types", () => {
      expect.hasAssertions();

      const schema = buildSchema(`
        type StudyItem {
          id: ID!
        }
      `);

      const compositeType = schema.getType("StudyItem");

      const relations = getRelationOfReturn(compositeType, {
        queries: {
          brokenStudyItem: {
            type: undefined,
          },
        },
      } as never);

      expect(relations).toEqual({
        queries: [],
        mutations: [],
        subscriptions: [],
      });
    });
  });

  describe("getRelationOfField", () => {
    test("returns queries, subscriptions and mutations using a type", () => {
      expect.hasAssertions();

      const schema = buildSchema(`
        interface Record {
          id: String!
        }

        type StudyItem implements Record {
          id: String!
          subject: String!
          duration: Int!
        }
        
        type Query {
          getStudyItems(subject: String): [StudyItem!]
          getStudyItem(id: String!): StudyItem
        }

        type Mutation {
          addStudyItem(subject: String!, duration: Int!): StudyItem
        }
    
        type Subscription {
          listStudyItems: [StudyItem!]
        }
      `);

      const schemaMap = getSchemaMap(schema);

      const compositeType = schema.getType("String");

      const relations = getRelationOfField(compositeType, schemaMap);

      expect({
        ...relations,
        queries: relations.queries.map(projectField),
        mutations: relations.mutations.map(projectField),
        subscriptions: relations.subscriptions.map(projectField),
      }).toMatchInlineSnapshot(`
        {
          "directives": [
            "@deprecated",
            "@specifiedBy",
          ],
          "inputs": [],
          "interfaces": [
            "Record",
          ],
          "mutations": [
            {
              "args": [
                "subject",
                "duration",
              ],
              "name": "addStudyItem",
              "type": "StudyItem",
            },
          ],
          "objects": [
            "StudyItem",
          ],
          "queries": [
            {
              "args": [
                "subject",
              ],
              "name": "getStudyItems",
              "type": "[StudyItem!]",
            },
            {
              "args": [
                "id",
              ],
              "name": "getStudyItem",
              "type": "StudyItem",
            },
          ],
          "subscriptions": [],
        }
      `);
    });

    test("preserves nested query namespace name for field relations", () => {
      expect.hasAssertions();

      const schema = buildSchema(`
        type StudyItem {
          id: ID!
        }

        type Query {
          analytics: AnalyticsQuery!
        }

        type AnalyticsQuery {
          getStudyItem(id: ID!): StudyItem
        }
      `);

      const schemaMap = getSchemaMap(schema);
      const compositeType = schema.getType("ID");

      const relations = getRelationOfField(compositeType, schemaMap);

      expect(
        relations.queries
          .filter((q) => {
            return typeof q === "object" && "name" in q;
          })
          .map((q) => {
            return (q as { name: string }).name;
          }),
      ).toContain("analytics.getStudyItem");
    });

    test("ignores field entries with unresolved argument types", () => {
      expect.hasAssertions();

      const schema = buildSchema(`
        type Query {
          noop: String
        }
      `);

      const compositeType = schema.getType("String");

      const relations = getRelationOfField(compositeType, {
        queries: {
          brokenQuery: {
            args: [
              {
                name: "id",
                type: undefined,
              },
            ],
          },
        },
      } as never);

      expect(relations).toEqual({
        queries: [],
        mutations: [],
        subscriptions: [],
        objects: [],
        interfaces: [],
        inputs: [],
        directives: [],
      });
    });
  });

  describe("relation index", () => {
    const sdl = `
      directive @tag(of: Item) on FIELD_DEFINITION
      interface Node { id: ID }
      type Item implements Node { id: ID, owner: Owner }
      type Owner implements Node { id: ID }
      union Thing = Item | Owner
      input ItemInput { item: Item }
      type Query { item(id: ID, filter: ItemInput): Item, owner: Owner }
      type Mutation { addItem(input: ItemInput): Item }
    `;

    const names = (r: Record<string, any[]>) => {
      return Object.fromEntries(
        Object.entries(r).map(([k, v]) => {
          return [
            k,
            v.map((i: any) => {
              return i.name;
            }),
          ];
        }),
      );
    };

    test("returns equal but not identical arrays on repeated calls", () => {
      expect.hasAssertions();

      const schema = buildSchema(sdl);
      const schemaMap = getSchemaMap(schema);
      const type = schema.getType("Item");

      const first = getRelationOfReturn(type, schemaMap);
      const second = getRelationOfReturn(type, schemaMap);

      expect(second).toStrictEqual(first);
      expect(second.queries).not.toBe(first.queries);

      first.queries!.length = 0;

      expect(second.queries).toHaveLength(1);
      expect(getRelationOfReturn(type, schemaMap).queries).toHaveLength(1);
    });

    test("matches expected relations over a mixed schema", () => {
      expect.hasAssertions();

      const schema = buildSchema(sdl);
      const schemaMap = getSchemaMap(schema);
      const item = schema.getType("Item");

      expect(names(getRelationOfReturn(item, schemaMap))).toStrictEqual({
        queries: ["item"],
        mutations: ["addItem"],
        subscriptions: [],
      });
      expect(
        names(getRelationOfReturn(schema.getType("Owner"), schemaMap)),
      ).toStrictEqual({
        queries: ["owner"],
        mutations: [],
        subscriptions: [],
      });

      const fieldOfItem = names(getRelationOfField(item, schemaMap));

      expect(fieldOfItem.inputs).toStrictEqual(["ItemInput"]);
      expect(fieldOfItem.directives).toStrictEqual(["tag"]);
      expect(fieldOfItem.queries).toStrictEqual([]);
      expect(fieldOfItem.mutations).toStrictEqual([]);

      const fieldOfInput = names(
        getRelationOfField(schema.getType("ItemInput"), schemaMap),
      );

      expect(fieldOfInput.queries).toStrictEqual(["item"]);
      expect(fieldOfInput.mutations).toStrictEqual(["addItem"]);
      expect(fieldOfInput.objects).toStrictEqual([]);

      expect(names(getRelationOfUnion(item, schemaMap))).toStrictEqual({
        unions: ["Thing"],
      });
      expect(
        names(getRelationOfInterface(schema.getType("Node"), schemaMap)),
      ).toStrictEqual({ objects: ["Item", "Owner"], interfaces: [] });
      expect(names(getRelationOfImplementation(item, schemaMap))).toStrictEqual(
        { objects: [], interfaces: [], unions: ["Thing"] },
      );
    });

    test("covers index helper branches through the public functions", () => {
      expect.hasAssertions();

      const schema = buildSchema(`
        directive @tag(item: Item) on FIELD_DEFINITION
        type Item { id: ID }
        type Query {
          item: Item
          pair(a: Item, b: Item): Item
          lookup(item: Item): String
        }
        type Pair { first: Item second: Item }
      `);
      const schemaMap = getSchemaMap(schema);
      const item = schema.getType("Item");

      // two fields of the same type: the item is pushed once
      const pair = getRelationOfField(item, schemaMap).objects.filter(
        (o: any) => {
          return o.name === "Pair";
        },
      );

      expect(pair).toHaveLength(1);

      // directive relation keyed by the directive name
      expect(
        getRelationOfField(item, schemaMap).directives.map((d: any) => {
          return d.name;
        }),
      ).toStrictEqual(["tag"]);

      // operation with args only (String return, Item arg)
      expect(
        getRelationOfField(item, schemaMap).queries.map((q: any) => {
          return q.name;
        }),
      ).toContain("lookup");

      // cached second call on the same schemaMap
      expect(getRelationOfField(item, schemaMap)).toStrictEqual(
        getRelationOfField(item, schemaMap),
      );
    });

    test("skips missing entity keys and untyped fields", () => {
      expect.hasAssertions();

      const schema = buildSchema(
        `type Item { id: ID } type Query { item(i: Item): Item }`,
      );
      const schemaMap: any = { ...getSchemaMap(schema) };
      delete schemaMap.interfaces;
      schemaMap.objects = { ...schemaMap.objects, Broken: { name: "Broken" } };

      const result = getRelationOfField(schema.getType("Item"), schemaMap);

      expect(result.interfaces).toStrictEqual([]);
      expect(result.queries).toHaveLength(1);
    });
  });
});
