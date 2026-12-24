/**
 * Render type entities event class.
 *
 * @packageDocumentation
 */

import type {
  RenderTypeEntitiesEvent as IRenderTypeEntitiesEvent,
  RenderTypeEntitiesEventData,
} from "@graphql-markdown/types";
import type { CancellableEventOptions } from "@graphql-markdown/utils";
import { DataEvent } from "@graphql-markdown/utils";

/**
 * Event emitted before/after rendering type entities.
 *
 * @category Events
 */
export class RenderTypeEntitiesEvent
  extends DataEvent<RenderTypeEntitiesEventData>
  implements IRenderTypeEntitiesEvent
{
  constructor(
    data: RenderTypeEntitiesEventData,
    options?: CancellableEventOptions,
  ) {
    super(data, options);
  }
}
