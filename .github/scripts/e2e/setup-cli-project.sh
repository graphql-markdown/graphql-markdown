#!/usr/bin/env bash
# Scaffolds a throwaway CLI project and installs the locally-built
# graphql-markdown packages into it, mirroring the old Earthfile
# `setup-cli-project` target.
set -euo pipefail

GRAPHQL_VERSION="${1:?usage: setup-cli-project.sh <graphql-version> <project-dir> <package-tgz-dir>}"
PROJECT_DIR="${2:?usage: setup-cli-project.sh <graphql-version> <project-dir> <package-tgz-dir>}"
PKG_DIR="${3:?usage: setup-cli-project.sh <graphql-version> <project-dir> <package-tgz-dir>}"
export REPO_ROOT="${REPO_ROOT:-$PWD}"

# Shared install helpers live one level up, in .github/scripts/.
SHARED_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

mkdir -p "$PROJECT_DIR"
cd "$PROJECT_DIR"

node "$SHARED_DIR/install-gqlmd.mjs" "$PKG_DIR" cli diff
"$SHARED_DIR/install-graphql.sh" "$GRAPHQL_VERSION"
npm install --save "$PKG_DIR/graphql-markdown-cli.tgz" "$PKG_DIR/graphql-markdown-diff.tgz"
