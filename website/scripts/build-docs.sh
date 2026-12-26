#!/usr/bin/env bash
# Builds the production Docusaurus site, mirroring the old website/Earthfile
# `build-api-docs` + `build-docs` targets.
# The version defaults below are what both the publish and the pull request
# workflows build with.
set -euo pipefail

WORK_DIR="${1:?usage: build-docs.sh <work-dir> [docusaurus-version] [graphql-version]}"
DOCUSAURUS_VERSION="${2:-3}"
GRAPHQL_VERSION="${3:-17}"
export REPO_ROOT="${REPO_ROOT:-$PWD}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# Shared CI primitives (pack/scaffold) live under .github/scripts/.
SHARED_DIR="$REPO_ROOT/.github/scripts"
PKG_DIR="$WORK_DIR/pkgs"
DOCUSAURUS_PROJECT_DIR="$WORK_DIR/docusaurus-gqlmd"

mkdir -p "$WORK_DIR"

echo "::group::Build workspace packages"
(cd "$REPO_ROOT" && bun run build)
node "$SHARED_DIR/pack-packages.mjs" "$PKG_DIR"
echo "::endgroup::"

echo "::group::Build API docs"
(cd "$REPO_ROOT" && bun run docs:api)
echo "::endgroup::"

echo "::group::Build Docusaurus example docs"
"$SHARED_DIR/setup-docusaurus-project.sh" "$DOCUSAURUS_VERSION" "$GRAPHQL_VERSION" "$DOCUSAURUS_PROJECT_DIR" "$PKG_DIR"
"$SCRIPT_DIR/build-examples.sh" "$DOCUSAURUS_PROJECT_DIR" "$REPO_ROOT/website/examples"
echo "::endgroup::"

echo "::group::Build website"
cd "$REPO_ROOT/website"
# docusaurus.config.js configures docs: { path: "docs" } and api: { path: "./api" },
# neither of which is committed under website/ — both are assembled here from the
# repo-root docs/ source and the generated api/ output. Clear any prior copy first
# so a local re-run stays idempotent (cp -R into an existing dir would nest it).
rm -rf ./docs ./api
cp -R "$REPO_ROOT/docs" ./docs
cp -R "$REPO_ROOT/api" ./api
test -n "$(ls -A ./docs)" || { echo "website/docs is empty after copy" >&2; exit 1; }
npm ci
npx --yes update-browserslist-db@latest
NODE_OPTIONS="--max-old-space-size=4096" DOCUSAURUS_IGNORE_SSG_WARNINGS=true DOCUSAURUS_DISABLE_GIT_METADATA=true npm run build
echo "::endgroup::"
