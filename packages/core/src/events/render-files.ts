/**
 * Render files event class.
 *
 * @packageDocumentation
 */

import type { OutputAdapter } from "@graphql-markdown/types";
import type { CancellableEventOptions } from "@graphql-markdown/utils";
import { DataEvent } from "@graphql-markdown/utils";

/**
 * Event emitted after all output files (entities + homepage) have been written.
 *
 * @category Events
 */
export class RenderFilesEvent extends DataEvent<{
  baseURL: string;
  outputDir: string;
  rootDir: string;
  pages: unknown;
  /** File name of the changelog page at the output root, when one was written. */
  changelogPage?: string;
  /** Destination the pages were written to; use it for any summary file. */
  outputAdapter?: OutputAdapter;
}> {
  constructor(
    data: {
      baseURL: string;
      outputDir: string;
      rootDir: string;
      pages: unknown;
      changelogPage?: string;
      outputAdapter?: OutputAdapter;
    },
    options?: CancellableEventOptions,
  ) {
    super(data, options);
  }
}
