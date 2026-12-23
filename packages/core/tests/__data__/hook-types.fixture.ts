/**
 * Compile-time contract of the hook types, checked by `hook-types.test.ts`.
 * It is never executed.
 */
import { appendFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";

import type {
  AfterRenderTypeEntitiesHook,
  BeforeComposePageTypeHook,
  ConfigBuildHook,
  DiffCheckHook,
  GenerateIndexMetafileHook,
  PrintCodeHook,
  PrintTypeHook,
  RenderFilesHook,
  RenderHomepageHook,
  RenderRootTypesHook,
  RenderTypeEntitiesHook,
  SchemaLoadHook,
} from "@graphql-markdown/types";
import {
  ensureDir,
  fileExists,
  saveFile,
  startCase,
} from "@graphql-markdown/utils";

const untyped = async (_event: unknown): Promise<void> => {};

/** Hooks written against `unknown` stay assignable to every hook type. */
export const untypedHooks: [
  BeforeComposePageTypeHook,
  ConfigBuildHook,
  DiffCheckHook,
  GenerateIndexMetafileHook,
  PrintCodeHook,
  PrintTypeHook,
  RenderFilesHook,
  RenderHomepageHook,
  RenderRootTypesHook,
  RenderTypeEntitiesHook,
  SchemaLoadHook,
] = [
  untyped,
  untyped,
  untyped,
  untyped,
  untyped,
  untyped,
  untyped,
  untyped,
  untyped,
  untyped,
  untyped,
];

/** So do hooks annotating only the part of the event they read. */
export const narrowIndexHook: GenerateIndexMetafileHook = async (_event: {
  data: { dirPath: string; category: string };
}) => {};

export const narrowFilesHook: RenderFilesHook = async (_event: {
  data: { outputDir: string; pages: unknown[] };
}) => {};

// @ts-expect-error -- proves the fixture is type-checked: not an event field
export const mismatchedHook: RenderFilesHook = async (_event: {
  data: { unknownField: string };
}) => {};

/** Casts that compiled when the events were `unknown` still compile. */
export const castIndexHook: GenerateIndexMetafileHook = async (event) => {
  void (event as Record<string, unknown>);
  void (event.data as Record<string, unknown>);
};

export const castFilesHook: RenderFilesHook = async (event) => {
  void (event as { data: Record<string, unknown> }).data;
};

export const castTypeEntitiesHook: RenderTypeEntitiesHook = async (event) => {
  void (event as Record<string, unknown>);
  void (event.data as Record<string, unknown>);
};

export const castSchemaHook: SchemaLoadHook = async (event) => {
  void (event as Record<string, unknown>);
};

export const castRootTypesHook: RenderRootTypesHook = async (event) => {
  void (event as Record<string, unknown>);
};

export const castHomepageHook: RenderHomepageHook = async (event) => {
  void (event as Record<string, unknown>);
};

export const castConfigHook: ConfigBuildHook = (event) => {
  void (event as Record<string, unknown>);
};

export const castPrintCodeHook: PrintCodeHook = (event) => {
  void (event as Record<string, unknown>);
  void (event.data as Record<string, unknown>);
};

export const castPrintTypeHook: PrintTypeHook = (event) => {
  void (event as Record<string, unknown>);
  void (event as { data: Record<string, unknown> }).data;
};

export const castComposeHook: BeforeComposePageTypeHook = (event) => {
  void (event as Record<string, unknown>);
  void (event.data as Record<string, unknown>);
};

export const castDiffHook: DiffCheckHook = async (event) => {
  void (event as Record<string, unknown>);
  void (event.data as Record<string, unknown>);
};

export const castRootTypesMapHook: RenderRootTypesHook = async (event) => {
  void (event.data.rootTypes as Record<string, Record<string, unknown>>);
};

/** The published printer types stay open to declaration merging. */
declare module "@graphql-markdown/types" {
  interface IPrintCodeEvent {
    pluginCode?: string;
  }
  interface IPrintTypeEvent {
    pluginType?: string;
  }
  interface PrintCodeEventData {
    pluginCodeData?: string;
  }
  interface PrintTypeEventData {
    pluginTypeData?: string;
  }
  interface ComposePageTypeEventData {
    pluginComposeData?: string;
  }
}

export const mergedPrintCodeHook: PrintCodeHook = (event) => {
  void [event.pluginCode, event.data.pluginCodeData];
};

export const mergedPrintTypeHook: PrintTypeHook = (event) => {
  void [event.pluginType, event.data.pluginTypeData];
};

export const mergedComposeHook: BeforeComposePageTypeHook = (event) => {
  void event.data.pluginComposeData;
};

/** The `index.md` recipe of `docs/customize/hooks.md`. */
export const recipeIndexHook: GenerateIndexMetafileHook = async (event) => {
  const { dirPath, category } = event.data;
  const filePath = join(dirPath, "index.md");

  if (await fileExists(filePath)) {
    return;
  }

  const label = startCase(category);
  const content = `---\ntitle: "${label}"\n---\n\n`;
  await ensureDir(dirPath);
  await saveFile(filePath, content);
};

export const recipeTypeEntitiesHook: AfterRenderTypeEntitiesHook = async (
  event,
) => {
  const { filePath, name } = event.data;
  const indexFilePath = resolve(dirname(filePath), "index.md");
  const pageFileName = basename(filePath);
  if (await fileExists(indexFilePath)) {
    const entryLine = `- [${name}](./${pageFileName})\n`;
    await appendFile(indexFilePath, entryLine);
  }
};

/** The "Type your hooks" examples of the hooks and formatter references. */
export const documentedFilesHook: RenderFilesHook = async (event) => {
  const { outputDir, pages } = event.data;
  const written = pages.flat().filter(Boolean);
  console.log(`${written.length} pages written to ${outputDir}`);
};

export const documentedSkipHook: RenderTypeEntitiesHook = async (event) => {
  if (event.data.name.startsWith("Internal")) {
    event.preventDefault();
  }
};
