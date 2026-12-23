/**
 * MDX event handler registration functionality.
 *
 * This module provides utilities for registering MDX module event handlers
 * with the event emitter system. It maps event names to callback names and
 * automatically detects and registers matching callbacks from MDX modules.
 *
 * @packageDocumentation
 */
import { log, LogLevel } from "@graphql-markdown/logger";

import { getEvents, resetEvents } from "./emitter.ts";
import { EVENT_CALLBACK_MAP } from "./map.ts";

/**
 * Property key a formatter preset sets on its deprecated
 * `afterRenderTypeEntitiesHook` alias, holding the `transformRenderedPage` it
 * wraps. Must match `DEPRECATED_ALIAS_OF` in `@graphql-markdown/formatters`,
 * which core does not depend on.
 */
const DEPRECATED_ALIAS_OF = "transformRenderedPageAlias";

/**
 * Resolves the module's `transformRenderedPage` like the generator does:
 * on the module itself first, then on its default export.
 */
const getTransformRenderedPage = (
  module: Record<string, unknown>,
  effectiveModule: Record<string, unknown>,
): unknown => {
  return "transformRenderedPage" in module
    ? module.transformRenderedPage
    : effectiveModule.transformRenderedPage;
};

/** A lifecycle hook exported by a module, with the event it listens to. */
interface LifecycleHook {
  eventName: string;
  callbackName: string;
  callback: (...args: unknown[]) => unknown;
}

/**
 * Lists the lifecycle hooks exported by a module.
 *
 * @param module - The module that may contain event callback functions
 * @returns The hooks to register
 */
const getLifecycleHooks = (
  module: Record<string, unknown>,
): LifecycleHook[] => {
  // Get the actual module object, handling ESM default export wrapping
  // When using dynamic import() on a CommonJS module, exports may be under .default
  const effectiveModule =
    module.default && typeof module.default === "object"
      ? (module.default as Record<string, unknown>)
      : module;

  // Iterate through event callback mappings (lifecycle hooks only)
  return Object.entries(EVENT_CALLBACK_MAP).flatMap(
    ([eventName, callbackName]) => {
      // Check if mdxModule has this callback function
      if (
        !(callbackName in effectiveModule) ||
        typeof effectiveModule[callbackName] !== "function"
      ) {
        return [];
      }

      const callback = effectiveModule[callbackName] as ((
        ...args: unknown[]
      ) => unknown) & { [DEPRECATED_ALIAS_OF]?: unknown };

      // A module exporting transformRenderedPage already rewrites its pages in
      // the renderer: running a preset's deprecated alias too would rewrite
      // them twice.
      if (
        callback[DEPRECATED_ALIAS_OF] !== undefined &&
        typeof getTransformRenderedPage(module, effectiveModule) === "function"
      ) {
        return [];
      }

      return [{ eventName, callbackName, callback }];
    },
  );
};

/**
 * Registers the lifecycle hooks of a module, on a reset event emitter.
 *
 * @param mdxModule - The module that may contain event callback functions
 * @returns Removes the registered hooks
 */
const attachHandlers = (mdxModule: unknown): (() => void) => {
  if (!mdxModule || typeof mdxModule !== "object") {
    return (): void => {};
  }

  resetEvents(); // reset event to avoid duplicate registrations

  const events = getEvents();
  const hooks = getLifecycleHooks(mdxModule as Record<string, unknown>);

  for (const { eventName, callback } of hooks) {
    events.on(eventName, callback);
  }

  if (hooks.length > 0) {
    const names = new Set(
      hooks.map(({ callbackName }) => {
        return callbackName;
      }),
    );
    log(
      `Registered MDX lifecycle handlers: ${[...names].join(", ")}`,
      LogLevel.debug,
    );
  }

  return (): void => {
    for (const { eventName, callback } of hooks) {
      events.off(eventName, callback);
    }
  };
};

/**
 * Registers MDX module lifecycle event handlers with the event emitter.
 *
 * Automatically detects and registers any lifecycle hook functions defined in the mdxModule
 * that match the event callback naming convention. Logs registered handlers at debug level.
 *
 * Note: Format functions (formatMDXBadge, etc.) are NOT registered as events.
 * They are pure transformations handled via the Formatter interface directly.
 *
 * @param mdxModule - The MDX module that may contain event callback functions
 *
 * @example
 * ```typescript
 * const mdxModule = {
 *   beforeLoadSchemaHook: async (event) => { console.log('Loading schema...'); },
 *   afterRenderTypeEntitiesHook: async (event) => { console.log('Rendered:', event.data.name); }
 * };
 * registerMDXEventHandlers(mdxModule);
 * ```
 */
export const registerMDXEventHandlers = (mdxModule: unknown): void => {
  attachHandlers(mdxModule);
};

/** Removes the hooks of the last {@link registerFormatterHandlers} call. */
let detachFormatterHandlers = (): void => {};

/**
 * Registers the hooks of the formatter of a generation run, and removes the
 * ones of the previous run, so a later run in the same process never runs them.
 * Hooks registered any other way are not removed by the latter.
 *
 * @param mdxModule - The formatter module of this run, if any
 */
export const registerFormatterHandlers = (mdxModule: unknown): void => {
  detachFormatterHandlers();
  detachFormatterHandlers = attachHandlers(mdxModule);
};
