#!/usr/bin/env bash
# gate-spike 三态决策验证:human 三态决策(ask_user_question)→ agent 写盘 → 外壳只读回读
# 用法:bash decision-flow.sh <verdict> [--items a,b] [--rollback n] [--reason text]
set -e
SP=/mnt/ai-storage/dsh/state/superagent/design/gate-spike/spike-output/gate-decision.json
mkdir -p "$(dirname "$SP")"
VERDICT="${1:-}"; shift || true
ITEMS=""; ROLLBACK="null"; REASON="null"
while [ $# -gt 0 ]; do
  case "$1" in
    --items) ITEMS="$2"; shift 2 ;;
    --rollback) ROLLBACK="$2"; shift 2 ;;
    --reason) REASON="$2"; shift 2 ;;
    *) shift ;;
  esac
done
python3 - "$SP" "$VERDICT" "$ITEMS" "$ROLLBACK" "$REASON" <<'PYEOF'
import json, sys, datetime
path, verdict, items_raw, rollback_raw, reason_raw = sys.argv[1:6]
items = [x for x in items_raw.split(',') if x] if items_raw else []
rollback = int(rollback_raw) if rollback_raw not in ('null', '') else None
reason = reason_raw if reason_raw not in ('null', '') else None
decision = {
    "verdict": verdict,
    "reestimateItems": items,
    "rollbackTo": rollback,
    "reason": reason,
    "decidedAt": datetime.datetime.now().isoformat(timespec="seconds"),
}
with open(path, "w", encoding="utf-8") as f:
    json.dump(decision, f, ensure_ascii=False, indent=2)
print(json.dumps(decision, ensure_ascii=False))
PYEOF
