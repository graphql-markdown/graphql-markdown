import { API_GROUPS, getApiGroupFolder } from "@graphql-markdown/graphql";

import * as Link from "../../src/link";

describe("published api folder exports", () => {
  test("are aliases of the graphql package exports", () => {
    expect.assertions(2);

    expect(Link.API_GROUPS).toBe(API_GROUPS);
    expect(Link.getLinkApiGroupFolder).toBe(getApiGroupFolder);
  });
});
