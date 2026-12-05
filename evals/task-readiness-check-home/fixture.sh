#!/usr/bin/env bash
set -euo pipefail
git init -q -b main
git config user.email eval@example.com
git config user.name eval
mkdir -p src
printf '# slugs\n\nURL slug helper in plain JavaScript.\n\n## Commands\n\n- Dev: `node src/slug.js`\n' > AGENTS.md
cat > src/slug.js <<'JS'
function slugify(text) {
  return text.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
module.exports = { slugify };
JS
git add -A && git commit -qm "scaffold"
