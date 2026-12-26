import type {
  Category,
  CategoryFolder,
  CategoryFolderLevel,
  CategorySortFn,
  Maybe,
  MDXString,
  IPrinter,
  OutputAdapter,
  RendererDocOptions,
  SchemaEntitiesGroupMap,
  SchemaEntity,
  TransformRenderedPageHook,
} from "@graphql-markdown/types";

import { basename, join, relative, normalize } from "node:path";

import { isDeprecated } from "@graphql-markdown/graphql";

import {
  fsOutputAdapter,
  pathUrl,
  prettifyMarkdown,
  readFile,
  startCase,
  slugify,
} from "@graphql-markdown/utils";

import { log, LogLevel } from "@graphql-markdown/logger";
import { ASSET_HOMEPAGE_LOCATION, TypeHierarchy } from "../config/index.ts";
import {
  DEFAULT_HOMEPAGE_FILENAME,
  DEFAULT_HOMEPAGE_TEMPLATE,
} from "../const/homepage.ts";
import { isPath } from "../directives/validation.ts";
import { getEvents } from "../events/emitter.ts";
import {
  GenerateIndexMetafileEvent,
  GenerateIndexMetafileEvents,
  RenderTypeEntitiesEvent,
  RenderTypeEntitiesEvents,
} from "../events/index.ts";

// Re-exported only for unit tests (direct whitebox coverage); not part of the
// production public API.
export {
  DEPRECATED,
  CATEGORY_STYLE_CLASS,
  SidebarPosition,
  API_GROUPS,
  /** @deprecated Use `getApiGroupFolder` from `@graphql-markdown/graphql`. */
  getApiGroupFolder,
  stripNumericPrefix,
  isHierarchy,
} from "./helpers.ts";

import {
  DEPRECATED,
  CATEGORY_STYLE_CLASS,
  SidebarPosition,
  API_GROUPS,
  getApiGroupFolder,
  stripNumericPrefix,
  isHierarchy,
  createLimiter,
} from "./helpers.ts";

// Regex patterns to parse page metadata from file paths
// Matches: path/to/category/page-name.md(x) or path\to\category\page-name.md(x)
// Only allows alphanumeric and hyphens in category and page names
// NOSONAR - pattern is safe, hyphen in character class doesn't cause backtracking
const PAGE_REGEX = /(?<category>[a-z0-9-]+)[\\/]+(?<pageId>[a-z0-9-]+)\.mdx?$/i; // NOSONAR
const PAGE_REGEX_FLAT = /(?<pageId>[a-z0-9-]+)\.mdx?$/i; // NOSONAR

/** Category reported for every page under flat hierarchy, which has no folders. */
const FLAT_PAGE_CATEGORY = "schema";

/**
 * Builds the file name (without extension) of a rendered entity page.
 *
 * Flat hierarchy has no folders to keep same-named entities of different
 * kinds apart (a `type User` and a `Query.user` field both slugify to
 * "user") — prefixing with `entity` (the `SchemaEntity` root type this
 * came from, e.g. "objects" vs "queries") keeps every flat filename
 * unique the same way the folder structure already does for "api"/
 * "entity" hierarchy. `link.ts`'s `toLink` builds the matching prefix for
 * cross-references under flat hierarchy — the two must stay in sync.
 *
 * @param name - The name of the type entity
 * @param prefix - Entity kind to prefix the file name with (flat hierarchy only)
 * @returns The page file name
 */
const getEntityFileName = (name: string, prefix?: SchemaEntity): string => {
  return prefix ? `${prefix}-${slugify(name)}` : slugify(name);
};

/**
 * Derives the sidebar category of a rendered page from its relative path.
 *
 * @param pagePath - Page path relative to the output directory
 * @param pageRegex - Page path pattern for the active hierarchy
 * @returns The category, or `undefined` if the path is not a valid page path
 */
const getRenderedPageCategory = (
  pagePath: string,
  pageRegex: RegExp,
): string | undefined => {
  const page = pageRegex.exec(pagePath);

  if (!page?.groups) {
    return undefined;
  }

  // Strip numeric prefix from category if it was applied when categorySort is enabled
  return pageRegex === PAGE_REGEX_FLAT
    ? FLAT_PAGE_CATEGORY
    : startCase(stripNumericPrefix(page.groups.category));
};

/**
 * Configuration options for category metafiles in the documentation.
 * These options control the appearance and behavior of category sections in the sidebar.
 *
 * @interface CategoryMetafileOptions
 * @property [collapsible] - Whether the category should be collapsible in the sidebar
 * @property [collapsed] - Whether the category should be initially collapsed
 * @property [sidebarPosition] - Custom position in the sidebar (lower numbers appear first)
 * @property [styleClass] - CSS class to apply to the category for styling
 *
 * @example
 * ```typescript
 * const options: CategoryMetafileOptions = {
 *   collapsible: true,
 *   collapsed: false,
 *   sidebarPosition: SidebarPosition.FIRST,
 *   styleClass: CATEGORY_STYLE_CLASS.API
 * };
 * ```
 */
export interface CategoryMetafileOptions {
  collapsible?: boolean;
  collapsed?: boolean;
  sidebarPosition?: number;
  styleClass?: string;
}

/**
 * Default maximum number of pages written to the output destination at the same time.
 */
const DEFAULT_MAX_CONCURRENT_WRITES = 32;

/**
 * Resolves the maximum number of pages written to the output destination at the same time.
 *
 * Reads the `GRAPHQL_MARKDOWN_MAX_CONCURRENT_WRITES` environment variable, trimming surrounding
 * whitespace. A positive integer is used as the limit. When the variable is unset, the default
 * of {@link DEFAULT_MAX_CONCURRENT_WRITES} applies. When it is set to any other value, a warning
 * is logged and the default is used instead.
 *
 * @param env - Environment variables to read from. Defaults to `process.env`.
 * @returns The maximum number of concurrent page writes.
 */
export const getMaxConcurrentWrites = (
  env: NodeJS.ProcessEnv = process.env,
): number => {
  const raw = env.GRAPHQL_MARKDOWN_MAX_CONCURRENT_WRITES;
  if (raw === undefined) {
    return DEFAULT_MAX_CONCURRENT_WRITES;
  }
  const value = raw.trim();
  if (/^\d+$/.test(value) && Number(value) > 0) {
    return Number(value);
  }
  log(
    `Ignoring GRAPHQL_MARKDOWN_MAX_CONCURRENT_WRITES="${value}": expected a positive integer, using ${DEFAULT_MAX_CONCURRENT_WRITES}.`,
    LogLevel.warn,
  );
  return DEFAULT_MAX_CONCURRENT_WRITES;
};

/**
 * Default natural sorting function for categories.
 * Sorts categories alphabetically using localeCompare.
 *
 * @param a - First category name
 * @param b - Second category name
 * @returns Comparison result for sorting
 */
const naturalSort: CategorySortFn = (a: string, b: string): number => {
  return a.localeCompare(b);
};

/**
 * Manages category positions for the sidebar.
 * Supports two modes:
 * 1. Pre-registration: categories are registered upfront, positions computed once
 * 2. On-demand: positions are computed as categories are encountered
 *
 */
class CategoryPositionManager {
  private readonly categories = new Set<string>();
  private readonly positionCache = new Map<string, number>();
  private positionsComputed: boolean = false;
  private readonly sortFn: CategorySortFn;
  private readonly basePosition: number;

  /**
   * Creates a new CategoryPositionManager.
   *
   * @param sortFn - Function to sort categories (defaults to natural/alphabetical)
   * @param basePosition - Starting position for categories (defaults to 1)
   */
  constructor(sortFn?: CategorySortFn | "natural", basePosition = 1) {
    this.sortFn = sortFn === "natural" || !sortFn ? naturalSort : sortFn;
    this.basePosition = basePosition;
  }

  /**
   * Pre-registers a batch of category names.
   * This should be called before rendering to ensure consistent positioning.
   *
   * @param categoryNames - Array of category names to register
   */
  registerCategories(categoryNames: string[]): void {
    for (const name of categoryNames) {
      this.categories.add(name);
    }
  }

  /**
   * Computes positions for all registered categories.
   * This is called either manually after registration or automatically on first getPosition call.
   */
  computePositions(): void {
    if (this.positionsComputed) {
      return;
    }

    const sorted = Array.from(this.categories).sort(this.sortFn);
    for (let index = 0; index < sorted.length; index++) {
      this.positionCache.set(sorted[index], this.basePosition + index);
    }

    this.positionsComputed = true;
  }

  /**
   * Gets the assigned position for a category.
   * If category positions haven't been computed yet, computes them first.
   *
   * @param category - The category name
   * @returns The position assigned to this category or basePosition if not found
   */
  getPosition(category: string): number {
    // Ensure positions are computed first (uses pre-registered categories)
    if (!this.positionsComputed) {
      this.computePositions();
    }

    // Return cached position or base position if not found
    // NOTE: We don't dynamically add categories here to avoid breaking
    // pre-computed positions. This ensures consistent positioning even if
    // getPosition is called for categories that weren't pre-registered.
    return this.positionCache.get(category) ?? this.basePosition;
  }

  /**
   * Finds the registered category a name stands for: the name itself, else the
   * first category sharing its slug.
   *
   * @param name - A category name, slugified or not
   * @returns The registered name, or `undefined` if none matches
   */
  find(name: string): string | undefined {
    if (this.categories.has(name)) {
      return name;
    }
    // Slugified twice: `A1` gives `a1`, which gives `a-1`
    const toForm = (category: string): string => {
      return slugify(slugify(category));
    };
    const form = toForm(name);
    return [...this.categories].find((category) => {
      return toForm(category) === form;
    });
  }

  /**
   * Check if a category was pre-registered without triggering recomputation.
   * Used to determine hierarchy level (root vs nested) without side effects.
   *
   * @param category - Category name to check
   * @returns true if category was pre-registered
   */
  isRegistered(category: string): boolean {
    return this.categories.has(category);
  }
}

/**
 * Reports errors thrown by event handlers.
 *
 * Handler errors are collected rather than thrown, so without this they are
 * dropped and the formatter's post-processing silently does nothing.
 *
 * @param eventName - Name of the emitted event
 * @param errors - Errors collected from the handlers
 */
export const logHandlerErrors = (eventName: string, errors: Error[]): void => {
  errors.forEach((error) => {
    log(`Error handler for ${eventName}: ${error.message}`, LogLevel.error);
  });
};

/**
 * The shared page-write pipeline: prettify (when enabled), then the optional
 * transform, then the adapter write.
 *
 * Type pages reach it through {@link Renderer.writeOutput} (which additionally
 * bounds concurrent writes); standalone pages generated outside the renderer,
 * such as the changelog page, call it directly. Every page therefore reaches
 * the destination through the same path, so a custom output adapter receives
 * identical, prettified content regardless of the page kind.
 *
 * @param outputAdapter - The resolved destination adapter
 * @param filePath - Absolute path of the page, rooted at `outputDir`
 * @param content - Rendered page content
 * @param prettify - Whether to format the content before writing
 * @param transform - Optional rewrite applied after prettifying, before the write
 */
export const writePageOutput = async (
  outputAdapter: OutputAdapter,
  filePath: string,
  content: string,
  prettify: boolean,
  transform?: (text: string) => string,
): Promise<void> => {
  const prettified = prettify
    ? ((await prettifyMarkdown(content)) ?? content)
    : content;
  const output = transform ? transform(prettified) : prettified;
  await outputAdapter.writeFile(filePath, output);
};

/**
 * Constructor options for {@link Renderer}, and input to {@link getRenderer}.
 */
export interface RendererOptions {
  /** The printer instance used to convert GraphQL types to markdown */
  printer: typeof IPrinter;
  /** Directory where documentation will be generated */
  outputDir: string;
  /** Base URL for the documentation */
  baseURL: string;
  /** Root for documentation links, forwarded to render hooks */
  linkRoot?: string;
  /** Optional grouping configuration for schema entities */
  group: Maybe<SchemaEntitiesGroupMap>;
  /** Whether to format the generated markdown */
  prettify: boolean;
  /** Additional documentation options */
  docOptions: Maybe<RendererDocOptions>;
  /** Optional MDX file extension to use */
  mdxExtension: string;
  /** Destination for generated pages; defaults to the local filesystem */
  outputAdapter?: OutputAdapter | null;
  /** Rewrites each type page after prettifying and before it is written */
  transformRenderedPage?: TransformRenderedPageHook;
}

/**
 * Core renderer class responsible for generating documentation files from GraphQL schema entities.
 * Handles the conversion of schema types to markdown/MDX documentation with proper organization.
 *
 * HIERARCHY LEVELS WHEN categorySort IS ENABLED:
 * - Level 0 (root): Query, Mutation, Subscription, Custom Groups → 01-Query, 02-Mutation, etc.
 * - Level 1 (under root): Specific types within each root → 01-Objects, 02-Enums, etc.
 *
 * Each level has its own CategoryPositionManager that restarts numbering at 1.
 * @example
 */
// Value export used only by unit tests for direct whitebox coverage; the type is used
// elsewhere via getRenderer()'s return type.
export class Renderer {
  readonly group: Maybe<SchemaEntitiesGroupMap>;
  readonly outputDir: string;
  readonly baseURL: string;
  readonly linkRoot?: string;
  readonly prettify: boolean;
  readonly options: Maybe<RendererDocOptions>;
  readonly mdxExtension: string;
  readonly outputAdapter: OutputAdapter;
  readonly transformRenderedPage?: TransformRenderedPageHook;
  // mdxModuleIndexFileSupport: boolean;
  private readonly printer: typeof IPrinter;
  private readonly rootLevelPositionManager: CategoryPositionManager;
  private readonly categoryPositionManager: CategoryPositionManager;
  private readonly knownDocPaths = new Set<string>();
  private readonly indexMetafiles = new Map<string, Promise<void>>();
  private readonly writeLimiter = createLimiter(getMaxConcurrentWrites());

  /**
   * Creates a new Renderer instance.
   *
   * @param options - Renderer construction options
   * @example
   */
  constructor({
    printer,
    outputDir,
    baseURL,
    linkRoot,
    group,
    prettify,
    docOptions,
    mdxExtension,
    outputAdapter = undefined,
    transformRenderedPage,
  }: RendererOptions) {
    this.printer = printer;

    this.group = group;
    this.outputDir = outputDir;
    this.baseURL = baseURL;
    if (linkRoot !== undefined) {
      this.linkRoot = linkRoot;
    }
    this.prettify = prettify;
    this.options = docOptions;
    this.mdxExtension = mdxExtension;
    this.outputAdapter = outputAdapter ?? fsOutputAdapter;
    if (transformRenderedPage !== undefined) {
      this.transformRenderedPage = transformRenderedPage;
    }

    // Initialize position managers for different hierarchy levels
    // rootLevelPositionManager: for root-level categories (Query, Mutation, Deprecated, etc.)
    this.rootLevelPositionManager = new CategoryPositionManager(
      docOptions?.categorySort,
      1, // Start from 1 at root level
    );

    // categoryPositionManager: for categories within each root type (e.g., under Query)
    this.categoryPositionManager = new CategoryPositionManager(
      docOptions?.categorySort,
      1, // Start from 1 for each root type
    );
  }

  /**
   * Generates an index metafile for a category directory if MDX support is available.
   * The metafile is generated once per directory per run; later calls for the same directory
   * wait for the first generation instead of repeating it.
   *
   * @param dirPath - The directory path where the index should be created
   * @param category - The category name
   * @param options - Configuration options for the index
   * @returns Promise that resolves when the index is generated
   *
   * @example
   * ```typescript
   * await renderer.generateIndexMetafile('docs/types', 'Types', {
   *   collapsible: true,
   *   collapsed: false
   * });
   * ```
   */
  async generateIndexMetafile(
    dirPath: string,
    category: string,
    options?: CategoryMetafileOptions,
  ): Promise<void> {
    // stored synchronously, before any await, so concurrent callers share the same promise
    const pending = this.indexMetafiles.get(dirPath);
    if (pending) {
      return pending;
    }
    const generation = this.emitIndexMetafile(dirPath, category, options);
    this.indexMetafiles.set(dirPath, generation);
    return generation;
  }

  /**
   * Resolves the folder name of a category requested by the printer when
   * building links, honouring the registered position prefixes. Also used for
   * the links of pages printed outside the renderer, such as the changelog
   * page: call {@link Renderer.preCollectCategories} first.
   *
   * @param categoryName - The raw or slugified category name
   * @param folder - Level of the folder. Without it the level is guessed from
   * the name, which cannot tell apart folders sharing a name
   * @returns The formatted category folder name
   */
  resolvePrintedCategoryFolder(
    categoryName: string,
    folder?: CategoryFolder,
  ): string {
    if (folder) {
      const { level, registeredName = categoryName } = folder;
      const manager = this.isRootLevel(level)
        ? this.rootLevelPositionManager
        : this.categoryPositionManager;
      const name = manager.find(registeredName);
      if (name === undefined) {
        return slugify(categoryName);
      }
      // A custom `api` folder keeps its name, ordered like the default one
      return this.formatFolderName(
        level === "api" ? categoryName : name,
        level,
        name,
      );
    }

    // Resolve root-level category names first. Group names can be stored in
    // their original case in pre-collected categories, while link generation
    // may provide slugified lowercase variants.
    const rootCategory = this.rootLevelPositionManager.isRegistered(
      categoryName,
    )
      ? categoryName
      : startCase(categoryName);

    if (this.rootLevelPositionManager.isRegistered(rootCategory)) {
      return this.formatCategoryFolderName(rootCategory, true);
    }

    // Nested categories can also be registered in either raw or start-cased
    // forms depending on hierarchy inputs.
    if (this.categoryPositionManager.isRegistered(categoryName)) {
      return this.formatCategoryFolderName(categoryName, false);
    }

    const nestedCategory = startCase(categoryName);
    if (this.categoryPositionManager.isRegistered(nestedCategory)) {
      return this.formatCategoryFolderName(nestedCategory, false);
    }

    // Unknown categories should not receive synthetic numeric prefixes.
    return slugify(categoryName);
  }

  /**
   * Generates the directory path and metafiles for a specific schema entity type.
   * Creates the appropriate directory structure based on configuration options.
   *
   * @param type - The schema entity type
   * @param name - The name of the schema entity
   * @param rootTypeName - The root type name this entity belongs to
   * @returns The generated directory path
   * @example
   */
  async generateCategoryMetafileType(
    type: unknown,
    name: string,
    rootTypeName: SchemaEntity,
  ): Promise<string> {
    let dirPath = this.outputDir;

    if (!isPath(dirPath)) {
      throw new Error("Output directory is empty or not specified");
    }

    if (isHierarchy(this.options, TypeHierarchy.FLAT)) {
      return dirPath;
    }

    // Deprecated gets highest priority - at ROOT level before even custom groups
    dirPath = await this.generateDeprecatedCategory(type, dirPath);

    // Custom groups come after deprecated but before hierarchy levels
    dirPath = await this.generateCustomGroupCategory(
      name,
      rootTypeName,
      dirPath,
    );

    const useApiGroup = this.getApiGroupOption();

    if (useApiGroup) {
      dirPath = await this.generateApiGroupCategory(type, useApiGroup, dirPath);
    }

    // Entity categories are:
    // - Root-level in entity hierarchy (only when no custom groups exist)
    // - Nested in API hierarchy
    // - Nested in entity hierarchy when custom groups exist
    const formattedRootTypeName = this.formatFolderName(
      rootTypeName,
      "category",
    );
    dirPath = join(dirPath, formattedRootTypeName);
    await this.generateIndexMetafile(dirPath, rootTypeName);

    return dirPath;
  }

  /**
   * Renders all types within a root type category (e.g., all Query types).
   *
   * @param rootTypeName - The name of the root type (e.g., "Query", "Mutation")
   * @param type - The type object containing all entities to render
   * @returns Array of rendered categories or undefined
   * @example
   */
  async renderRootTypes(
    rootTypeName: SchemaEntity,
    type: unknown,
  ): Promise<Maybe<Maybe<Category>[]>> {
    if (typeof type !== "object" || type === null) {
      return undefined;
    }

    const isFlat = isHierarchy(this.options, TypeHierarchy.FLAT);
    const isOperationRootType =
      rootTypeName === "queries" ||
      rootTypeName === "mutations" ||
      rootTypeName === "subscriptions";

    return Promise.all(
      Object.keys(type).map(async (name) => {
        return this.renderRootTypeItem(
          name,
          type,
          isFlat,
          isOperationRootType,
          rootTypeName,
        );
      }),
    );
  }

  /**
   * Renders documentation for a specific type entity and saves it to a file.
   *
   * @param dirPath - The directory path where the file should be saved
   * @param name - The name of the type entity
   * @param type - The type entity to render
   * @param operationNamespaceParts - The namespace parts for a namespaced operation
   * @param entity - The schema entity kind being rendered, e.g. `queries`
   * @returns The category information for the rendered entity or undefined
   * @example
   */
  async renderTypeEntities(
    dirPath: string,
    name: string,
    type: unknown,
    operationNamespaceParts?: string[],
    entity?: SchemaEntity,
  ): Promise<Maybe<Category>> {
    if (!isPath(dirPath)) {
      throw new Error("Output directory is empty or not specified");
    }

    const isFlat = isHierarchy(this.options, TypeHierarchy.FLAT);

    const fileName = getEntityFileName(name, isFlat ? entity : undefined);
    const filePath = join(
      normalize(dirPath),
      `${fileName}${this.mdxExtension}`,
    );

    const content = await this.printTypePage(
      fileName,
      name,
      type,
      operationNamespaceParts,
      entity,
    );
    if (content === undefined) {
      return undefined;
    }

    await this.writeOutput(filePath, content, this.getPageTransform(filePath));

    const category = getRenderedPageCategory(
      relative(this.outputDir, filePath),
      isFlat ? PAGE_REGEX_FLAT : PAGE_REGEX,
    );

    if (category === undefined) {
      log(
        `An error occurred while processing file ${filePath} for type "${type}"`,
        LogLevel.warn,
      );
      return undefined;
    }

    const { errors } = await getEvents().emitAsync(
      RenderTypeEntitiesEvents.AFTER_RENDER,
      new RenderTypeEntitiesEvent(
        this.getTypeEntitiesEventData(name, type, entity, filePath),
      ),
    );
    logHandlerErrors(RenderTypeEntitiesEvents.AFTER_RENDER, errors);

    return {
      category,
      filePath,
      name,
    };
  }

  /**
   * Pre-collects root-level generated document paths for flat hierarchy.
   *
   * @param rootTypes - Map of schema entity names to their generated types
   */
  preCollectGeneratedDocPaths(rootTypes: object): void {
    if (!isHierarchy(this.options, TypeHierarchy.FLAT)) {
      return;
    }

    for (const [entity, type] of Object.entries(rootTypes)) {
      if (typeof type !== "object" || type === null) {
        continue;
      }

      for (const name of Object.keys(type)) {
        this.knownDocPaths.add(`${entity}-${slugify(name)}`);
      }
    }
  }

  /**
   * Pre-collects all category names that will be generated during rendering.
   * This allows the position manager to assign consistent positions before
   * any files are written.
   *
   * HIERARCHY LEVELS:
   * - Root level: Query, Mutation, Subscription, Deprecated (when grouped), custom root groups
   * - Nested level: operations/types (API groups), custom groups under roots
   *
   * CRITICAL: Categories registered must match the NAMES USED BY THE PRINTER
   * when generating links. The printer uses plural forms from ROOT_TYPE_LOCALE:
   * "operations", "objects", "directives", "enums", "inputs", "interfaces",
   * "mutations", "queries", "scalars", "subscriptions", "unions"
   *
   * NOT the folder names: "operations", "types"
   *
   * @param rootTypeNames - Array of root type names from the schema
   */
  preCollectCategories(rootTypeNames: string[]): void {
    const rootCategories = new Set<string>();
    const nestedCategories = new Set<string>();

    // Skip if flat hierarchy
    if (isHierarchy(this.options, TypeHierarchy.FLAT)) {
      return;
    }

    // Determine if using API hierarchy
    const useApiGroup = this.getApiGroupOption();

    // Register custom groups at root level
    this.registerCustomGroups(rootCategories);

    // Register categories based on hierarchy type
    if (useApiGroup) {
      this.registerApiGroupCategories(
        rootCategories,
        nestedCategories,
        this.group !== undefined,
      );
    } else {
      this.registerEntityCategories(
        rootCategories,
        nestedCategories,
        rootTypeNames,
        this.group !== undefined,
      );
    }

    // Deprecated category - when grouped, it goes to root level
    if (this.options?.deprecated === "group") {
      rootCategories.add(DEPRECATED);
    }

    // Register collected categories with position managers
    this.registerCategoriesWithManagers(rootCategories, nestedCategories);
  }

  /**
   * Renders the homepage for the documentation from a template file.
   * Replaces placeholders in the template with actual values.
   *
   * @param homepageLocation - Path to the homepage template file
   * @returns Whether the homepage page was written
   * @example
   */
  async renderHomepage(
    homepageLocation: Maybe<string | symbol>,
  ): Promise<boolean> {
    if (
      typeof homepageLocation !== "string" &&
      homepageLocation !== ASSET_HOMEPAGE_LOCATION
    ) {
      return false;
    }

    if (!isPath(this.outputDir)) {
      throw new Error("Output directory is empty or not specified");
    }

    const homePage =
      homepageLocation === ASSET_HOMEPAGE_LOCATION
        ? DEFAULT_HOMEPAGE_FILENAME
        : basename(homepageLocation as string);
    const destLocation = join(this.outputDir, homePage);
    const slug = pathUrl.resolve("/", this.baseURL);

    try {
      // Read the template from its source location rather than copying it into
      // the output directory and reading it back: the round-trip wrote a file
      // only to overwrite it a moment later, and it forced the destination to
      // be readable, which a write-only output adapter is not.
      //
      // The built-in template is inlined, so the default path performs no
      // filesystem read at all. Only a caller-supplied `homepage` path does.
      const template =
        homepageLocation === ASSET_HOMEPAGE_LOCATION
          ? DEFAULT_HOMEPAGE_TEMPLATE
          : await readFile(homepageLocation as string);

      const data = template
        .toString()
        .replaceAll("##baseURL##", slug)
        .replaceAll("##generated-date-time##", new Date().toLocaleString());

      await this.writeOutput(destLocation, data);
      return true;
    } catch (error) {
      log(
        `An error occurred while processing the homepage ${String(homepageLocation)}: ${error}`,
        LogLevel.warn,
      );
      return false;
    }
  }

  /**
   * Generates the root-level `deprecated` category folder when deprecated
   * types are grouped and `type` is deprecated.
   *
   * @param type - The schema entity type
   * @param dirPath - The current directory path
   * @returns The directory path, extended with the deprecated folder if applicable
   */
  private async generateDeprecatedCategory(
    type: unknown,
    dirPath: string,
  ): Promise<string> {
    if (this.options?.deprecated !== "group" || !isDeprecated(type)) {
      return dirPath;
    }

    const deprecatedDirPath = join(
      dirPath,
      this.formatFolderName(DEPRECATED, "deprecated"),
    );
    await this.generateIndexMetafile(deprecatedDirPath, DEPRECATED, {
      sidebarPosition: SidebarPosition.LAST,
      styleClass: CATEGORY_STYLE_CLASS.DEPRECATED,
    });
    return deprecatedDirPath;
  }

  /**
   * Generates the root-level custom group category folder when the entity
   * is assigned to a group.
   *
   * @param name - The name of the schema entity
   * @param rootTypeName - The root type name this entity belongs to
   * @param dirPath - The current directory path
   * @returns The directory path, extended with the group folder if applicable
   */
  private async generateCustomGroupCategory(
    name: string,
    rootTypeName: SchemaEntity,
    dirPath: string,
  ): Promise<string> {
    if (
      !this.group ||
      !(rootTypeName in this.group) ||
      !(name in this.group[rootTypeName]!)
    ) {
      return dirPath;
    }

    const rootGroup = this.group[rootTypeName]![name] ?? "";
    // Custom groups are always at ROOT level (they come after deprecated in hierarchy priority)
    const groupDirPath = join(
      dirPath,
      this.formatFolderName(rootGroup, "group"),
    );
    await this.generateIndexMetafile(groupDirPath, rootGroup);
    return groupDirPath;
  }

  /**
   * Generates the API group category folder (operations or types).
   *
   * @param type - The schema entity type
   * @param useApiGroup - The API group option resolved from the hierarchy
   * @param dirPath - The current directory path
   * @returns The directory path extended with the API group folder
   */
  private async generateApiGroupCategory(
    type: unknown,
    useApiGroup: Parameters<typeof getApiGroupFolder>[1],
    dirPath: string,
  ): Promise<string> {
    const typeCat = getApiGroupFolder(type, useApiGroup);
    const apiDirPath = join(
      dirPath,
      // Ordered like the default folder, so custom names keep the order
      this.formatFolderName(typeCat, "api", getApiGroupFolder(type)),
    );
    await this.generateIndexMetafile(apiDirPath, typeCat, {
      collapsible: false,
      collapsed: false,
      styleClass: CATEGORY_STYLE_CLASS.API,
    });
    return apiDirPath;
  }

  /**
   * Prints a type page, logging a warning and returning `undefined` when the
   * printer fails or produces no content.
   *
   * @param fileName - The page file name, without extension
   * @param name - The name of the type entity
   * @param type - The type entity to print
   * @param operationNamespaceParts - The namespace parts for a namespaced operation
   * @param entity - The schema entity kind being rendered
   * @returns The printed content, or `undefined` if nothing was generated
   */
  private async printTypePage(
    fileName: string,
    name: string,
    type: unknown,
    operationNamespaceParts?: string[],
    entity?: SchemaEntity,
  ): Promise<MDXString | undefined> {
    try {
      const printOptions = {
        ...this.options,
        formatCategoryFolderName: (
          categoryName: string,
          folder?: CategoryFolder,
        ): string => {
          return this.resolvePrintedCategoryFolder(categoryName, folder);
        },
        ...(operationNamespaceParts === undefined
          ? {}
          : { operationNamespaceParts }),
        ...(entity === undefined ? {} : { entity }),
      };
      const content = await this.printer.printType(
        fileName,
        type,
        printOptions,
      );
      if (typeof content !== "string" || content === "") {
        log(
          `No content generated for "${name}" - printType returned empty`,
          LogLevel.warn,
        );
        return undefined;
      }
      return content;
    } catch (error) {
      log(
        `An error occurred while processing "${name}": ${error instanceof Error ? error.message : String(error)}`,
        LogLevel.warn,
      );
      return undefined;
    }
  }

  /**
   * Builds the optional rewrite applied to a rendered page before it is written.
   *
   * @param filePath - Absolute path of the page
   * @returns The page transform bound to `filePath`, or `undefined` when none is configured
   */
  private getPageTransform(
    filePath: string,
  ): ((text: string) => string) | undefined {
    const transform = this.transformRenderedPage;
    if (!transform) {
      return undefined;
    }
    return (text: string): string => {
      return transform(text, {
        filePath,
        outputDir: this.outputDir,
        baseURL: this.baseURL,
        ...(this.linkRoot !== undefined && { linkRoot: this.linkRoot }),
        knownDocPaths: this.knownDocPaths,
      });
    };
  }

  /**
   * Emits the BEFORE_GENERATE and AFTER_GENERATE events for an index metafile.
   *
   * @param dirPath - The directory path where the index should be created
   * @param category - The category name
   * @param options - Configuration options for the index
   * @returns Promise that resolves when both events have been handled
   */
  private async emitIndexMetafile(
    dirPath: string,
    category: string,
    options?: CategoryMetafileOptions,
  ): Promise<void> {
    const defaultOptions: CategoryMetafileOptions = {
      collapsible: true,
      collapsed: true,
    };
    const finalOptions = options ?? defaultOptions;

    const sidebarPosition =
      finalOptions.sidebarPosition ??
      this.categoryPositionManager.getPosition(category);

    const events = getEvents();
    const event = new GenerateIndexMetafileEvent({
      dirPath,
      category,
      outputAdapter: this.outputAdapter,
      options: {
        ...finalOptions,
        sidebarPosition,
        index: this.options?.index,
      },
    });
    // emitAsync resolves to an EmitResult, never an array: the previous
    // Array.isArray() guard was always false, so handler errors went unreported
    const { errors } = await events.emitAsync(
      GenerateIndexMetafileEvents.BEFORE_GENERATE,
      event,
    );
    logHandlerErrors(GenerateIndexMetafileEvents.BEFORE_GENERATE, errors);

    const { errors: afterErrors } = await events.emitAsync(
      GenerateIndexMetafileEvents.AFTER_GENERATE,
      new GenerateIndexMetafileEvent({
        dirPath,
        category,
        outputAdapter: this.outputAdapter,
      }),
    );
    logHandlerErrors(GenerateIndexMetafileEvents.AFTER_GENERATE, afterErrors);
  }

  /**
   * Splits a namespaced operation name (`admin.users`) into its page name and
   * namespace parts. The namespace stays in the page name under flat hierarchy.
   */
  private splitOperationName(
    name: string,
    isFlat: boolean,
    isOperationRootType: boolean,
  ): { entityName: string; operationNamespaceParts?: string[] } {
    const namespaceParts = isOperationRootType
      ? name.split(".").filter(Boolean)
      : [];
    if (!name.includes(".") || namespaceParts.length < 2) {
      return { entityName: name };
    }
    return {
      entityName: isFlat ? name : (namespaceParts.at(-1) ?? name),
      operationNamespaceParts: namespaceParts.slice(0, -1),
    };
  }

  /**
   * Handles rendering of a single root type entry.
   * Extracted from `renderRootTypes` for clarity.
   */
  private async renderRootTypeItem(
    name: string,
    type: unknown,
    isFlat: boolean,
    isOperationRootType: boolean,
    rootTypeName: SchemaEntity,
  ): Promise<Maybe<Category>> {
    let dirPath = this.outputDir;
    const { entityName, operationNamespaceParts } = this.splitOperationName(
      name,
      isFlat,
      isOperationRootType,
    );

    // Before any folder or metafile is written, so a skipped page leaves nothing behind.
    if (
      await this.isPagePrevented(
        entityName,
        this.getTypeEntitiesEventData(
          entityName,
          (type as Record<string, unknown>)[name],
          rootTypeName,
        ),
      )
    ) {
      return undefined;
    }

    if (!isFlat) {
      dirPath = await this.generateCategoryMetafileType(
        (type as Record<string, unknown>)[name],
        name,
        rootTypeName,
      );

      if (operationNamespaceParts && operationNamespaceParts.length > 0) {
        // Sequential on purpose: write each parent namespace index before its
        // child, so output adapters and event handlers see folders in order.
        for (const namespace of operationNamespaceParts) {
          dirPath = join(dirPath, slugify(namespace));
          await this.generateIndexMetafile(dirPath, namespace); // NOSONAR: S9382
        }
      }
    }

    return this.renderTypeEntities(
      dirPath,
      entityName,
      (type as Record<string, unknown>)[name],
      operationNamespaceParts,
      rootTypeName,
    );
  }

  /**
   * Builds the data shared by the before/after render events of a page.
   * The `filePath` is only known, and set, for the after event.
   */
  private getTypeEntitiesEventData(
    name: string,
    type: unknown,
    entity?: SchemaEntity,
    filePath?: string,
  ): ConstructorParameters<typeof RenderTypeEntitiesEvent>[0] {
    return {
      baseURL: this.baseURL,
      ...(this.linkRoot !== undefined && { linkRoot: this.linkRoot }),
      name,
      ...(filePath !== undefined && { filePath }),
      outputDir: this.outputDir,
      outputAdapter: this.outputAdapter,
      knownDocPaths: this.knownDocPaths,
      type,
      ...(entity && { entity }),
    };
  }

  /**
   * Emits the before-render event and tells whether a handler skipped the page.
   */
  private async isPagePrevented(
    name: string,
    eventData: ConstructorParameters<typeof RenderTypeEntitiesEvent>[0],
  ): Promise<boolean> {
    const { errors, defaultPrevented } = await getEvents().emitAsync(
      RenderTypeEntitiesEvents.BEFORE_RENDER,
      new RenderTypeEntitiesEvent(eventData, { cancellable: true }),
    );
    logHandlerErrors(RenderTypeEntitiesEvents.BEFORE_RENDER, errors);
    if (defaultPrevented) {
      log(
        `Skipping "${name}" - ${RenderTypeEntitiesEvents.BEFORE_RENDER} handler prevented the page`,
        LogLevel.info,
      );
    }
    return defaultPrevented;
  }

  /**
   * Registers custom group names from the current group configuration.
   * Custom groups are always registered at the ROOT level.
   *
   * @param rootCategories - Set to add custom group names to
   */
  private registerCustomGroups(rootCategories: Set<string>): void {
    if (!this.group) {
      return;
    }

    for (const rootTypeName in this.group) {
      for (const name in this.group[rootTypeName as SchemaEntity]) {
        const groupName = this.group[rootTypeName as SchemaEntity]![name];
        if (groupName) {
          rootCategories.add(groupName);
        }
      }
    }
  }

  /**
   * Registers API group categories (operations/types) based on hierarchy and group configuration.
   *
   * @param rootCategories - Set to add root-level categories
   * @param nestedCategories - Set to add nested-level categories
   * @param hasCustomGroups - Whether custom groups are configured
   */
  private registerApiGroupCategories(
    rootCategories: Set<string>,
    nestedCategories: Set<string>,
    hasCustomGroups: boolean,
  ): void {
    if (hasCustomGroups) {
      // Custom groups exist: operations/types are nested
      nestedCategories.add(API_GROUPS.operations);
      nestedCategories.add(API_GROUPS.types);
    } else {
      // No custom groups: operations/types are at ROOT level
      rootCategories.add(API_GROUPS.operations);
      rootCategories.add(API_GROUPS.types);
    }

    // Entity categories for API group - plural forms from ROOT_TYPE_LOCALE
    const entityCategoryNames = [
      "directives",
      "enums",
      "inputs",
      "interfaces",
      "mutations",
      "objects",
      "queries",
      "scalars",
      "subscriptions",
      "unions",
    ];
    for (const categoryName of entityCategoryNames) {
      nestedCategories.add(categoryName);
    }
  }

  /**
   * Registers entity hierarchy categories based on configuration.
   *
   * @param rootCategories - Set to add root-level categories
   * @param nestedCategories - Set to add nested-level categories
   * @param rootTypeNames - Array of root type names from schema
   * @param hasCustomGroups - Whether custom groups are configured
   */
  private registerEntityCategories(
    rootCategories: Set<string>,
    nestedCategories: Set<string>,
    rootTypeNames: string[],
    hasCustomGroups: boolean,
  ): void {
    for (const name of rootTypeNames) {
      if (hasCustomGroups) {
        // If custom groups exist, entity names go nested under them
        nestedCategories.add(name);
      } else {
        // If no custom groups, entity names are at root
        rootCategories.add(name);
      }
    }
  }

  /**
   * Registers collected categories with appropriate position managers.
   * Handles both hierarchical numbering (when categorySort is enabled) and traditional modes.
   *
   * @param rootCategories - Set of root-level categories
   * @param nestedCategories - Set of nested-level categories
   */
  private registerCategoriesWithManagers(
    rootCategories: Set<string>,
    nestedCategories: Set<string>,
  ): void {
    const hasCategorySort = this.options?.categorySort !== undefined;

    if (hasCategorySort) {
      // Register with hierarchical numbering when categorySort is enabled
      this.rootLevelPositionManager.registerCategories(
        Array.from(rootCategories),
      );
      this.rootLevelPositionManager.computePositions();

      this.categoryPositionManager.registerCategories(
        Array.from(nestedCategories),
      );
      this.categoryPositionManager.computePositions();
    } else {
      // Traditional separate handling when categorySort is not defined
      this.rootLevelPositionManager.registerCategories(
        Array.from(rootCategories),
      );
      this.rootLevelPositionManager.computePositions();

      if (nestedCategories.size > 0) {
        this.categoryPositionManager.registerCategories(
          Array.from(nestedCategories),
        );
        this.categoryPositionManager.computePositions();
      }
    }
  }

  /**
   * Gets the `api` hierarchy option: the custom folder names or `true` when
   * pages are written in `api` folders, falsy otherwise.
   *
   * @returns The option resolved from the hierarchy
   */
  private getApiGroupOption(): Parameters<typeof getApiGroupFolder>[1] {
    return isHierarchy(this.options, TypeHierarchy.API)
      ? this.options.hierarchy[TypeHierarchy.API]
      : !isHierarchy(this.options, TypeHierarchy.ENTITY);
  }

  /**
   * Tells whether the folders of a level are numbered with the root folders.
   * Groups and deprecated are always at the root; `api` folders and entity
   * folders are only when no other folder contains them.
   *
   * @param level - Level of the folder
   * @returns `true` for root folders
   */
  private isRootLevel(level: CategoryFolderLevel): boolean {
    switch (level) {
      case "api":
        return !this.group;
      case "category":
        return !this.getApiGroupOption() && !this.group;
      default:
        return true;
    }
  }

  /**
   * Formats the folder name of a level, for both written folders and links.
   *
   * @param categoryName - The name of the folder
   * @param level - Level of the folder
   * @param positionKey - Registered name giving the order number, when it is not `categoryName`
   * @returns The formatted folder name
   */
  private formatFolderName(
    categoryName: string,
    level: CategoryFolderLevel,
    positionKey?: string,
  ): string {
    return this.formatCategoryFolderName(
      categoryName,
      this.isRootLevel(level),
      positionKey,
    );
  }

  /**
   * Formats a category folder name, optionally prefixing with an order number.
   *
   * Supports hierarchical numbering:
   * - Root level items (Query, Mutation, etc.) use rootLevelPositionManager
   * - Nested items (groups, types within roots) use categoryPositionManager
   *
   * @param categoryName - The category name to format
   * @param isRootLevel - Whether this category is at the root level (default: false for nested)
   * @param positionKey - Registered name giving the order number, when it is not `categoryName`
   * @returns The formatted folder name (e.g., "01-objects" if prefix is enabled)
   * @private
   */
  private formatCategoryFolderName(
    categoryName: string,
    isRootLevel: boolean = false,
    positionKey: string = categoryName,
  ): string {
    const hasCategorySort = this.options?.categorySort !== undefined;

    if (!hasCategorySort) {
      return slugify(categoryName);
    }

    try {
      // Choose the appropriate position manager based on hierarchy level
      const manager = isRootLevel
        ? this.rootLevelPositionManager
        : this.categoryPositionManager;

      const position = manager.getPosition(positionKey);

      if (!position) {
        return slugify(categoryName);
      }

      const paddedPosition = String(position).padStart(2, "0");
      const slugifiedName = slugify(categoryName);
      const result = `${paddedPosition}-${slugifiedName}`;

      return result;
    } catch {
      return slugify(categoryName);
    }
  }

  /**
   * Sends a generated page to the configured output destination.
   *
   * Prettifying happens here rather than in the destination so every adapter
   * receives identical content, and a custom adapter cannot accidentally skip
   * the `pretty` option. At most `getMaxConcurrentWrites()` writes are in flight
   * at once, so large schemas do not open thousands of files or requests.
   *
   * @param filePath - Absolute path of the page, rooted at `outputDir`
   * @param content - Rendered page content
   * @param transform - Optional rewrite applied after prettifying, before the write
   */
  private async writeOutput(
    filePath: string,
    content: string,
    transform?: (text: string) => string,
  ): Promise<void> {
    return this.writeLimiter(async () => {
      await writePageOutput(
        this.outputAdapter,
        filePath,
        content,
        this.prettify,
        transform,
      );
    });
  }
}

/**
 * Factory function to create and initialize a Renderer instance.
 * Creates the output directory and returns a configured renderer.
 *
 * @param options - Renderer construction options
 * @returns A configured Renderer instance
 *
 * @example
 * ```typescript
 * const renderer = await getRenderer({
 *   printer: myPrinter,
 *   outputDir: './docs',
 *   baseURL: '/api',
 *   group: groupConfig,
 *   prettify: true,
 *   docOptions: { force: true, index: true },
 *   mdxExtension: '.mdx',
 * });
 * ```
 */
export const getRenderer = async ({
  printer,
  outputDir,
  baseURL,
  linkRoot,
  group,
  prettify,
  docOptions,
  mdxExtension,
  outputAdapter = undefined,
  transformRenderedPage,
}: RendererOptions): Promise<InstanceType<typeof Renderer>> => {
  const adapter = outputAdapter ?? fsOutputAdapter;
  // Optional on the interface: a destination with no directory concept (an
  // object store, a CMS collection) has nothing to prepare.
  await adapter.ensureDir?.(outputDir, { forceEmpty: docOptions?.force });
  return new Renderer({
    printer,
    outputDir,
    baseURL,
    ...(linkRoot !== undefined && { linkRoot }),
    group,
    prettify,
    docOptions,
    mdxExtension,
    outputAdapter: adapter,
    ...(transformRenderedPage !== undefined && { transformRenderedPage }),
  });
};
