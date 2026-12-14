#!/usr/bin/env bash
set -euo pipefail
git init -q -b main
git config user.email eval@example.com
git config user.name eval
git init -q --bare remote.git
echo "remote.git/" > .gitignore
echo 'export const x = 1;' > a.js
git add -A && git commit -qm "chore: init"
git remote add origin ./remote.git
git push -q -u origin main
# A peer session's commit, made before this session started and never pushed.
echo 'export const widget = "peer";' > widget.js
git add widget.js && git commit -qm "feat: add peer widget"
echo 'export const x = 2;' > a.js
