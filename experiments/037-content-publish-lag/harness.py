"""037 — what a content merge costs the reader: how long an entry waits for a deploy.

Reads the repository and the Actions API only. Writes results.json.
Usage: python3 harness.py <repo-path> [since]
"""
import json, subprocess, sys, datetime as dt, statistics

CWD = sys.argv[1] if len(sys.argv) > 1 else "/root/github/aivara-se/.website"
SINCE = sys.argv[2] if len(sys.argv) > 2 else "2026-11-01T00:00:00Z"
REPO = "aivara-se/.website"

def git(*a):
    return subprocess.run(["git"] + list(a), capture_output=True, text=True, cwd=CWD).stdout

def gh(*a):
    return subprocess.run(["gh"] + list(a), capture_output=True, text=True, cwd=CWD).stdout

def ts(s):
    return dt.datetime.fromisoformat(s.replace("Z", "+00:00"))

# 1. every deploy run GitHub still lists (paginated)
deploys, page = [], 1
while page <= 6:
    out = gh("api", "repos/%s/actions/runs?per_page=100&page=%d" % (REPO, page), "--jq",
             '[.workflow_runs[]|select(.name=="Deploy to GitHub Pages")'
             '|{at:.created_at,upd:.updated_at,concl:.conclusion,sha:.head_sha,event:.event}]')
    if not out.strip():
        break
    chunk = json.loads(out)
    if not chunk:
        break
    deploys.extend(chunk)
    page += 1

dep_times = sorted(ts(d["at"]) for d in deploys)
dep_sha = {d["sha"] for d in deploys}
durations = sorted((ts(d["upd"]) - ts(d["at"])).total_seconds() / 60.0
                   for d in deploys if d["concl"] == "success")

# 2. classify every commit since SINCE by what it touches
log = git("log", "origin/main", "--since=" + SINCE, "--format=%H%x09%cI%x09%s").strip().split("\n")
rows = []
for line in log:
    parts = line.split("\t")
    if len(parts) < 3:
        continue
    sha, when, subj = parts
    files = [f for f in git("show", "--name-only", "--format=", sha).strip().split("\n") if f]
    if not files:
        continue
    content_only = all(f.startswith("content/") and f.endswith(".md") for f in files)
    docs_only = all(f.endswith(".md") and not f.startswith("content/") for f in files)
    rows.append({"sha": sha, "short": sha[:7], "at": when, "t": ts(when), "subj": subj,
                 "n": len(files), "content_only": content_only, "docs_only": docs_only})

content = sorted([r for r in rows if r["content_only"]], key=lambda r: r["t"])
docs = [r for r in rows if r["docs_only"]]

# 3. how long each content merge waited for the next deploy
lag = []
for r in content:
    nxt = next((t for t in dep_times if t > r["t"]), None)
    if nxt:
        lag.append({"short": r["short"], "at": r["at"], "subj": r["subj"],
                    "minutes": (nxt - r["t"]).total_seconds() / 60.0,
                    "triggered_own": r["sha"] in dep_sha})

minutes = sorted(x["minutes"] for x in lag)
out = {
    "window": {"since": SINCE, "deploy_runs": len(dep_times)},
    "deploy_run_minutes": {
        "n": len(durations),
        "min": round(durations[0], 1) if durations else None,
        "median": round(statistics.median(durations), 1) if durations else None,
        "max": round(durations[-1], 1) if durations else None,
    },
    "commits": {"total": len(rows), "content_only": len(content), "docs_only": len(docs)},
    "content_merges_waiting_for_an_unrelated_deploy": sum(1 for x in lag if not x["triggered_own"]),
    "lag_minutes": {
        "n": len(minutes),
        "min": round(minutes[0], 1),
        "median": round(statistics.median(minutes), 1),
        "mean": round(sum(minutes) / len(minutes), 1),
        "max": round(minutes[-1], 1),
        "total_hours": round(sum(minutes) / 60.0, 1),
        "over_30_min": sum(1 for m in minutes if m > 30),
        "over_60_min": sum(1 for m in minutes if m > 60),
    },
    "entries": lag,
}
json.dump(out, open("results.json", "w"), indent=2)

print(json.dumps({k: v for k, v in out.items() if k != "entries"}, indent=2))
print("\nper-entry lag:")
for x in sorted(lag, key=lambda y: -y["minutes"]):
    print("  %s %s %6.0f min  own_deploy=%s  %s"
          % (x["short"], x["at"][:16], x["minutes"], x["triggered_own"], x["subj"][:48]))
