/**
 * Config build event class.
 *
 * @packageDocumentation
 */

import type {
  ConfigBuildEvent as IConfigBuildEvent,
  ConfigBuildEventData,
} from "@graphql-markdown/types";
import type { CancellableEventOptions } from "@graphql-markdown/utils";
import { DataEvent } from "@graphql-markdown/utils";

/**
 * Event emitted after the final configuration has been resolved.
 *
 * @category Events
 */
export class ConfigBuildEvent
  extends DataEvent<ConfigBuildEventData>
  implements IConfigBuildEvent
{
  constructor(data: ConfigBuildEventData, options?: CancellableEventOptions) {
    super(data, options);
  }
}
