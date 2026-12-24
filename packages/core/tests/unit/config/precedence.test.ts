import { resolveOption } from "../../../src/config/precedence";

describe("resolveOption", () => {
  test.each([
    { cli: "cli", config: "config", fallback: "default", expected: "cli" },
    {
      cli: undefined,
      config: "config",
      fallback: "default",
      expected: "config",
    },
    { cli: null, config: "config", fallback: "default", expected: "config" },
    { cli: null, config: undefined, fallback: "default", expected: "default" },
    { cli: "", config: "config", fallback: "default", expected: "" },
    { cli: false, config: true, fallback: true, expected: false },
    { cli: undefined, config: false, fallback: true, expected: false },
    { cli: null, config: null, fallback: undefined, expected: undefined },
  ])(
    "returns $expected for cli=$cli, config=$config, default=$fallback",
    ({ cli, config, fallback, expected }) => {
      expect.assertions(1);

      expect(resolveOption<unknown>(cli, config, fallback)).toBe(expected);
    },
  );

  test.each([{ value: ["a.graphql"] }, { value: { "a.graphql": {} } }])(
    "returns a copy of $value",
    ({ value }) => {
      expect.assertions(2);

      const result = resolveOption<unknown>(value, undefined);

      expect(result).not.toBe(value);
      expect(result).toStrictEqual(value);
    },
  );
});
