#!/usr/bin/env bash
set -euo pipefail

# Validate every mod in this repository using `herdr-app check`.

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
checked=0

for pkg_dir in "$REPO_ROOT"/*/; do
  name="$(basename "$pkg_dir")"
  [[ "$name" == "scripts" || "$name" == ".git" ]] && continue
  [[ -d "$pkg_dir/mods" ]] || continue
  for mod_dir in "$pkg_dir/mods"/*/; do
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
