/**
 * Render homepage event class.
 *
 * @packageDocumentation
 */

import type {
  RenderHomepageEvent as IRenderHomepageEvent,
  RenderHomepageEventData,
} from "@graphql-markdown/types";
import type { CancellableEventOptions } from "@graphql-markdown/utils";
import { DataEvent } from "@graphql-markdown/utils";

/**
 * Event emitted before/after rendering homepage.
 *
 * @category Events
 */
export class RenderHomepageEvent
  extends DataEvent<RenderHomepageEventData>
  implements IRenderHomepageEvent
{
  constructor(
    data: RenderHomepageEventData,
    options?: CancellableEventOptions,
  ) {
    super(data, options);
  }
}
