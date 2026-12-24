/**
 * Render files event class.
 *
 * @packageDocumentation
 */

import type {
  RenderFilesEvent as IRenderFilesEvent,
  RenderFilesEventData,
} from "@graphql-markdown/types";
import type { CancellableEventOptions } from "@graphql-markdown/utils";
import { DataEvent } from "@graphql-markdown/utils";

/**
 * Event emitted after all output files (entities + homepage) have been written.
 *
 * @category Events
 */
export class RenderFilesEvent
  extends DataEvent<RenderFilesEventData>
  implements IRenderFilesEvent
{
  constructor(data: RenderFilesEventData, options?: CancellableEventOptions) {
    super(data, options);
  }
}
