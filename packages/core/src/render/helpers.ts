import type {
  Maybe,
  RendererDocOptions,
  TypeHierarchyObjectType,
  TypeHierarchyValueType,
} from "@graphql-markdown/types";

export { API_GROUPS, getApiGroupFolder } from "@graphql-markdown/graphql";

/**
 * Constant representing the string literal for deprecated entities.
 * Used for grouping deprecated schema entities when the deprecated option is set to "group".
 *
 * @example
 * ```typescript
 * // When using the deprecated grouping option
 * if (isDeprecated(type)) {
 *   const groupName = DEPRECATED;
 *   // Handle deprecated type
 * }
 * ```
 */
export const DEPRECATED = "deprecated" as const;

/**
 * CSS class names used for styling different categories in the generated documentation.
 * These are applied to the generated index metafiles for different section types.
 *
 * @example
 * ```typescript
 * // When generating API section metafiles
 * await generateIndexMetafile(dirPath, typeCat, {
 *   styleClass: CATEGORY_STYLE_CLASS.API
 * });
 * ```
 */
export enum CATEGORY_STYLE_CLASS {
  /**
   * CSS class applied to API sections (operations)
   */
  API = "graphql-markdown-api-section",

  /**
   * CSS class applied to deprecated entity sections
   */
  DEPRECATED = "graphql-markdown-deprecated-section",
}

/**
 * Enum defining sidebar position values for ordering categories in the documentation sidebar.
 * Used to control the relative position of categories in the navigation.
 *
 * @example
 * ```typescript
 * // Position deprecated entities at the end of the sidebar
 * await generateIndexMetafile(dirPath, DEPRECATED, {
 *   sidebarPosition: SidebarPosition.LAST
 * });
 * ```
 */
export enum SidebarPosition {
  /**
   * Position at the beginning of the sidebar
   */
  FIRST = 1,

  /**
   * Position at the end of the sidebar
   */
  LAST = 999,
}

/**
 * Strips numeric prefix from a folder name if categorySort is enabled.
 * Converts folder names like "01-query" back to "query" for category identification.
 *
 * This is needed when extracting category names from file paths that were created
 * with categorySort enabled. The regex matches leading two-digit numbers
 * followed by a hyphen.
 *
 * @param folderName - The folder name to strip (e.g., "01-query", "02-mutations")
 * @returns The folder name without prefix (e.g., "query", "mutations")
 *
 * @example
 * ```typescript
 * stripNumericPrefix("01-query");      // Returns "query"
 * stripNumericPrefix("02-mutations");  // Returns "mutations"
 * stripNumericPrefix("objects");       // Returns "objects" (no prefix to strip)
 * ```
 */
export const stripNumericPrefix = (folderName: string): string => {
  return folderName.replace(/^\d{2}-/, "");
};

/**
 * Type guard function that checks if the provided options include a specific hierarchy configuration.
 *
 * @param options - The renderer options to check
 * @param hierarchy - The hierarchy type to check for
 * @returns True if the options contain the specified hierarchy configuration
 *
 * @example
 * ```typescript
 * if (isHierarchy(options, TypeHierarchy.FLAT)) {
 *   // Handle flat hierarchy structure
 * }
 * ```
 */
export const isHierarchy = (
  options: Maybe<RendererDocOptions>,
  hierarchy: TypeHierarchyValueType,
): options is RendererDocOptions & { hierarchy: TypeHierarchyObjectType } => {
  return options?.hierarchy?.[hierarchy] !== undefined;
};

/**
 * Creates a limiter that runs at most `max` async tasks at the same time.
 * Extra tasks wait in a FIFO queue until a running task settles.
 *
 * @param max - Maximum number of tasks running concurrently
 * @returns A function that runs a task once a slot is free and resolves with its result
 *
 * @example
 * ```typescript
 * const limit = createLimiter(2);
 * await Promise.all(files.map((file) => limit(() => write(file))));
 * ```
 */
export const createLimiter = (
  max: number,
): (<T>(task: () => Promise<T>) => Promise<T>) => {
  let active = 0;
  const waiting: (() => void)[] = [];

  return async <T>(task: () => Promise<T>): Promise<T> => {
    if (active >= max) {
      // The slot is handed over directly by the finishing task.
      await new Promise<void>((resolve) => {
        waiting.push(resolve);
      });
    } else {
      active++;
    }
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next) {
        next();
      } else {
        active--;
      }
    }
  };
};
