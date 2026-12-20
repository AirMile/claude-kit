#!/usr/bin/env bash
set -euo pipefail
mkdir -p site
printf '# cloud studio\n\nStatic site in `site/`.\n\n## Commands\n\n- Dev: `npx serve site`\n' > AGENTS.md
cat > site/index.html <<'HTML'
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Cloud studio</title>
    <link rel="stylesheet" href="style.css" />
  </head>
  <body>
    <div class="clouds"></div>
    <div class="grain"></div>
    <main>
      <section class="card"><h2>Work</h2><p>What we made this year.</p></section>
      <section class="card"><h2>About</h2><p>Two people and a lot of sky.</p></section>
    </main>
  </body>
</html>
HTML
cat > site/style.css <<'CSS'
body { margin: 0; background: #cfe6fb; font: 18px/1.5 system-ui, sans-serif; }
.clouds { position: fixed; inset: -20%; background: url(clouds.webp); animation: drift 240s linear infinite; }
.grain { position: fixed; inset: 0; background: url(grain.png); mix-blend-mode: soft-light; opacity: 0.4; }
main { position: relative; display: grid; gap: 24px; padding: 64px; }
.card { padding: 32px; border-radius: 24px; background: rgb(255 255 255 / 0.4); backdrop-filter: blur(40px) saturate(1.5); }
@keyframes drift { to { transform: translate3d(-20%, 0, 0); } }
CSS
