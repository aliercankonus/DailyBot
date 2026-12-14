"""Old-vs-new accounting comparison from the engine's start-up PNL_AUDIT lines (read-only).

Input: a Hostinger vps_docker_logs JSON dump (list of {service, entries:[{line}]}) or plain JSON-lines text.
Each PNL_AUDIT line carries the booked (old) number, an approved correction if any, the number recomputed by
the deployed code from the exchange fills, and the trade evidence. Output: a Markdown table, one row per
closed position: booked vs recomputed, difference, and whether the new code books it (final) or keeps it
pending, with the reason (e.g. STOP_LINK_UNPROVEN). Usage:
  python3 -I research/accounting/compare_audit.py LOGS.json [--service engine-1]
"""
import json, sys

def lines(path, service):
    raw = open(path, encoding="utf-8").read()
    try:
        data = json.loads(raw)
    except ValueError:
        return raw.splitlines()
    out = []
    for s in data if isinstance(data, list) else []:
        if service is None or s.get("service") == service:
            out += [e.get("line", "") for e in s.get("entries", [])]
    return out

def audits(ls):
    rows = {}
    for l in ls:
        i = l.find("{")
        if i < 0 or '"PNL_AUDIT"' not in l:
            continue
        try:
            d = json.loads(l[i:])
        except ValueError:
            continue
        if d.get("msg") == "PNL_AUDIT" and d.get("position"):
            rows[d["position"]] = d  # last start wins
    return list(rows.values())

def fmt(x):
    return "pending" if x is None else f"{x:.8f}".rstrip("0").rstrip(".")

def table(rows):
    out = ["| position | symbol | side | exit | booked (old) | corrected | recomputed (new) | diff | new code | reason |",
           "|---|---|---|---|---|---|---|---|---|---|"]
    for d in rows:
        new = "pending" if d.get("recomputed") is None else "final"
        diff = d.get("diff")
        match = "" if diff is None else (" MATCH" if abs(diff) < 0.01 else " DIFF")
        out.append(f"| {d['position'][:8]} | {d.get('symbol', '?')} | {d.get('side', '?')} | {d.get('exitReason') or '?'} | "
                   f"{fmt(d.get('booked'))} | {'-' if d.get('corrected') is None else fmt(d['corrected'])} | {fmt(d.get('recomputed'))} | {fmt(diff)}{match} | {new} | "
                   f"{(d.get('ambiguous') or '').replace('|', '/')[:160]} |")
    n = len(rows); p = sum(1 for d in rows if d.get("recomputed") is None)
    m = sum(1 for d in rows if d.get("diff") is not None and abs(d["diff"]) < 0.01)
    out.append(f"\n{n} closed positions: {m} match (|diff| < 0.01 USDT), {n - p - m} differ, {p} pending under the new code.")
    return "\n".join(out)

if __name__ == "__main__":
    a = sys.argv[1:]
    svc = a[a.index("--service") + 1] if "--service" in a else "engine-1"
    print(table(audits(lines(a[0], svc))))
