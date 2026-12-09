import { getEvents, registerMDXEventHandlers } from "@graphql-markdown/core";

import * as mdbook from "../../src/mdbook";
import * as mdx from "../../src/mdx";
import * as mkdocs from "../../src/mkdocs";
import * as yard from "../../src/yard";

/** Event the deprecated `afterRenderTypeEntitiesHook` aliases listen to. */
const RENDER_TYPE_ENTITIES_EVENT = "render:afterRenderTypeEntities";

const presets = { mdbook, mdx, mkdocs, yard };

// Uses the real presets and core, so the alias key both packages share is checked end to end.
describe.each(Object.entries(presets))(
  "%s deprecated afterRenderTypeEntitiesHook with core",
  (_name, preset) => {
    it("is skipped when the preset is used as the formatter", () => {
      registerMDXEventHandlers(preset);

      expect(getEvents().listenerCount(RENDER_TYPE_ENTITIES_EVENT)).toBe(0);
    });

    it("is registered when a formatter only re-exports it", () => {
      registerMDXEventHandlers({
        afterRenderTypeEntitiesHook: preset.afterRenderTypeEntitiesHook,
      });

      expect(getEvents().listenerCount(RENDER_TYPE_ENTITIES_EVENT)).toBe(1);
    });
  },
);
