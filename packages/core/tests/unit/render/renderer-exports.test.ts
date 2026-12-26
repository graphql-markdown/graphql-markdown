import { API_GROUPS, getApiGroupFolder } from "@graphql-markdown/graphql";

import * as Renderer from "../../../src/render/renderer";

describe("published api folder exports", () => {
  test("are those of the graphql package", () => {
    expect.assertions(2);

    expect(Renderer.API_GROUPS).toBe(API_GROUPS);
    expect(Renderer.getApiGroupFolder).toBe(getApiGroupFolder);
  });
});
