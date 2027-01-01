import { createPackageTypedocConfig } from "@graphql-markdown/tooling-config/typedoc/package-base";

export default createPackageTypedocConfig({
  name: "@graphql-markdown/git-diff",
  // contract.ts is a compile-time check, not part of the API.
  exclude: ["**/src/contract.ts"],
});
