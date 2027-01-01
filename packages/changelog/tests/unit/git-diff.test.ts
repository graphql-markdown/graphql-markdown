import { runtimeModuleSpecifier } from "@graphql-markdown/utils";

import { loadGitDiffModule } from "../../src/git-diff";

vi.mock("@graphql-markdown/utils", () => {
  return { runtimeModuleSpecifier: vi.fn() };
});

/** Makes the loader import a module made of the given code. */
const importing = (code: string): void => {
  vi.mocked(runtimeModuleSpecifier).mockReturnValue(
    `data:text/javascript,${encodeURIComponent(code)}`,
  );
};

/** Makes the import fail like an unresolved module. */
const failing = (message: string, code: string): void => {
  importing(
    `throw Object.assign(new Error(${JSON.stringify(message)}), { code: ${JSON.stringify(code)} });`,
  );
};

describe("loadGitDiffModule", () => {
  test.each([
    [
      "ERR_MODULE_NOT_FOUND",
      "Cannot find package '@graphql-markdown/git-diff' imported from /app/index.js",
    ],
    [
      "MODULE_NOT_FOUND",
      "Cannot find module '@graphql-markdown/git-diff'\nRequire stack:\n- /app/index.js",
    ],
  ])("asks to install the missing package (%s)", async (code, message) => {
    failing(message, code);

    await expect(loadGitDiffModule()).rejects.toThrow(
      'The "git" changelog source needs the "@graphql-markdown/git-diff" package. Install it (npm install @graphql-markdown/git-diff), or set "source" to "snapshot"',
    );
  });

  test("reports a missing dependency of the package as a load failure", async () => {
    const message =
      "Cannot find module 'isomorphic-git'\nRequire stack:\n- /app/node_modules/@graphql-markdown/git-diff/dist/git/adapter.js";
    failing(message, "MODULE_NOT_FOUND");

    const error = await loadGitDiffModule().catch((reason: unknown) => {
      return reason as Error;
    });

    expect(error).toHaveProperty(
      "message",
      "The \"@graphql-markdown/git-diff\" package could not be loaded: Cannot find module 'isomorphic-git'",
    );
    expect(error).toHaveProperty("cause.message", message);
    expect(error).toHaveProperty("cause.code", "MODULE_NOT_FOUND");
  });

  test.each([
    "@graphql-markdown/changelog tried to access @graphql-markdown/git-diff (a peer dependency) but it isn't provided by your application; this makes the require call ambiguous and unsound.",
    "@graphql-markdown/changelog tried to access @graphql-markdown/git-diff, but it isn't declared in its dependencies; this makes the require call ambiguous and unsound.",
  ])(
    "asks to install the package missing under Yarn PnP: %s",
    async (message) => {
      importing(
        `throw Object.assign(new Error(${JSON.stringify(message)}), { code: "MODULE_NOT_FOUND", pnpCode: "UNDECLARED_DEPENDENCY" });`,
      );

      const error = await loadGitDiffModule().catch((reason: unknown) => {
        return reason as Error;
      });

      expect(error).toHaveProperty(
        "message",
        expect.stringContaining("npm install @graphql-markdown/git-diff"),
      );
      expect(error).toHaveProperty("cause.message", message);
    },
  );

  test("reports a dependency of the package missing under Yarn PnP as a load failure", async () => {
    failing(
      "@graphql-markdown/git-diff tried to access isomorphic-git, but it isn't declared in its dependencies.",
      "MODULE_NOT_FOUND",
    );

    await expect(loadGitDiffModule()).rejects.toThrow(
      /could not be loaded: @graphql-markdown\/git-diff tried to access isomorphic-git, but it isn't declared in its dependencies$/,
    );
  });

  test("asks to update both packages when getGitHistory is missing", async () => {
    importing("export const VERSION = '0.0.0';");

    await expect(loadGitDiffModule()).rejects.toThrow(
      'The "@graphql-markdown/git-diff" and "@graphql-markdown/changelog" versions do not match. Update both packages',
    );
  });
});
