import type { Formatter } from "@graphql-markdown/types";

import * as defaults from "../../src/defaults";
import * as docfx from "../../src/docfx";
import * as docsify from "../../src/docsify";
import * as docusaurus from "../../src/docusaurus";
import * as fumadocs from "../../src/fumadocs";
import * as honkit from "../../src/honkit";
import * as hugo from "../../src/hugo";
import * as mdbook from "../../src/mdbook";
import * as mdx from "../../src/mdx";
import * as mkdocs from "../../src/mkdocs";
import * as starlight from "../../src/starlight";
import * as vocs from "../../src/vocs";
import * as yard from "../../src/yard";
import * as zola from "../../src/zola";

type Fn = (...args: never[]) => unknown;
type FnTable = Record<string, Fn | undefined>;

interface PresetCase {
  /** Preset module under test. */
  preset: FnTable & { createMDXFormatter: () => Formatter };
  /** Functions the preset module takes unchanged from `defaults`. */
  shared: string[];
  /** Functions the preset module takes unchanged from the Hugo preset. */
  fromHugo?: string[];
  /** Functions the preset module defines itself. */
  overrides: string[];
  /** Extra functions only the factory output takes unchanged from `defaults`. */
  factoryOnlyShared?: string[];
  /** Optional Formatter keys the preset provides on top of the base keys. */
  optionalKeys?: string[];
}

const BASE_KEYS = [
  "formatMDXAdmonition",
  "formatMDXBadge",
  "formatMDXBullet",
  "formatMDXDetails",
  "formatMDXFrontmatter",
  "formatMDXLink",
  "formatMDXNameEntity",
  "formatMDXPermalink",
  "formatMDXSpecifiedByLink",
];

const TITLE = ["formatMDXTitle"];
const TRANSFORM = ["transformRenderedPage"];

const defaultsTable = defaults as unknown as FnTable;
const hugoTable = hugo as unknown as FnTable;

const cases: Record<string, PresetCase> = {
  docfx: {
    preset: docfx,
    shared: [
      "formatMDXBullet",
      "formatMDXDetails",
      "formatMDXNameEntity",
      "formatMDXSpecifiedByLink",
    ],
    overrides: [
      "formatMDXAdmonition",
      "formatMDXBadge",
      "formatMDXFrontmatter",
      "formatMDXLink",
      "formatMDXPermalink",
    ],
    optionalKeys: [...TITLE, ...TRANSFORM],
  },
  docsify: {
    preset: docsify,
    shared: [
      "formatMDXBullet",
      "formatMDXNameEntity",
      "formatMDXPermalink",
      "formatMDXSpecifiedByLink",
    ],
    fromHugo: ["formatMDXAdmonition", "formatMDXBadge", "formatMDXDetails"],
    overrides: ["formatMDXFrontmatter", "formatMDXLink"],
  },
  docusaurus: {
    preset: docusaurus,
    shared: [],
    overrides: [
      "formatMDXAdmonition",
      "formatMDXBadge",
      "formatMDXBullet",
      "formatMDXDetails",
      "formatMDXFrontmatter",
      "formatMDXLink",
      "formatMDXNameEntity",
      "formatMDXPermalink",
      "formatMDXSpecifiedByLink",
    ],
  },
  fumadocs: {
    preset: fumadocs,
    shared: [
      "formatMDXBullet",
      "formatMDXDetails",
      "formatMDXFrontmatter",
      "formatMDXNameEntity",
      "formatMDXSpecifiedByLink",
    ],
    overrides: [
      "formatMDXAdmonition",
      "formatMDXBadge",
      "formatMDXLink",
      "formatMDXPermalink",
    ],
  },
  honkit: {
    preset: honkit,
    shared: ["formatMDXPermalink"],
    factoryOnlyShared: ["formatMDXBullet"],
    overrides: [
      "formatMDXAdmonition",
      "formatMDXBadge",
      "formatMDXDetails",
      "formatMDXFrontmatter",
      "formatMDXLink",
      "formatMDXNameEntity",
      "formatMDXSpecifiedByLink",
    ],
    optionalKeys: TITLE,
  },
  hugo: {
    preset: hugo,
    shared: [
      "formatMDXBullet",
      "formatMDXNameEntity",
      "formatMDXPermalink",
      "formatMDXSpecifiedByLink",
    ],
    overrides: [
      "formatMDXAdmonition",
      "formatMDXBadge",
      "formatMDXDetails",
      "formatMDXFrontmatter",
      "formatMDXLink",
    ],
  },
  mdbook: {
    preset: mdbook,
    shared: [
      "formatMDXBullet",
      "formatMDXNameEntity",
      "formatMDXPermalink",
      "formatMDXSpecifiedByLink",
    ],
    overrides: [
      "formatMDXAdmonition",
      "formatMDXBadge",
      "formatMDXDetails",
      "formatMDXFrontmatter",
      "formatMDXLink",
    ],
    optionalKeys: [...TITLE, ...TRANSFORM],
  },
  mdx: {
    preset: mdx,
    shared: [
      "formatMDXBadge",
      "formatMDXBullet",
      "formatMDXFrontmatter",
      "formatMDXNameEntity",
      "formatMDXSpecifiedByLink",
    ],
    overrides: ["formatMDXAdmonition", "formatMDXDetails", "formatMDXLink"],
    optionalKeys: TRANSFORM,
  },
  mkdocs: {
    preset: mkdocs,
    shared: ["formatMDXBullet", "formatMDXPermalink"],
    factoryOnlyShared: ["formatMDXLink"],
    overrides: [
      "formatMDXAdmonition",
      "formatMDXBadge",
      "formatMDXDetails",
      "formatMDXFrontmatter",
      "formatMDXNameEntity",
      "formatMDXSpecifiedByLink",
    ],
    optionalKeys: TRANSFORM,
  },
  starlight: {
    preset: starlight,
    shared: [
      "formatMDXBullet",
      "formatMDXDetails",
      "formatMDXFrontmatter",
      "formatMDXNameEntity",
      "formatMDXSpecifiedByLink",
    ],
    overrides: ["formatMDXAdmonition", "formatMDXBadge", "formatMDXLink"],
  },
  vocs: {
    preset: vocs,
    shared: [
      "formatMDXDetails",
      "formatMDXFrontmatter",
      "formatMDXSpecifiedByLink",
    ],
    overrides: [
      "formatMDXAdmonition",
      "formatMDXBadge",
      "formatMDXBullet",
      "formatMDXLink",
      "formatMDXNameEntity",
    ],
    optionalKeys: TITLE,
  },
  yard: {
    preset: yard,
    shared: [
      "formatMDXBullet",
      "formatMDXNameEntity",
      "formatMDXPermalink",
      "formatMDXSpecifiedByLink",
    ],
    overrides: [
      "formatMDXAdmonition",
      "formatMDXBadge",
      "formatMDXDetails",
      "formatMDXFrontmatter",
      "formatMDXLink",
    ],
    optionalKeys: [...TITLE, ...TRANSFORM],
  },
  zola: {
    preset: zola,
    shared: [
      "formatMDXBullet",
      "formatMDXNameEntity",
      "formatMDXPermalink",
      "formatMDXSpecifiedByLink",
    ],
    fromHugo: ["formatMDXBadge", "formatMDXDetails"],
    overrides: ["formatMDXAdmonition", "formatMDXFrontmatter", "formatMDXLink"],
  },
};

/** Presets whose permalink is the MDX-safe escaped variant of the default. */
const escapedPermalinkPresets = { mdx, starlight, vocs };

const rows = (
  pick: (preset: PresetCase) => string[] | undefined,
): [string, string][] => {
  return Object.entries(cases).flatMap(([name, preset]) => {
    return (pick(preset) ?? []).map((fn): [string, string] => {
      return [name, fn];
    });
  });
};

describe("preset shared defaults", () => {
  test.each(
    rows((c) => {
      return c.shared;
    }),
  )("%s.%s is the shared default", (name, fn) => {
    expect(cases[name].preset[fn]).toBe(defaultsTable[fn]);
    expect(cases[name].preset.createMDXFormatter()[fn as keyof Formatter]).toBe(
      defaultsTable[fn],
    );
  });

  test.each(
    rows((c) => {
      return c.factoryOnlyShared;
    }),
  )("%s factory uses the shared default %s", (name, fn) => {
    expect(cases[name].preset.createMDXFormatter()[fn as keyof Formatter]).toBe(
      defaultsTable[fn],
    );
  });

  test.each(
    rows((c) => {
      return c.fromHugo;
    }),
  )("%s.%s is the Hugo function", (name, fn) => {
    expect(cases[name].preset[fn]).toBe(hugoTable[fn]);
    expect(cases[name].preset.createMDXFormatter()[fn as keyof Formatter]).toBe(
      hugoTable[fn],
    );
  });

  test.each(
    rows((c) => {
      return c.overrides;
    }),
  )("%s.%s is a preset override", (name, fn) => {
    expect(cases[name].preset[fn]).toBeTypeOf("function");
    expect(cases[name].preset[fn]).not.toBe(defaultsTable[fn]);
  });

  test.each(Object.entries(escapedPermalinkPresets))(
    "%s permalink is the escaped default",
    (_name, preset) => {
      expect(preset.formatMDXPermalink).toBe(
        defaults.formatMDXEscapedPermalink,
      );
      expect(preset.createMDXFormatter().formatMDXPermalink).toBe(
        defaults.formatMDXEscapedPermalink,
      );
      expect(preset.formatMDXPermalink).not.toBe(defaults.formatMDXPermalink);
    },
  );

  test.each(Object.entries(cases))(
    "%s classifies every base Formatter key exactly once",
    (name, c) => {
      const classified = [
        ...c.shared,
        ...(c.factoryOnlyShared ?? []),
        ...(c.fromHugo ?? []),
        ...c.overrides,
        ...(name in escapedPermalinkPresets ? ["formatMDXPermalink"] : []),
      ];

      expect(classified.sort()).toEqual([...BASE_KEYS].sort());
    },
  );
});

describe("createMDXFormatter page transform", () => {
  test.each(
    Object.entries(cases).filter(([, c]) => {
      return c.optionalKeys?.includes(TRANSFORM[0]);
    }),
  )("%s factory keeps the preset transformRenderedPage", (_name, c) => {
    expect(c.preset.transformRenderedPage).toBeTypeOf("function");
    expect(
      (c.preset.createMDXFormatter() as Formatter).transformRenderedPage,
    ).toBe(c.preset.transformRenderedPage);
  });
});

describe("createMDXFormatter keys", () => {
  test.each(Object.entries(cases))(
    "%s returns every Formatter key",
    (_name, c) => {
      expect(Object.keys(c.preset.createMDXFormatter()).sort()).toEqual(
        [...BASE_KEYS, ...(c.optionalKeys ?? [])].sort(),
      );
    },
  );
});
