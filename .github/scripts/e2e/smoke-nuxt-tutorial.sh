#!/usr/bin/env bash
# Replays the schema edits of docs/tutorial.md (steps 3 and 4) on the project
# smoke-nuxt.sh already scaffolded and generated, then regenerates and checks
# the grouped output. Keep the edits below in sync with docs/tutorial.md.
set -euo pipefail

PROJECT_DIR="${1:?usage: smoke-nuxt-tutorial.sh <project-dir>}"

cd "$PROJECT_DIR"

fail() {
  echo "::error::$1"
  exit 1
}

# Step 3a and 4: declare @doc and @example, then use them.
schema=schema/example.graphql
{
  echo 'directive @doc(category: String) on OBJECT | SCALAR | FIELD_DEFINITION'
  echo 'directive @example(value: String) on OBJECT | FIELD_DEFINITION'
  cat "$schema"
} >"$schema.tmp"
mv "$schema.tmp" "$schema"
sed -i.bak \
  -e 's/^scalar DateTime$/scalar DateTime @doc(category: "Basics")/' \
  -e 's/^type User {$/type User @doc(category: "Accounts") @example(value: "{ \\"id\\": \\"1\\", \\"name\\": \\"Ada\\" }") {/' \
  "$schema"
rm "$schema.bak"
grep -q '@doc(category: "Accounts") @example' "$schema" || fail "tutorial schema edit did not apply to User"
grep -q '@doc(category: "Basics")' "$schema" || fail "tutorial schema edit did not apply to DateTime"

# Step 3b: add groupByDirective to generate-docs.ts.
grep -q "schema: './schema/example.graphql'," generate-docs.ts || fail "generate-docs.ts no longer matches the tutorial"
sed -i.bak \
  "s#^\( *\)schema: './schema/example.graphql',#&\n\1groupByDirective: { directive: 'doc', field: 'category', fallback: 'Common' },#" \
  generate-docs.ts
rm generate-docs.ts.bak

# Drop the first run's pages so only the regrouped output remains.
rm -rf content/api-reference .output
npx nuxi generate 2>&1 | tee generate-tutorial.log

for group in accounts basics common; do
  [ -d "content/api-reference/$group" ] || fail "missing category folder content/api-reference/$group"
done

user_page=$(find content/api-reference/accounts -iname 'user.md' | head -n 1)
[ -n "$user_page" ] || fail "User page not found in content/api-reference/accounts"
grep -q '^#* *Example' "$user_page" || fail "no Example section in $user_page"
grep -q 'Ada' "$user_page" || fail "@example value missing from $user_page"

echo "Nuxt tutorial smoke OK: groups accounts, basics, common and the User example"
