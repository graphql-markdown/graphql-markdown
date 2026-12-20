import type { SchemaChange } from "./diff.ts";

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
 * Hook callback for schema loading events.
 */
export type SchemaLoadHook = (event: unknown) => Promise<void>;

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
export interface DiffCheckEventData {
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
}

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
 * **class** (extending `DataOutputEvent`) that implements this interface.
 * This interface is the structural contract hooks are typed against; the
 * core class is the runtime implementation core instantiates and emits.
 * Their shapes are intended to be compatible — the class satisfies this
 * interface — but they are declared separately so that hooks depend only on
 * the structural type.
 */
export interface DiffCheckEvent extends ICancellableEvent {
  /** Read-only event data payload */
  readonly data: DiffCheckEventData;
  /**
   * The generated output decision.
   * Handlers can modify this property to change the final result.
   */
  output: boolean;
}

/**
 * Hook callback for diff check events.
 * Receives a {@link DiffCheckEvent} with schema, outputDir (before check)
 * or schemaHasChanges, changes (after check) in its data payload.
 * The mutable `output` field controls whether documentation is generated.
 */
export type DiffCheckHook = (event: DiffCheckEvent) => Promise<void>;

/**
 * Hook callback for render root types events.
 */
export type RenderRootTypesHook = (event: unknown) => Promise<void>;

/**
 * Hook callback for render homepage events.
 */
export type RenderHomepageHook = (event: unknown) => Promise<void>;

/**
 * Hook callback for render type entities events.
 */
export type RenderTypeEntitiesHook = (event: unknown) => Promise<void>;

/**
 * Hook callback for generate index metafile events.
 */
export type GenerateIndexMetafileHook = (event: unknown) => Promise<void>;

/**
 * Hook callback fired once after all files (entities + homepage) have been written.
 * Use this for post-generation tasks that require the complete output directory.
 */
export type RenderFilesHook = (event: unknown) => Promise<void>;

/**
 * Hook callback for print code events.
 * Receives an event with mutable `output` property for modifying generated code.
 */
export type PrintCodeHook = (event: unknown) => Promise<void> | void;

/**
 * Hook callback for print type events.
 * Receives an event with mutable `output` property for modifying generated documentation.
 */
export type PrintTypeHook = (event: unknown) => Promise<void> | void;

/**
 * Hook callback for before composing page type sections.
 * Allows modification of individual section content before composition.
 * Handlers can mutate event.data.sections to add, modify, or remove section content.
 */
export type BeforeComposePageTypeHook = (
  event: unknown,
) => Promise<void> | void;
