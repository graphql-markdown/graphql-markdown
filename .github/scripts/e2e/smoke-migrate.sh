#!/usr/bin/env bash
# Smoke-tests `create-graphql-markdown-docs --from <tool>` the way a user runs
# it: inside a competitor project (the fixture under tests/e2e/migrate/__data__),
# scaffolding the plain Markdown stack, then generating the docs and checking
# what the import wrote.
#
# By default the scaffolder and its unreleased workspace dependencies come from
# the packed tarballs in <pkg-dir>, like smoke-nuxt.sh. Set CREATE_PACKAGE to
# test a pkg.pr.new preview instead (local/manual runs), using the URL that
# .github/workflows/preview.yml publishes for a commit or PR:
#   CREATE_PACKAGE=https://pkg.pr.new/graphql-markdown/graphql-markdown/create-graphql-markdown-docs@<sha-or-pr-number>
set -euo pipefail

TOOL="${1:?usage: smoke-migrate.sh <tool> <work-dir> <pkg-dir>}"
WORK_DIR="${2:?usage: smoke-migrate.sh <tool> <work-dir> <pkg-dir>}"
PKG_DIR="${3:?usage: smoke-migrate.sh <tool> <work-dir> <pkg-dir>}"

fail() {
  echo "::error::$1"
  exit 1
}

FIXTURE="$(cd "$(dirname "$0")" && pwd)/../../../tests/e2e/migrate/__data__/$TOOL"
[ -d "$FIXTURE" ] || fail "no fixture for '$TOOL' at $FIXTURE"

# The scaffolder reads the config from the current folder: run it from a copy
# of the competitor project, as a user would.
mkdir -p "$WORK_DIR"
cp -R "$FIXTURE/." "$WORK_DIR/"
cd "$WORK_DIR"
DOCS_DIR="$WORK_DIR/docs"

if [ -n "${CREATE_PACKAGE:-}" ]; then
  create=(npm exec --yes --package "$CREATE_PACKAGE" --)
else
  # The scaffolder's workspace dependencies (telemetry, utils, and the types
  # they require) come from this build too: unreleased versions aren't on npm yet.
  create=(npm exec --yes
    --package "$PKG_DIR/graphql-markdown-create-graphql-markdown-docs.tgz"
    --package "$PKG_DIR/graphql-markdown-telemetry.tgz"
    --package "$PKG_DIR/graphql-markdown-types.tgz"
    --package "$PKG_DIR/graphql-markdown-utils.tgz"
    --)
fi

"${create[@]}" create-graphql-markdown-docs \
  --yes --from "$TOOL" --framework markdown --pm npm --no-install --no-git \
  --no-telemetry --dir "$DOCS_DIR" 2>&1 | tee create.log

cd "$DOCS_DIR"

if [ -n "${CREATE_PACKAGE:-}" ]; then
  npm install
else
  # Every packed package except the Docusaurus plugin and the scaffolder itself,
  # so the project resolves its @graphql-markdown/* dependencies from this build.
  tarballs=()
  for tarball in "$PKG_DIR"/graphql-markdown-*.tgz; do
    case "$(basename "$tarball")" in
      graphql-markdown-docusaurus.tgz | graphql-markdown-create-graphql-markdown-docs.tgz) ;;
      *) tarballs+=("$tarball") ;;
    esac
  done
  npm install --save "${tarballs[@]}"
fi

npm run doc 2>&1 | tee generate.log || fail "generation failed (see generate.log above)"

# The markdown scaffold has no site title, so only the schema import is checked
# (the imported title is not written anywhere for this framework).
[ -f .graphqlrc ] || fail "no .graphqlrc written in $DOCS_DIR"
grep -q "^schema: './schema/schema.graphql'" .graphqlrc ||
  fail ".graphqlrc does not point to the copied schema (schema/schema.graphql)"
[ -s schema/schema.graphql ] || fail "the schema was not copied to schema/schema.graphql"

# Every fixture schema defines a Thing object type.
[ -f docs/types/objects/thing.md ] || fail "no page generated for the Thing type"
grep -q "generated in" generate.log || fail "generation did not report any page"

case "$TOOL" in
  spectaql)
    # The schema uses @spectaql without defining it.
    grep -q "assumeValidSDL: true" .graphqlrc ||
      fail "assumeValidSDL was not written for the undefined @spectaql directive"
    grep -q "undocumented" ../create.log ||
      fail "the create output does not warn about items marked undocumented"
    ;;
  redocly)
    # The operation document under queries/ is not a schema source.
    if grep -q "queries/" .graphqlrc || grep -rq "GetThing" schema; then
      fail "the operation document queries/getThing.graphql ended up in the schema"
    fi
    ;;
  magidoc)
    grep -q "Migrated from Magidoc" ../create.log ||
      fail "the create output does not report the Magidoc import"
    ;;
  graphql-docs)
    # The Gemfile is detected, so the summary says how to remove the gem.
    grep -q "bundle remove graphql-docs" ../create.log ||
      fail "the create output does not say how to remove the graphql-docs gem"
    ;;
  *) fail "unknown tool '$TOOL'" ;;
esac

page_count=$(find docs -name '*.md' | wc -l | tr -d ' ')
echo "Migrate smoke OK ($TOOL): $page_count pages generated"
