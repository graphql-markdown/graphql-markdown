import * as defaults from "@graphql-markdown/formatters/defaults";

import { createDefaultFormatter } from "../../src/formatter";

describe("createDefaultFormatter", () => {
  test("wires every formatter function to the formatters defaults", () => {
    const formatter = createDefaultFormatter();

    expect(formatter.formatMDXAdmonition).toBe(defaults.formatMDXAdmonition);
    expect(formatter.formatMDXBadge).toBe(defaults.formatMDXBadge);
    expect(formatter.formatMDXBullet).toBe(defaults.formatMDXBullet);
    expect(formatter.formatMDXDetails).toBe(defaults.formatMDXDetails);
    expect(formatter.formatMDXFrontmatter).toBe(defaults.formatMDXFrontmatter);
    expect(formatter.formatMDXLink).toBe(defaults.formatMDXLink);
    expect(formatter.formatMDXNameEntity).toBe(defaults.formatMDXNameEntity);
    expect(formatter.formatMDXPermalink).toBe(defaults.formatMDXPermalink);
    expect(formatter.formatMDXSpecifiedByLink).toBe(
      defaults.formatMDXSpecifiedByLink,
    );
  });
});
