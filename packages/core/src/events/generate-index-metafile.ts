/**
 * Generate index metafile event class.
 *
 * @packageDocumentation
 */

import type {
  GenerateIndexMetafileEvent as IGenerateIndexMetafileEvent,
  GenerateIndexMetafileEventData,
} from "@graphql-markdown/types";
import type { CancellableEventOptions } from "@graphql-markdown/utils";
import { DataEvent } from "@graphql-markdown/utils";

/**
 * Event emitted before/after generating index metafile.
 *
 * @category Events
 */
export class GenerateIndexMetafileEvent
  extends DataEvent<GenerateIndexMetafileEventData>
  implements IGenerateIndexMetafileEvent
{
  constructor(
    data: GenerateIndexMetafileEventData,
    options?: CancellableEventOptions,
  ) {
    super(data, options);
  }
}
