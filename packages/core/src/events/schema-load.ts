/**
 * Schema loading event class.
 *
 * @packageDocumentation
 */

import type {
  SchemaEvent as ISchemaEvent,
  SchemaEventData,
} from "@graphql-markdown/types";
import type { CancellableEventOptions } from "@graphql-markdown/utils";
import { DataEvent } from "@graphql-markdown/utils";

/**
 * Event emitted before/after loading a GraphQL schema.
 *
 * @category Events
 */
export class SchemaEvent
  extends DataEvent<SchemaEventData>
  implements ISchemaEvent
{
  constructor(data: SchemaEventData, options?: CancellableEventOptions) {
    super(data, options);
  }
}
