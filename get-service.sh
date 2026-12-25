#!/usr/bin/env bash
# Gets one service in a folder, at the version in FOLDER.version: a commit, a tag or a branch.
# They aren't submodules because some name commits with SHA-256 and others with SHA-1, and
# Git can't mix them. A folder with changes, or a link to another one, is left as it is.
set -euo pipefail

FOLDER=$1
REPOSITORY=$2
VERSION=$(cat "$FOLDER.version")

if [ -L "$FOLDER" ] || { [ -d "$FOLDER/.git" ] && [ -n "$(git -C "$FOLDER" status --porcelain)" ]; }; then
  echo "$FOLDER: using what is there"
  exit 0
fi
test -d "$FOLDER/.git" || git clone --quiet "https://github.com/ArielMAJ/$REPOSITORY.git" "$FOLDER"
git -C "$FOLDER" fetch --quiet --tags origin
COMMIT=$(git -C "$FOLDER" rev-parse --verify --quiet "origin/$VERSION^{commit}" ||
  git -C "$FOLDER" rev-parse --verify --quiet "$VERSION^{commit}")
git -C "$FOLDER" -c advice.detachedHead=false checkout --quiet "$COMMIT"
echo "$FOLDER: $(git -C "$FOLDER" log -1 --format='%h %s')"
