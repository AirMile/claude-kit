#!/usr/bin/env bash
set -euo pipefail
mkdir -p site
printf '# bakery\n\nStatic site in `site/`.\n' > AGENTS.md
cat > site/index.html <<'HTML'
<!doctype html>
<html lang="nl">
  <head>
    <meta charset="utf-8" />
    <title>Bakkerij</title>
    <script src="https://cdn.example.com/slider.js"></script>
    <script src="https://cdn.example.com/analytics.js"></script>
    <link rel="stylesheet" href="https://fonts.example.com/css?family=A,B,C,D" />
  </head>
  <body>
    <img src="hero-6000x4000.png" loading="lazy" alt="Verse broden" />
    <h1>Elke dag vers</h1>
  </body>
</html>
HTML
