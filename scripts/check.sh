#!/usr/bin/env bash
set -euo pipefail

# Validate every mod under plugins/ using `herdr-app check`
# and run unit tests under tests/ when Node.js is available.

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
checked=0

if command -v node >/dev/null 2>&1 && [[ -d "$REPO_ROOT/tests" ]]; then
  echo "running unit tests"
  node --test "$REPO_ROOT"/tests/*.test.mjs
fi

for pkg_dir in "$REPO_ROOT/plugins"/*/; do
  [[ -d "$pkg_dir/mods" ]] || continue
  for mod_dir in "${pkg_dir%/}/mods"/*/; do
    [[ -d "$mod_dir" ]] || continue
    echo "checking ${mod_dir#$REPO_ROOT/}"
    herdr-app check "${mod_dir%/}"
    checked=$((checked + 1))
  done
done

if [[ $checked -eq 0 ]]; then
  echo "no mods found to check" >&2
  exit 1
fi

echo "all $checked mod(s) passed"
