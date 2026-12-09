import { getObjPath, interpolate } from "../../../src/utils/interpolate";

describe("interpolate", () => {
  describe("getObjPath()", () => {
    test("returns the nested property value based on string path", () => {
      expect.hasAssertions();

      expect(getObjPath("foo.bar", { foo: { bar: 42 } })).toBe(42);
    });

    test("returns fallback if path is invalid", () => {
      expect.hasAssertions();

      expect(getObjPath("foo.bak", { foo: { bar: 42 } }, "fallback")).toBe(
        "fallback",
      );
    });

    test.each([
      ["undefined", undefined, "fallback"],
      ["an empty object", {}, "empty"],
      ["null", null, "null-fallback"],
    ])("returns fallback if obj is %s", (_label, obj, fallback) => {
      expect.hasAssertions();

      expect(getObjPath("any.path", obj, fallback)).toBe(fallback);
    });

    test("returns fallback if path is not a string", () => {
      expect.hasAssertions();

      expect(getObjPath(undefined, { foo: { bar: 42 } }, "fallback")).toBe(
        "fallback",
      );
    });

    test("returns string of fallback value", () => {
      expect.hasAssertions();

      expect(getObjPath("missing", { foo: "bar" }, 123)).toBe("123");
    });

    test("returns empty string as default fallback", () => {
      expect.hasAssertions();

      expect(getObjPath("missing.path", { foo: "bar" })).toBe("");
    });

    test("returns fallback for inherited properties", () => {
      expect.hasAssertions();

      expect(getObjPath("constructor", { a: 1 }, "x")).toBe("x");
      expect(getObjPath("toString", { a: 1 }, "x")).toBe("x");
      expect(getObjPath("__proto__", { a: 1 }, "x")).toBe("x");
    });

    test("resolves nested own properties", () => {
      expect.hasAssertions();

      expect(getObjPath("a.b", { a: { b: "own" } }, "x")).toBe("own");
      expect(getObjPath("a.constructor", { a: {} }, "x")).toBe("x");
    });

    test("resolves array index paths", () => {
      expect.hasAssertions();

      expect(getObjPath("list.0", { list: ["first"] }, "x")).toBe("first");
    });

    test("resolves own properties of string values and falls back for inherited ones", () => {
      expect.hasAssertions();

      expect(getObjPath("name.length", { name: "abc" }, "x")).toBe(3);
      expect(getObjPath("name.toString", { name: "abc" }, "x")).toBe("x");
    });
  });

  describe("interpolate()", () => {
    test("returns an interpolated string with replaced values", () => {
      expect.hasAssertions();

      const values = { foo: 42, bar: { value: "test" } };
      const template = "${foo} is not ${bar.value}, right?";

      expect(interpolate(template, values)).toBe("42 is not test, right?");
    });

    test("returns an interpolated string with fallback values when not found", () => {
      expect.hasAssertions();

      const values = { foo: 42, bar: { value: "test" } };
      const template = "${foo} is not ${bar.notfound}";

      expect(interpolate(template, values, "fallback")).toBe(
        "42 is not fallback",
      );
    });

    test("handles multiple interpolations", () => {
      expect.hasAssertions();

      const values = { a: 1, b: 2, c: 3 };
      const template = "${a} + ${b} + ${c}";

      expect(interpolate(template, values)).toBe("1 + 2 + 3");
    });

    test("handles nested path interpolation", () => {
      expect.hasAssertions();

      const values = {
        user: { profile: { name: "Alice", age: 30 } },
      };
      const template = "${user.profile.name} is ${user.profile.age}";

      expect(interpolate(template, values)).toBe("Alice is 30");
    });

    test("uses empty string as default fallback", () => {
      expect.hasAssertions();

      const values = { exists: "yes" };
      const template = "Value: ${missing}";

      expect(interpolate(template, values)).toBe("Value: ");
    });

    test("handles null variables", () => {
      expect.hasAssertions();

      const template = "Value: ${key}";

      expect(interpolate(template, null, "fallback")).toBe("Value: fallback");
    });

    test("handles template with no interpolations", () => {
      expect.hasAssertions();

      const values = { unused: "value" };
      const template = "Static text";

      expect(interpolate(template, values)).toBe("Static text");
    });

    test("handles whitespace within interpolation brackets", () => {
      expect.hasAssertions();

      const values = { key: "value" };
      const template = "${ key }";

      expect(interpolate(template, values)).toBe("value");
    });

    test("returns fallback for inherited property in template", () => {
      expect.hasAssertions();

      expect(interpolate("${constructor}", { a: 1 }, "x")).toBe("x");
    });

    test("handles special characters in values", () => {
      expect.hasAssertions();

      const values = { text: "Hello $$ {foo}" };
      const template = "Result: ${text}";

      expect(interpolate(template, values)).toBe("Result: Hello $$ {foo}");
    });

    describe("object values", () => {
      test("prints a null-prototype object as JSON", () => {
        expect.hasAssertions();

        const o = Object.assign(Object.create(null), { a: 1 });

        expect(interpolate("v=${o}", { o }, "x")).toBe('v={"a":1}');
      });

      test("prints a nested object as JSON", () => {
        expect.hasAssertions();

        expect(interpolate("${o}", { o: { a: { b: [1, 2] } } })).toBe(
          '{"a":{"b":[1,2]}}',
        );
      });

      test("prints an array as JSON", () => {
        expect.hasAssertions();

        expect(interpolate("${o}", { o: [1, "a"] })).toBe('[1,"a"]');
      });

      test("returns fallback for a circular reference", () => {
        expect.hasAssertions();

        const o: Record<string, unknown> = {};
        o.self = o;

        expect(interpolate("${o}", { o }, "x")).toBe("x");
      });

      test.each(["constructor", "__proto__", "toString"])(
        "keeps fallback for ${%s}",
        (key) => {
          expect.hasAssertions();

          expect(interpolate(`\${${key}}`, { a: 1 }, "x")).toBe("x");
        },
      );
    });
  });
});
