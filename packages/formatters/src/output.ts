/**
 * Output helpers for formatter lifecycle hooks.
 *
 * Hooks post-process pages the renderer has already written, so they must go
 * through the same destination the renderer used. Reaching for the filesystem
 * directly works only as long as the default adapter is in play, and silently
 * misses every page when the output is redirected elsewhere.
 *
 * @packageDocumentation
 */

import { join } from "node:path";

import { log, LogLevel } from "@graphql-markdown/logger";
import type {
  Formatter,
  GenerateIndexMetafileEventData,
  GenerateIndexMetafileHook,
  Maybe,
  MDXSupportType,
  OutputAdapter,
  RenderTypeEntitiesHook,
  TransformRenderedPageHook,
} from "@graphql-markdown/types";
import {
  FRONT_MATTER_DELIMITER,
  MARKDOWN_EOL,
  fsOutputAdapter,
  startCase,
  toRelativeGeneratedDocLink,
} from "@graphql-markdown/utils";

/**
 * A preset formatter that also rewrites its pages: `createMDXFormatter()`
 * returns the preset's `transformRenderedPage`, so a custom formatter
 * spreading it keeps the rewriting.
 */
export type RewritingFormatter = Formatter &
  Pick<MDXSupportType, "transformRenderedPage">;

/**
 * Resolves the destination a hook must use, falling back to the filesystem.
 *
 * @param outputAdapter - Adapter carried by the hook event, if any
 * @returns The adapter to read from and write to
 */
const getOutputAdapter = (
  outputAdapter: Maybe<OutputAdapter>,
): OutputAdapter => {
  return outputAdapter ?? fsOutputAdapter;
};

/**
 * Reads a file the formatter maintains itself, where absence is expected.
 *
 * A navigation or metadata file legitimately does not exist until the formatter
 * creates it on the first page of a directory.
 *
 * @param filePath - Path of the file to read
 * @param outputAdapter - Adapter carried by the hook event, if any
 * @returns The file content, or `undefined` when there is none
 */
export const readOptionalOutput = async (
  filePath: string,
  outputAdapter: Maybe<OutputAdapter>,
): Promise<string | undefined> => {
  return getOutputAdapter(outputAdapter).readFile(filePath);
};

/**
 * Writes a file through the output destination, creating its directory first.
 *
 * @param filePath - Path of the file to write
 * @param content - File content
 * @param outputAdapter - Adapter carried by the hook event, if any
 */
export const writeOutput = async (
  filePath: string,
  content: string,
  outputAdapter: Maybe<OutputAdapter>,
  dirPath?: string,
): Promise<void> => {
  const adapter = getOutputAdapter(outputAdapter);

  if (typeof dirPath === "string") {
    await adapter.ensureDir?.(dirPath);
  }

  await adapter.writeFile(filePath, content);
};

/**
 * Creates a writer for a section `_index.md` file.
 *
 * The file has YAML front matter: a `title` line holding the start-cased
 * category, followed by the lines returned from `frontMatter`, then a matching
 * `# title` heading.
 *
 * @param fileName - Name of the index file written in the section directory
 * @param frontMatter - Returns the front matter lines placed after the `title` line
 * @returns A function writing the index file of the given directory
 */
export const createSectionIndexWriter = (
  fileName: string,
  frontMatter: (label: string) => string[],
): ((
  section: Pick<
    GenerateIndexMetafileEventData,
    "category" | "dirPath" | "outputAdapter"
  >,
) => Promise<void>) => {
  return async ({ dirPath, category, outputAdapter }): Promise<void> => {
    const filePath = join(dirPath, fileName);
    const label = startCase(category);
    const lines = [
      FRONT_MATTER_DELIMITER,
      `title: "${label}"`,
      ...frontMatter(label),
      FRONT_MATTER_DELIMITER,
    ];
    const content = `${lines.join(MARKDOWN_EOL)}${MARKDOWN_EOL}${MARKDOWN_EOL}# ${label}${MARKDOWN_EOL}${MARKDOWN_EOL}`;

    await writeOutput(filePath, content, outputAdapter, dirPath);
  };
};

/**
 * Creates a lifecycle hook that writes a section `_index.md` file on every run.
 *
 * @param fileName - Name of the index file written in each section directory
 * @param frontMatter - Returns the front matter lines placed after the `title` line
 * @returns A {@link GenerateIndexMetafileHook} implementation
 * @see {@link createSectionIndexWriter} for the file content
 */
export const createSectionIndexHook = (
  fileName: string,
  frontMatter: (label: string) => string[],
): GenerateIndexMetafileHook => {
  const writeSectionIndex = createSectionIndexWriter(fileName, frontMatter);

  return async (event): Promise<void> => {
    await writeSectionIndex(event.data);
  };
};

/**
 * Creates a rewriter turning absolute generated doc links into page-relative ones.
 *
 * @param extension - Page extension to resolve targets with (defaults to `.md`)
 * @returns A rewrite function usable with a `transformRenderedPage` hook
 */
export const createInternalLinksRewriter = (
  extension?: string,
): ((
  content: string,
  filePath: string,
  outputDir: string,
  baseURL: string,
  linkRoot?: string,
  knownDocPaths?: ReadonlySet<string>,
) => string) => {
  return (content, filePath, outputDir, baseURL, linkRoot, knownDocPaths) => {
    return content.replaceAll(
      /\]\((\/[^)\s#\]]+)(#[^)\s\]]+)?\)/g,
      (_match, urlPath, hash = "") => {
        const relativePath = toRelativeGeneratedDocLink({
          baseURL,
          currentFilePath: filePath,
          ...(extension !== undefined && { extension }),
          ...(linkRoot !== undefined && { linkRoot }),
          knownDocPaths,
          outputDir,
          targetUrlPath: urlPath,
        });

        const target = relativePath ?? urlPath;
        return `](${target}${hash})`;
      },
    );
  };
};

/**
 * Property key set on a deprecated `afterRenderTypeEntitiesHook` alias, holding
 * the `transformRenderedPage` function it wraps.
 *
 * Core reads the same literal to avoid running the transform twice when a
 * module exports both. Core does not import it from here, so keep the two in sync.
 */
const DEPRECATED_ALIAS_OF = "transformRenderedPageAlias";

/**
 * Presets a deprecation warning has already been logged for, so the warning
 * appears once per process rather than once per page.
 */
const warnedAliasPresets = new Set<string>();

/**
 * Builds the deprecated `afterRenderTypeEntitiesHook` of a preset from its
 * `transformRenderedPage`.
 *
 * Before `transformRenderedPage` existed, presets rewrote pages after they were
 * written, through this hook. The alias keeps formatters re-exporting that hook
 * working: it reads the written page, applies the transform and writes the
 * result back when it changed.
 *
 * @param preset - Preset name, used in the deprecation warning
 * @param transform - The preset's `transformRenderedPage`
 * @returns A hook carrying {@link DEPRECATED_ALIAS_OF} set to `transform`
 */
export const createDeprecatedRenderHook = (
  preset: string,
  transform: TransformRenderedPageHook,
): RenderTypeEntitiesHook => {
  const hook: RenderTypeEntitiesHook = async (event) => {
    if (!warnedAliasPresets.has(preset)) {
      warnedAliasPresets.add(preset);
      log(
        `"afterRenderTypeEntitiesHook" from "@graphql-markdown/formatters/${preset}" is deprecated and will be removed in a future version. Use "transformRenderedPage" instead.`,
        LogLevel.warn,
      );
    }

    const {
      baseURL,
      filePath,
      knownDocPaths,
      linkRoot,
      outputAdapter,
      outputDir,
    } = event.data;

    // Only the after-render event carries the path of a written page.
    if (filePath === undefined) {
      return;
    }

    const content = await getOutputAdapter(outputAdapter).readFile(filePath);

    if (typeof content !== "string") {
      return;
    }

    const rewritten = transform(content, {
      filePath,
      outputDir,
      baseURL,
      ...(linkRoot !== undefined && { linkRoot }),
      ...(knownDocPaths !== undefined && { knownDocPaths }),
    });

    if (rewritten !== content) {
      await writeOutput(filePath, rewritten, outputAdapter);
    }
  };

  return Object.assign(hook, { [DEPRECATED_ALIAS_OF]: transform });
};
