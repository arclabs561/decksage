#!/bin/sh
# Plays one match as several processes and prints the total with its interval.
# Usage: engine/ai/series.sh OUTDIR PROCESSES FIRST_SEED PAIRS_EACH [fow] A B
# Seeds do not overlap: process i starts at FIRST_SEED + i * PAIRS_EACH.
# Card paths come from DECKSAGE_YGO_FACTS or DECKSAGE_FOW_CARDS, as for match.ts.
set -eu
[ $# -ge 6 ] || { echo "usage: $0 OUTDIR PROCESSES FIRST_SEED PAIRS_EACH [fow] A B" >&2; exit 2; }
out=$1 n=$2 first=$3 pairs=$4
shift 4
game=
if [ "$1" = fow ]; then game=fow; shift; fi
match=$(dirname "$0")/match.ts
mkdir -p "$out"
i=0 pids=
while [ "$i" -lt "$n" ]; do
  node "$match" $game "$1" "$2" $((first + i * pairs)) "$pairs" >"$out/$i.jsonl" 2>"$out/$i.sum" &
  pids="$pids $!"
  i=$((i + 1))
done
for pid in $pids; do wait "$pid"; done
node "$match" sum "$out"/*.jsonl
