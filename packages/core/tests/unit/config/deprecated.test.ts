import {
  parseDeprecatedDocOptions,
  parseDeprecatedPrintTypeOptions,
} from "../../../src/config/index";

describe("deprecated exports of the config entry", () => {
  test.each([parseDeprecatedDocOptions, parseDeprecatedPrintTypeOptions])(
    "%o returns an empty object",
    (parse) => {
      expect.assertions(2);

      expect(parse()).toStrictEqual({});
      expect(parse({}, {})).toStrictEqual({});
    },
  );
});
