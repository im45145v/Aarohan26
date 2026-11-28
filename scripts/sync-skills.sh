#!/usr/bin/env bash
# Copy canonical skills/SKILL.md files into the tool-specific skill folders.
# Run from anywhere: ./scripts/sync-skills.sh
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
src="$root/skills"
dests=(
  "$root/.claude/skills"
  "$root/.agents/skills"
  "$root/.cursor/skills"
)

if [[ ! -d "$src" ]]; then
  echo "error: canonical skills directory not found: $src" >&2
  exit 1
fi

copied=0
for skill_dir in "$src"/*/; do
  [[ -d "$skill_dir" ]] || continue
  name="$(basename "$skill_dir")"
  skill_file="$skill_dir/SKILL.md"
  if [[ ! -f "$skill_file" ]]; then
    echo "skip $name: no SKILL.md" >&2
    continue
  fi
  for dest in "${dests[@]}"; do
    mkdir -p "$dest/$name"
    cp "$skill_file" "$dest/$name/SKILL.md"
    echo "copied skills/$name/SKILL.md -> ${dest#"$root"/}/$name/SKILL.md"
    copied=$((copied + 1))
  done
done

if [[ "$copied" -eq 0 ]]; then
  echo "error: no skills copied" >&2
  exit 1
fi

echo "done: synced $copied file(s)"
