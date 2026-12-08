set -euo pipefail

DESTINO="${1:-dados}"
MODELOS=(
  20260217_mini-v2.0.0_gpt-5-mini
  20260217_mini-v2.0.0_claude-4-5-opus-high
  20260217_mini-v2.0.0_claude-4-5-haiku-high
  20260217_mini-v2.0.0_deepseek-3-2-high
)
RAW=https://raw.githubusercontent.com/SWE-bench/experiments/main/evaluation/verified

for m in "${MODELOS[@]}"; do
  echo "== $m"
  mkdir -p "$DESTINO/$m"
  curl -sSfL "$RAW/$m/per_instance_details.json" -o "$DESTINO/$m/per_instance_details.json"
  aws s3 sync --no-sign-request --only-show-errors \
    "s3://swe-bench-submissions/bash-only/$m/trajs/" "$DESTINO/$m/trajs/"
done

