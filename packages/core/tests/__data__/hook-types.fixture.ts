/**
 * Compile-time contract of the hook types, checked by `hook-types.test.ts`.
 * It is never executed.
 */
import type {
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
