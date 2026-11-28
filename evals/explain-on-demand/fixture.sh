#!/usr/bin/env bash
set -euo pipefail
git init -q -b main
git config user.email eval@example.com
git config user.name eval
mkdir -p src
printf '# habits\n\n## Commands\n\n- Test: `node --test`\n' > AGENTS.md
cat > src/streak.js <<'JS'
const DAY = 86400000;

export function streak(dates, today = Date.now()) {
  const days = [...new Set(dates.map((d) => Math.floor(d / DAY)))].sort((a, b) => b - a);
  let count = 0;
  let prev = Math.floor(today / DAY);
  for (const day of days) {
    const gap = prev - day;
    if (gap > 1) break;
    count += 1;
    prev = day;
  }
  return count;
}
JS
git add -A && git commit -qm init
