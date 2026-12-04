#!/usr/bin/env bash
# Copies skills/ and agents/ (source of truth) into each tool's folder.
set -euo pipefail
cd "$(dirname "$0")/.."

for dest in .claude/skills .agents/skills .github/skills; do
  mkdir -p "$dest"
  for d in skills/*/; do rm -rf "$dest/$(basename "$d")"; cp -R "$d" "$dest/"; done
done

# Claude Code subagents
mkdir -p .claude/agents
cp agents/*.md .claude/agents/

# GitHub Copilot custom agents (.agent.md)
mkdir -p .github/agents
for f in agents/*.md; do cp "$f" ".github/agents/$(basename "${f%.md}").agent.md"; done

# Cursor rules (.mdc) generated from each SKILL.md
mkdir -p .cursor/rules
for d in skills/*/; do
  n=$(basename "$d")
  desc=$(grep -m1 '^description:' "$d/SKILL.md" | sed 's/^description: *//')
  { echo "---"; echo "description: $desc"; echo "alwaysApply: false"; echo "---"
    awk 'BEGIN{c=0} /^---$/{c++; next} c>=2' "$d/SKILL.md"; } > ".cursor/rules/$n.mdc"
done
echo "Synced skills and agents."
