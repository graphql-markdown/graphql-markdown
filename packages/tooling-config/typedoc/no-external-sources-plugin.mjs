// @ts-check

import { Converter } from "typedoc";

/**
 * Path segment that marks a source file as installed dependency code rather
 * than repository code.
 */
const DEPENDENCY_PATH_SEGMENT = "node_modules";

/**
 * Remove the sources of one reflection that point into installed dependencies.
 * `sources` becomes `undefined` when none is left.
 *
 * @param {import('typedoc').Reflection} reflection
 */
function dropDependencySources(reflection) {
  if (!("sources" in reflection) || !reflection.sources) {
    return;
  }
  const sources = reflection.sources.filter(
    (source) => !source.fileName.includes(DEPENDENCY_PATH_SEGMENT),
  );
  reflection.sources = sources.length > 0 ? sources : undefined;
}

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
      dropDependencySources(reflection);
    }
  });
}
