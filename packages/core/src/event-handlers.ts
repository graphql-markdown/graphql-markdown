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

import { getEvents, resetEvents } from "./event-emitter.ts";
import { EVENT_CALLBACK_MAP } from "./event-map.ts";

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
  if (!mdxModule || typeof mdxModule !== "object") {
    return;
  }

  resetEvents(); // reset event to avoid duplicate registrations

  const events = getEvents();
  const registeredHandlers = new Set<string>();

  // Get the actual module object, handling ESM default export wrapping
  // When using dynamic import() on a CommonJS module, exports may be under .default
  const module = mdxModule as Record<string, unknown>;
  const effectiveModule =
    module.default && typeof module.default === "object"
      ? (module.default as Record<string, unknown>)
      : module;

  // Iterate through event callback mappings (lifecycle hooks only)
  for (const [eventName, callbackName] of Object.entries(EVENT_CALLBACK_MAP)) {
    // Check if mdxModule has this callback function
    if (
      callbackName in effectiveModule &&
      typeof effectiveModule[callbackName] === "function"
    ) {
      const mdxFunction = effectiveModule[callbackName] as ((
        ...args: unknown[]
      ) => unknown) & { [DEPRECATED_ALIAS_OF]?: unknown };

      // A module exporting transformRenderedPage already rewrites its pages in
      // the renderer: running a preset's deprecated alias too would rewrite
      // them twice.
      if (
        mdxFunction[DEPRECATED_ALIAS_OF] !== undefined &&
        typeof getTransformRenderedPage(module, effectiveModule) === "function"
      ) {
        continue;
      }

      events.on(eventName, mdxFunction);
      registeredHandlers.add(callbackName);
    }
  }

  if (registeredHandlers.size > 0) {
    log(
      `Registered MDX lifecycle handlers: ${[...registeredHandlers].join(", ")}`,
      LogLevel.debug,
    );
  }
};
