import { Converter } from "typedoc";
import { describe, expect, test } from "vitest";

import { load } from "../../packages/tooling-config/typedoc/no-external-sources-plugin.mjs";

interface Reflection {
  sources?: { fileName: string }[];
}

/** Register the plugin on a fake app and resolve the given reflections. */
const resolveReflections = (reflections: Record<string, Reflection>): void => {
  load({
    converter: {
      on: (name: string, handler: (context: unknown) => void) => {
        if (name === Converter.EVENT_RESOLVE_END) {
          handler({ project: { reflections } });
        }
      },
    },
  } as never);
};

describe("no-external-sources load()", () => {
  test("drops only the sources inside installed dependencies", () => {
    const reflections: Record<string, Reflection> = {
      mixed: {
        sources: [
          { fileName: "node_modules/@types/node/events.d.ts" },
          { fileName: "src/index.ts" },
        ],
      },
      external: { sources: [{ fileName: "node_modules/a/index.d.ts" }] },
      none: {},
    };

    resolveReflections(reflections);

    expect(reflections.mixed).toEqual({
      sources: [{ fileName: "src/index.ts" }],
    });
    expect(reflections.external).toStrictEqual({ sources: undefined });
    expect(reflections.none).toStrictEqual({});
  });
});
