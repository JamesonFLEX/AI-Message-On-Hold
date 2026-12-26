#!/usr/bin/env bash
# Rebuilds the demo, then updates the live GitHub Pages site (gh-pages branch).
set -euo pipefail
cd "$(dirname "$0")/.."; npm run -s demo; [[ -z $(git status --porcelain docs) ]] || { echo "Commit docs/ first"; exit 1; }
git branch -D gh-pages 2>/dev/null || true; git subtree split --prefix docs -b gh-pages; git push origin gh-pages
