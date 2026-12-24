/**
 * Diff checking event class.
 *
 * @packageDocumentation
 */

import type {
  DiffCheckEvent as IDiffCheckEvent,
  DiffCheckEventData,
} from "@graphql-markdown/types";
import type { CancellableEventOptions } from "@graphql-markdown/utils";
import { DataOutputEvent } from "@graphql-markdown/utils";

// L8: the data payload type is declared once, in @graphql-markdown/types,
// and imported here instead of being redeclared.
export type { DiffCheckEventData } from "@graphql-markdown/types";

/**
 * Event emitted before/after checking schema differences.
 *
 * The mutable `output` field holds the decision whether documentation output
 * should be generated (initially the result of the change check). An
 * `afterCheckDiffHook` handler may set `event.output = false` to skip
 * generation, or `true` to force it.
 *
 * @remarks
 * - **AFTER_CHECK**: `output` is mutable and authoritative. When multiple
 *   hooks handle the same event, **last writer wins**: each handler receives
 *   the event with the value left by the previous handler, and the final
 *   value after all handlers have run is the one acted on. Setting
 *   `event.output = false` vetoes generation even when the output directory
 *   is empty — and even when the diff itself reported no changes: the veto
 *   is detected from the hook *writing* `output`, not from a value change
 *   (L3), so writing `false` on an already-`false` decision still vetoes.
 *   By default the veto skips only type page generation: the changelog page
 *   is still written (it has its own notion of change). A hook handler may
 *   set `event.data.skipChangelogOnVeto = true` to make the changelog page
 *   respect the veto too, skipping both the changelog page and the type
 *   pages (tech lead decision 2C).
 * - **BEFORE_CHECK**: `output` is read-only in practice. It defaults to
 *   `true` and any value a hook assigns is discarded — the decision is
 *   carried by a fresh event constructed for AFTER_CHECK. Hooks should not
 *   rely on mutating `output` on the BEFORE_CHECK event.
 *
 * @category Events
 */
export class DiffCheckEvent
  extends DataOutputEvent<DiffCheckEventData, boolean>
  implements IDiffCheckEvent
{
  /**
   * @param data - The payload of the event.
   * @param output - Whether documentation should be generated.
   * @param options - Event options.
   */
  constructor(
    data: DiffCheckEventData,
    output?: boolean,
    options?: CancellableEventOptions,
  );
  /**
   * @deprecated Pass `output` before the options:
   * `new DiffCheckEvent(data, true, options)`.
   */
  constructor(data: DiffCheckEventData, options?: CancellableEventOptions);
  constructor(
    data: DiffCheckEventData,
    outputOrOptions: CancellableEventOptions | boolean = true,
    options?: CancellableEventOptions,
  ) {
    if (typeof outputOrOptions === "boolean") {
      super(data, outputOrOptions, options);
    } else {
      super(data, true, outputOrOptions);
    }
  }
}
