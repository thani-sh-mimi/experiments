#!/usr/bin/env bash
# Three clean builds per shape, alternating, so neither gets the warm cache.
set -u
for i in 1 2 3; do
  for shape in pw-main pw-cap; do
    cd /root/tmp/$shape || exit 1
    rm -rf build .svelte-kit/output
    start=$(date +%s%N)
    bun run build >/dev/null 2>&1
    end=$(date +%s%N)
    echo "$shape run$i $(( (end - start) / 1000000 )) ms"
  done
done
