#!/bin/sh
# Publishes pages/ (built by `npm run pages`) to this repo's gh-pages branch, which GitHub Pages serves.
set -eu
REPO="https://github.com/byungnamchoi/dadeum.git"
cd "$(dirname "$0")/../pages"
rm -rf .git
git init -q -b gh-pages
git add -A
git -c user.name="$(git -C .. config user.name)" -c user.email="$(git -C .. config user.email)" commit -qm "Deploy web preview"
git push -q --force "$REPO" gh-pages
rm -rf .git
echo "deployed"
