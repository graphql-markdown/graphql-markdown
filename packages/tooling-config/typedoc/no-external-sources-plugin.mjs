// @ts-check

import { Converter } from "typedoc";

/**
 * Path segment that marks a source file as installed dependency code rather
 * than repository code.
 */
const DEPENDENCY_PATH_SEGMENT = "node_modules";

/**
 * Drop "Defined in" source references that point into installed dependencies.
 *
 * Members inherited from dependency types (for example the `EventEmitter`
 * constructor from `@types/node`) keep a source pointing at the local install,
 * such as `node_modules/.bun/@types+node@x.y.z/...`. That path means nothing to
 * readers and changes on every dependency bump, so the generated docs churn.
 *
 * @param {import('typedoc').Application} app
 */
export function load(app) {
  app.converter.on(Converter.EVENT_RESOLVE_END, (context) => {
    for (const reflection of Object.values(context.project.reflections)) {
      if (!("sources" in reflection) || !reflection.sources) {
        continue;
      }
      const sources = reflection.sources.filter(
        (source) => !source.fileName.includes(DEPENDENCY_PATH_SEGMENT),
      );
      reflection.sources = sources.length > 0 ? sources : undefined;
    }
  });
}
