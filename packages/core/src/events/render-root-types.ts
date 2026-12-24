/**
 * Render root types event class.
 *
 * @packageDocumentation
 */

import type {
  RenderRootTypesEvent as IRenderRootTypesEvent,
  RenderRootTypesEventData,
} from "@graphql-markdown/types";
import type { CancellableEventOptions } from "@graphql-markdown/utils";
import { DataEvent } from "@graphql-markdown/utils";

/**
 * Event emitted before/after rendering root types.
 *
 * @category Events
 */
export class RenderRootTypesEvent
  extends DataEvent<RenderRootTypesEventData>
  implements IRenderRootTypesEvent
{
  constructor(
    data: RenderRootTypesEventData,
    options?: CancellableEventOptions,
  ) {
    super(data, options);
  }
}
