#!/usr/bin/env bash
# A Python project that has its scripts in tools/: /setup puts the copy check there.
set -euo pipefail
git init -q -b main
git config user.email eval@example.com
git config user.name eval
mkdir -p ledger tests tools docs
printf '[project]\nname = "ledger"\nversion = "0.1.0"\n\n[dependency-groups]\ndev = ["pytest"]\n' > pyproject.toml
printf 'def total(rows):\n    return sum(row["amount"] for row in rows)\n' > ledger/__init__.py
printf 'from ledger import total\n\n\ndef test_total():\n    assert total([{"amount": 2}, {"amount": 3}]) == 5\n' > tests/test_total.py
printf '#!/bin/sh\npython -m ledger "$@"\n' > tools/run.sh
printf '# Product\n\nA small ledger for one person.\n' > docs/product.md
git add -A && git commit -qm init
