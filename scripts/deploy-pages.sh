#!/bin/sh
# Publishes pages/ (built by `npm run pages`) to the public demo repo; the source repo stays private.
set -eu
REPO="https://github.com/byungnamchoi/dadeum-demo.git"
cd "$(dirname "$0")/../pages"
rm -rf .git
git init -q -b main
git add -A
git -c user.name="$(git -C .. config user.name)" -c user.email="$(git -C .. config user.email)" commit -qm "Deploy web preview"
git push -q --force "$REPO" main
rm -rf .git
echo "deployed"
