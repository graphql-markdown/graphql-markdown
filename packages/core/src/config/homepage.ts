/**
 * The `homepage` option.
 *
 * @packageDocumentation
 */

import type { Maybe } from "@graphql-markdown/types";
import { ASSET_HOMEPAGE_LOCATION } from "./defaults.ts";

// Used only by unit tests for direct whitebox coverage; not part of the production public API.
export const parseHomepageOption = (
  cliHomepage: Maybe<string | false>,
  configHomepage: Maybe<string | false>,
): Maybe<string | typeof ASSET_HOMEPAGE_LOCATION> => {
  if (typeof cliHomepage === "string") {
    return cliHomepage;
  }

  if (configHomepage === false) {
    return undefined;
  }

  if (typeof configHomepage === "string") {
    return configHomepage;
  }

  return ASSET_HOMEPAGE_LOCATION;
};
