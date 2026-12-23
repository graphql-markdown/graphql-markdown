import { join } from "node:path";

import ts from "typescript";

const FIXTURE = join(__dirname, "../../__data__/hook-types.fixture.ts");
const PACKAGES_DIR = join(__dirname, "../../../..");
/** Type-checking the fixture loads the whole types package. */
const TYPE_CHECK_TIMEOUT_MS = 30_000;

describe("hook types", () => {
  test(
    "accept user hooks, casts of their events and the documented examples",
    () => {
      const program = ts.createProgram([FIXTURE], {
        allowImportingTsExtensions: true,
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        noEmit: true,
        paths: { "@graphql-markdown/*": [`${PACKAGES_DIR}/*/src/index.ts`] },
        skipLibCheck: true,
        strict: true,
        target: ts.ScriptTarget.ESNext,
        types: ["node"],
      });

      const messages = ts.getPreEmitDiagnostics(program).map((diagnostic) => {
        return ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n");
      });

      expect(messages).toStrictEqual([]);
    },
    TYPE_CHECK_TIMEOUT_MS,
  );
});
