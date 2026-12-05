// Replace with the preset of your framework, e.g. "@graphql-markdown/formatters/starlight"
import * as preset from "@graphql-markdown/formatters/docusaurus";

const MARKER = "gqlmdHidden";

/**
 * Reads the `{ key, value }` entries of a `@spectaql(options: [...])` directive node.
 */
const readOptions = (directive) => {
  const list = directive.arguments?.find((arg) => arg.name.value === "options");
  const values =
    list?.value.kind === "ListValue" ? list.value.values : [list?.value];
  return values
    .filter((option) => option?.kind === "ObjectValue")
    .map((option) =>
      Object.fromEntries(
        option.fields.map((f) => [f.name.value, f.value.value]),
      ),
    );
};

/**
 * Tags a node with `@gqlmdHidden` when SpectaQL marks it as undocumented.
 */
const tagUndocumented = (node) => {
  const directives = node?.astNode?.directives;
  const spectaql = directives?.find((d) => d.name.value === "spectaql");
  const hidden = spectaql
    ? readOptions(spectaql).some(
        (o) => o.key === "undocumented" && o.value === "true",
      )
    : false;
  if (!hidden) {
    return;
  }
  node.astNode.directives = [
    ...directives,
    { kind: "Directive", name: { kind: "Name", value: MARKER }, arguments: [] },
  ];
};

/**
 * Turns `example` (JSON or text) and `examples` (JSON array, first entry) into a value.
 */
const parser = (options) => {
  const option = options?.find((o) => ["example", "examples"].includes(o.key));
  if (!option) {
    return undefined;
  }
  let value;
  try {
    value = JSON.parse(option.value);
  } catch {
    return option.value;
  }
  return option.key === "examples" && Array.isArray(value) ? value[0] : value;
};

/**
 * Hides the marker, and reads examples from the `@spectaql` directive.
 */
const afterConfigBuildHook = (event) => {
  const config = event.data.config;
  config.skipDocDirective = [...(config.skipDocDirective ?? []), MARKER];
  config.printTypeOptions = {
    ...config.printTypeOptions,
    exampleSection: { directive: "spectaql", field: "options", parser },
  };
};

/**
 * Walks every documented item of the loaded schema and tags the undocumented ones.
 */
const afterLoadSchemaHook = (event) => {
  const types = Object.values(event.data.schema.getTypeMap());
  for (const type of types.filter((t) => !t.name.startsWith("__"))) {
    tagUndocumented(type);
    const fields = "getFields" in type ? Object.values(type.getFields()) : [];
    for (const field of fields) {
      tagUndocumented(field);
      field.args?.forEach(tagUndocumented);
    }
    if ("getValues" in type) {
      type.getValues().forEach(tagUndocumented);
    }
  }
};

/**
 * Skips the pages of the two helper directives.
 */
const beforeRenderTypeEntitiesHook = (event) => {
  if (["spectaql", MARKER].includes(event.data.name)) {
    event.preventDefault();
  }
};

// Drop the preset factory, otherwise it takes precedence over the overrides
const { createMDXFormatter, default: _default, ...formatter } = preset;

export default {
  ...formatter,
  afterConfigBuildHook,
  afterLoadSchemaHook,
  beforeRenderTypeEntitiesHook,
};
