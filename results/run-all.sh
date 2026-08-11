#!/bin/bash
# Three independent passes of the whole suite, different seeds each time, so the
# spread between passes is visible rather than assumed. Run from the repo root.
cd "$(dirname "$0")/.." || exit 1
for pass in 1 2 3; do
  seed=$(( (pass - 1) * 100 ))
  out="results/pass-${pass}.txt"
  {
    echo "# pass ${pass}, SEED=${seed}"
    echo "# host: $(nproc) cores, $(date '+%F %T %Z'), load$(cut -d' ' -f1-3 /proc/loadavg | sed 's/^/ /')"
    echo "# node $(node -v), hash-wasm $(node -p "require('./node_modules/hash-wasm/package.json').version")"
    echo
    SEED=$seed node sha-bench.mjs
    echo
    SEED=$seed node argon-bench.mjs
    echo
    node conc-bench.mjs
    echo
    echo "# finished $(date '+%F %T %Z'), load$(cut -d' ' -f1-3 /proc/loadavg | sed 's/^/ /')"
  } > "$out" 2>&1
done
