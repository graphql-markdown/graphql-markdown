/**
 * Hidden types and operations have no page: the generated pages must show their
 * name without linking to them.
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { buildSchema } from "graphql";

import type {
  DirectiveName,
  TypeHierarchyObjectType,
} from "@graphql-markdown/types";

import { generateDocFromSchema } from "../../src/generator";
import { DEFAULT_OPTIONS } from "../../src/config";
import { resetEvents } from "../../src/events/emitter";
import { checkPageLinks } from "../__utils__/dead-links";

const HIDDEN = [
  "HiddenObject",
  "HiddenInterface",
  "HiddenUnion",
  "HiddenEnum",
  "HiddenInput",
  "HiddenScalar",
  "hiddenOperation",
];

/** Schema where the `HIDDEN` entities carry `hide`, and the others `show`. */
const buildHiddenSchema = (hide: string, show: string) => {
  return buildSchema(`
    directive @hide on OBJECT | INTERFACE | UNION | ENUM | INPUT_OBJECT | SCALAR | FIELD_DEFINITION | INPUT_FIELD_DEFINITION
    directive @show on OBJECT | INTERFACE | UNION | ENUM | INPUT_OBJECT | SCALAR | FIELD_DEFINITION | INPUT_FIELD_DEFINITION
    directive @shown(e: HiddenEnum, i: [HiddenInput!], s: HiddenScalar) on FIELD_DEFINITION

    type HiddenObject implements Visible ${hide} { id: ID ${show}, user: User ${show} }
    interface HiddenInterface ${hide} { id: ID ${show} }
    union HiddenUnion ${hide} = User
    enum HiddenEnum ${hide} { A }
    input HiddenInput ${hide} { id: ID ${show}, nested: VisibleInput ${show} }
    scalar HiddenScalar ${hide}

    interface Visible ${show} { id: ID ${show} }
    input VisibleInput ${show} {
      o: HiddenEnum ${show}
      s: [HiddenScalar!]! ${show}
      i: HiddenInput ${show}
    }
    union Any ${show} = User | HiddenObject
    type User implements Visible & HiddenInterface ${show} {
      id: ID ${show}
      bare: HiddenObject ${show}
      required: HiddenObject! ${show}
      list: [HiddenObject!]! ${show}
      i: HiddenInterface! ${show}
      u: [HiddenUnion] ${show}
      e: HiddenEnum! ${show}
      s: HiddenScalar! @shown ${show}
      args(e: HiddenEnum!, i: [HiddenInput!], s: HiddenScalar): ID ${show}
      any: Any ${show}
    }
    type Query ${show} {
      user: User ${show}
      required: HiddenObject! ${show}
      any: Any ${show}
      visible: Visible ${show}
      input(i: VisibleInput): ID ${show}
      hiddenOperation(s: HiddenScalar, v: VisibleInput): User ${hide}
    }
  `);
};

const BASE_PATH = "/schema/";

describe("generation with hidden types", () => {
  let dir: string;

  beforeEach(() => {
    vi.spyOn(globalThis.console, "info").mockImplementation(() => {});
    dir = mkdtempSync(join(tmpdir(), "gqlmd-hidden-links-"));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    resetEvents();
    rmSync(dir, { recursive: true, force: true });
  });

  test.each<[string, TypeHierarchyObjectType]>([
    ["api", { api: {} }],
    ["entity", { entity: {} }],
    ["flat", { flat: {} }],
  ])("links to written pages only with %s hierarchy", async (_, hierarchy) => {
    for (const filter of [
      { skipDocDirective: "hide" as DirectiveName, hide: "@hide", show: "" },
      { onlyDocDirective: "show" as DirectiveName, hide: "", show: "@show" },
      {
        skipDocDirective: "hide" as DirectiveName,
        hide: "@hide",
        show: "",
        sectionHeaderId: false,
      },
    ]) {
      const { hide, show, sectionHeaderId = true, ...directives } = filter;
      const outputDir = join(dir, "docs");
      resetEvents();
      rmSync(outputDir, { recursive: true, force: true });
      await generateDocFromSchema({
        ...directives,
        baseURL: "schema",
        schemaLocation: "schema.graphql",
        preloadedSchema: buildHiddenSchema(hide, show),
        outputDir,
        tmpDir: join(dir, "tmp"),
        linkRoot: "/",
        diffMethod: "FORCE",
        docOptions: DEFAULT_OPTIONS.docOptions,
        printTypeOptions: {
          ...DEFAULT_OPTIONS.printTypeOptions,
          hierarchy,
          sectionHeaderId,
        },
      });

      const { links, deadLinks } = checkPageLinks(outputDir, BASE_PATH);
      const content = readdirSync(outputDir, {
        recursive: true,
        encoding: "utf8",
      })
        .filter((file) => {
          return file.endsWith(".md");
        })
        .map((file) => {
          return readFileSync(join(outputDir, file), "utf8");
        })
        .join("\n");

      expect(links.length).toBeGreaterThan(0);
      expect([...new Set(deadLinks)].toSorted()).toStrictEqual([]);
      expect([
        ...new Set(
          content
            .split("\n")
            .filter((l) => {
              return /\]\((#|#hidden[\w-]*)\)/.test(l);
            })
            .map((l) => {
              return l.trim();
            }),
        ),
      ]).toStrictEqual([]);
      // nor to an empty or missing anchor
      expect(content).not.toMatch(/\]\((#|#hidden[\w-]*)\)/);
      // while the names stay readable
      for (const name of HIDDEN.slice(0, -1)) {
        expect(content).toContain(name);
      }
    }
  });
});
