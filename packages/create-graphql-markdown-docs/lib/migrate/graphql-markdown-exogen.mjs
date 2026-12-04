import { findInvocation, firstPositional, flagValues } from "./scripts.mjs";

const LABEL = "graphql-markdown (single-file)";
const VALUE_FLAGS = [
  "--title",
  "--header",
  "--update-file",
  "--heading-level",
  "--prologue",
  "--epilogue",
];

/** Whether package.json lists the original graphql-markdown package. */
export const hasExogenDependency = (packageJson) =>
  Boolean(
    packageJson?.dependencies?.["graphql-markdown"] ??
    packageJson?.devDependencies?.["graphql-markdown"],
  );

/** Reads the graphql-markdown CLI invocation from package.json scripts. */
export async function readExogen(projectDir, _configPath, packageJson) {
  if (!hasExogenDependency(packageJson)) {
    throw new Error(
      `package.json does not list "graphql-markdown" in its dependencies.`,
    );
  }
  const args = findInvocation(packageJson, "graphql-markdown");
  if (!args) {
    throw new Error(
      `No package.json script runs graphql-markdown — pass --schema.`,
    );
  }
  const source = firstPositional(args, VALUE_FLAGS);
  if (!source) {
    throw new Error(
      `The graphql-markdown script has no schema argument — pass --schema.`,
    );
  }
  const schema = /^(\.{0,2}\/|https?:|git:|github:)/i.test(source)
    ? source
    : `./${source}`;
  const headers = {};
  for (const value of flagValues(args, ["--header"])) {
    const eq = value.indexOf("=");
    if (eq > 0) headers[value.slice(0, eq)] = value.slice(eq + 1);
  }
  const title = flagValues(args, ["--title"])[0];
  const updateFile = flagValues(args, ["--update-file"])[0];
  return {
    tool: "graphql-markdown-exogen",
    label: LABEL,
    schema: [schema],
    ...(Object.keys(headers).length > 0 && { headers }),
    ...(title && { title }),
    ...(updateFile && { outputHint: updateFile }),
    notes: [
      "Single-file output: use the nuxt-theme single-page mode or --framework markdown",
    ],
  };
}
