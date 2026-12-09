#!/bin/bash
# Build the priced shape: origin/main's record, PR #92's deletions, no check added.
set -e
cd /root/github/aivara-se/learn-chess
git worktree add -f /root/tmp/lc-priced b52d418 >/dev/null 2>&1 || true
cd /root/tmp/lc-priced
mkdir -p /root/work/attrib-spike/removed
for f in assets/audio/move.ogg assets/audio/star.ogg assets/audio/swoosh.ogg \
         assets/fonts/OFL-Inter.txt assets/fonts/OFL-SpaceGrotesk.txt \
         assets/fonts/inter-latin.woff2 assets/fonts/space-grotesk-latin.woff2; do
  [ -f "$f" ] && mv "$f" /root/work/attrib-spike/removed/
done
cp /root/tmp/wt-attrib/assets/manifest.json assets/manifest.json
echo "record untouched: $(grep -c 'inter-latin.woff2' ATTRIBUTION.md) mention(s) of the deleted font"
git status --short | head -10
