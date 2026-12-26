// @ts-check
/**
 * @type {import('@stryker-mutator/api/core').PartialStrykerOptions}
 */

import config from "@graphql-markdown/tooling-config/stryker";

export default {
  ...config,
  // The shared config has no `break` threshold on a shard: keep it that way.
  thresholds: { high: 80, low: 65, break: config.thresholds?.break && 60 },
};
