import type { Options } from "./core.ts";
import type { SchemaChange } from "./diff.ts";
import type { GraphQLSchema, SchemaEntity, SchemaMap } from "./graphql.ts";
import type {
  IBeforeComposePageTypeEvent,
  IPrintCodeEvent,
  IPrintTypeEvent,
} from "./printer.ts";
import type { Category, Maybe, OutputAdapter } from "./utils.ts";

/**
 * Event system type declarations for GraphQL-Markdown.
 *
 * This module contains types for the cancellable event system, including
 * the base event interface and all hook callback types.
 *
 * @packageDocumentation
 */

/**
 * Type for default action function that can be executed by events.
 * Returns a Promise to support both sync and async actions.
 */
export type DefaultAction = () => Promise<void>;

/**
 * Base interface for cancellable events in GraphQL-Markdown.
 *
 * This interface defines the contract for events that can be cancelled
 * and can stop propagation to remaining handlers. Implementations should
 * extend this interface with event-specific data and output properties.
 *
 * @category Events
 */
export interface ICancellableEvent {
  /** Whether the default action has been prevented */
  readonly defaultPrevented: boolean;
  /** Whether propagation to remaining handlers has been stopped */
  readonly propagationStopped: boolean;
  /** The default action function if one was provided */
  readonly defaultAction: DefaultAction | undefined;
  /** Prevents the default action from executing */
  preventDefault: () => void;
  /** Stops propagation to remaining event handlers */
  stopPropagation: () => void;
  /** Executes the default action if not prevented */
  runDefaultAction: () => Promise<void>;
}

/**
 * Data payload for schema loading events.
 */
export type SchemaEventData = TypeLiteral<{
  /** Where the schema is loaded from */
  schemaLocation?: string[] | string;
  /** The loaded schema (after load) */
  schema?: GraphQLSchema | null;
  /** The schema entities by root type (schema mapping) */
  rootTypes?: TypeLiteral<SchemaMap>;
}>;

/**
 * Event object passed to schema loading hooks.
 *
 * @category Events
 */
export type SchemaEvent = CancellableEventMembers & {
  /** Read-only event data payload */
  readonly data: SchemaEventData;
};

/**
 * Same members as `T`, as a type literal. Events and their data payloads are
 * type aliases built on it, not interfaces, so that casting one to a record
 * type compiles.
 */
export type TypeLiteral<T> = Pick<T, keyof T>;

/**
 * The members of {@link ICancellableEvent} as a type literal.
 */
export type CancellableEventMembers = TypeLiteral<ICancellableEvent>;

/**
 * A published event interface, with itself and its data payload turned into
 * type literals so that casting them to a record type compiles. The interfaces
 * stay open to declaration merging.
 */
export type EventLiteral<T extends { data: unknown }> = Pick<
  T,
  Exclude<keyof T, "data">
> & {
  /** Read-only event data payload */
  readonly data: TypeLiteral<T["data"]>;
};

/**
 * Hook callback for schema loading events.
 */
export type SchemaLoadHook = (event: SchemaEvent) => Promise<void>;

/**
 * Data payload for diff check events.
 * Emitted before and after checking schema differences.
 *
 * @remarks
 * Invariant between the optional fields: `schema` and `outputDir` are set on
 * the **before**-check event, while `schemaHasChanges` and `changes` are set
 * on the **after**-check event. The two groups are never populated together,
 * and within the after-check group `changes` is only meaningful when
 * `schemaHasChanges` is `true` (a diff module may also omit `changes`
 * entirely when it does not export `getSchemaChanges`). The fields stay
 * independent optionals rather than a discriminated union so that hooks
 * written against either emission phase keep a single event type; consumers
 * must respect the invariant above.
 */
export type DiffCheckEventData = TypeLiteral<{
  /** The GraphQL schema being checked (before check) */
  schema?: unknown;
  /** The output directory for generated documentation (before check) */
  outputDir?: string;
  /**
   * Whether the schema has changes since the last reference (after check)
   *
   * @deprecated Use the event's mutable `output` decision instead.
   */
  schemaHasChanges?: boolean;
  /**
   * The changes reported by the diff module's optional `getSchemaChanges`
   * export (after check), when the module provides them.
   */
  changes?: SchemaChange[];
  /**
   * Whether the changelog page respects a hook veto (after check).
   *
   * Defaults to `false`: the changelog page is always generated, even when
   * an `afterCheckDiffHook` handler vetoes generation by setting
   * `event.output = false` (only type page generation is skipped). A hook
   * handler may set `event.data.skipChangelogOnVeto = true` to make the
   * changelog page respect the veto as well, skipping both the changelog
   * page and the type pages.
   *
   * Only meaningful on the **after**-check event, alongside a hook veto;
   * it has no effect on a plain "no changes" diff skip.
   */
  skipChangelogOnVeto?: boolean;
}>;

/**
 * Event object passed to diff check hooks.
 * Combines the cancellable event interface with the diff check data payload.
 *
 * The mutable `output` field holds the decision whether documentation output
 * should be generated (initially the result of the change check). An
 * `afterCheckDiffHook` handler may set `event.output = false` to skip
 * generation, or `true` to force it.
 *
 * @remarks
 * Name collision: `@graphql-markdown/core` exports a concrete `DiffCheckEvent`
 * **class** (extending `DataOutputEvent`) that implements this type.
 * This type is the structural contract hooks are typed against; the
 * core class is the runtime implementation core instantiates and emits.
 * Their shapes are intended to be compatible — the class satisfies this
 * type — but they are declared separately so that hooks depend only on
 * the structural type.
 */
export type DiffCheckEvent = CancellableEventMembers & {
  /** Read-only event data payload */
  readonly data: DiffCheckEventData;
  /**
   * The generated output decision.
   * Handlers can modify this property to change the final result.
   */
  output: boolean;
};

/**
 * Hook callback for diff check events.
 * Receives a {@link DiffCheckEvent} with schema, outputDir (before check)
 * or schemaHasChanges, changes (after check) in its data payload.
 * The mutable `output` field controls whether documentation is generated.
 */
export type DiffCheckHook = (event: DiffCheckEvent) => Promise<void>;

/**
 * Data payload for render root types events.
 */
export type RenderRootTypesEventData = TypeLiteral<{
  /** The schema entities to render, by root type */
  rootTypes: TypeLiteral<SchemaMap>;
}>;

/**
 * Event object passed to render root types hooks.
 *
 * @category Events
 */
export type RenderRootTypesEvent = CancellableEventMembers & {
  /** Read-only event data payload */
  readonly data: RenderRootTypesEventData;
};

/**
 * Hook callback for render root types events.
 */
export type RenderRootTypesHook = (
  event: RenderRootTypesEvent,
) => Promise<void>;

/**
 * Data payload for render homepage events.
 */
export type RenderHomepageEventData = TypeLiteral<{
  /** The output directory for generated documentation */
  outputDir: string;
}>;

/**
 * Event object passed to render homepage hooks.
 *
 * @category Events
 */
export type RenderHomepageEvent = CancellableEventMembers & {
  /** Read-only event data payload */
  readonly data: RenderHomepageEventData;
};

/**
 * Hook callback for render homepage events.
 */
export type RenderHomepageHook = (event: RenderHomepageEvent) => Promise<void>;

/**
 * Data payload for render type entities events.
 */
export type RenderTypeEntitiesEventData = TypeLiteral<{
  /** Base URL of the documentation */
  baseURL: string;
  /** Root for documentation links, as used when printing them. */
  linkRoot?: string;
  /** Name of the rendered type or operation */
  name: string;
  /** Path of the written page; set in the after event only. */
  filePath?: string;
  /** The output directory for generated documentation */
  outputDir: string;
  /** Destination the page was written to; use it to read the page back. */
  outputAdapter?: OutputAdapter;
  /** Root-level generated doc paths, known before concurrent pages are written. */
  knownDocPaths?: ReadonlySet<string>;
  /** The GraphQL type or operation rendered on this page. */
  type?: unknown;
  /** The schema entity kind being rendered, e.g. `queries`. */
  entity?: SchemaEntity;
}>;

/**
 * Event object passed to render type entities hooks.
 *
 * @category Events
 */
export type RenderTypeEntitiesEvent = CancellableEventMembers & {
  /** Read-only event data payload */
  readonly data: RenderTypeEntitiesEventData;
};

/**
 * Hook callback for render type entities events.
 */
export type RenderTypeEntitiesHook = (
  event: RenderTypeEntitiesEvent,
) => Promise<void>;

/**
 * Event object passed to `afterRenderTypeEntitiesHook`: the page is written, so
 * `data.filePath` is set.
 *
 * @category Events
 */
export type AfterRenderTypeEntitiesEvent = RenderTypeEntitiesEvent & {
  /** Read-only event data payload */
  readonly data: { filePath: string };
};

/**
 * Hook callback for the event emitted after a type entity page is written.
 */
export type AfterRenderTypeEntitiesHook = (
  event: AfterRenderTypeEntitiesEvent,
) => Promise<void>;

/**
 * Data payload for generate index metafile events.
 */
export type GenerateIndexMetafileEventData = TypeLiteral<{
  /** Directory the metafile belongs to */
  dirPath: string;
  /** Name of the section */
  category: string;
  /** Destination the metafile must be written to. */
  outputAdapter?: OutputAdapter;
  /** Generator options of the section; set in the before event only. */
  options?: Record<string, unknown>;
}>;

/**
 * Event object passed to generate index metafile hooks.
 *
 * @category Events
 */
export type GenerateIndexMetafileEvent = CancellableEventMembers & {
  /** Read-only event data payload */
  readonly data: GenerateIndexMetafileEventData;
};

/**
 * Hook callback for generate index metafile events.
 */
export type GenerateIndexMetafileHook = (
  event: GenerateIndexMetafileEvent,
) => Promise<void>;

/**
 * Data payload for render files events.
 */
export type RenderFilesEventData = TypeLiteral<{
  /** Base URL of the documentation */
  baseURL: string;
  /** The output directory for generated documentation */
  outputDir: string;
  /** Parent directory of the output directory */
  rootDir: string;
  /** Written pages, grouped by root type; skipped entries are empty. */
  pages: Maybe<Maybe<Category>[]>[];
  /** File name of the changelog page at the output root, when one was written. */
  changelogPage?: string;
  /** Destination the pages were written to; use it for any summary file. */
  outputAdapter?: OutputAdapter;
}>;

/**
 * Event object passed to render files hooks.
 *
 * @category Events
 */
export type RenderFilesEvent = CancellableEventMembers & {
  /** Read-only event data payload */
  readonly data: RenderFilesEventData;
};

/**
 * Hook callback fired once after all files (entities + homepage) have been written.
 * Use this for post-generation tasks that require the complete output directory.
 */
export type RenderFilesHook = (event: RenderFilesEvent) => Promise<void>;

/**
 * Hook callback for print code events.
 * Receives an event with mutable `output` property for modifying generated code.
 */
export type PrintCodeHook = (
  event: EventLiteral<IPrintCodeEvent>,
) => Promise<void> | void;

/**
 * Hook callback for print type events.
 * Receives an event with mutable `output` property for modifying generated documentation.
 */
export type PrintTypeHook = (
  event: EventLiteral<IPrintTypeEvent>,
) => Promise<void> | void;

/**
 * Hook callback for before composing page type sections.
 * Allows modification of individual section content before composition.
 * Handlers can mutate event.data.sections to add, modify, or remove section content.
 */
export type BeforeComposePageTypeHook = (
  event: EventLiteral<IBeforeComposePageTypeEvent>,
) => Promise<void> | void;

/**
 * Data payload for config build events.
 */
export type ConfigBuildEventData = TypeLiteral<{
  /** The resolved configuration */
  config: Options;
}>;

/**
 * Event object passed to config build hooks.
 *
 * @category Events
 */
export type ConfigBuildEvent = CancellableEventMembers & {
  /** Read-only event data payload */
  readonly data: ConfigBuildEventData;
};

/**
 * Hook callback fired once after the final configuration has been resolved.
 */
export type ConfigBuildHook = (event: ConfigBuildEvent) => Promise<void> | void;
