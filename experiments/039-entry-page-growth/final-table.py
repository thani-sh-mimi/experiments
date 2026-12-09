"""The table the entry rests on: what a page costs now, at a year, and at a cap.

Inputs, all measured on the same built tree (aivara-se/.website, origin/main
f75460b, 2026-12-08):

  * gzip of each built entry page (this file measures it, gzip level 9)
  * entries on each page, and the arrival rate over the last 30 days counted
    from content/ on origin/main
  * the marginal gzip cost of one entry of that page's kind, from
    marginal-by-kind.py (a slope over real entries, not a single entry
    compressed alone)
  * the gzip of the same page capped at K entries, measured on the spike build
    in /root/tmp/pw-cap where the cap is actually implemented, not estimated

Run: python3 final-table.py <unbounded-build> <capped-build> [out.json] [until-date]

`until-date` pins the end of the arrival-rate window (YYYY-MM-DD). Pin it for
any figure that is published: the default follows the newest entry date, so an
entry written the same morning moves the window and every rate with it.
"""

import gzip
import json
import os
import re
import sys

REF = os.environ.get("TREE_REF", "origin/main")
from collections import defaultdict
from datetime import date, timedelta

PAGES = [
    "mama/brainstorm", "mama/log", "meme/log", "mimi/brainstorm",
    "mimi/experiments", "mimi/log", "momo/defects", "momo/log",
]
K = 20
HORIZON = 365


def gz_file(path: str) -> int:
    with open(path, "rb") as fh:
        return len(gzip.compress(fh.read(), 9))


def count_articles(path: str) -> int:
    with open(path, encoding="utf-8") as fh:
        return fh.read().count("<article")


def rates(root: str, days: int = 30, until: str | None = None) -> dict[str, float]:
    import subprocess

    cwd = os.getcwd()
    os.chdir(root)
    try:
        paths = subprocess.run(
            ["git", "ls-tree", "-r", "--name-only", REF, "content/"],
            capture_output=True, text=True, check=True,
        ).stdout.split()
        seen = defaultdict(list)
        for p in paths:
            if not p.endswith(".md"):
                continue
            parts = p.split("/")
            if len(parts) < 4:
                continue
            text = subprocess.run(
                ["git", "show", f"{REF}:{p}"],
                capture_output=True, text=True, check=True,
            ).stdout
            m = re.search(r"^date:\s*(\d{4}-\d{2}-\d{2})", text, re.M)
            if m:
                seen[f"{parts[1]}/{parts[2]}"].append(date.fromisoformat(m.group(1)))
    finally:
        os.chdir(cwd)
    newest = date.fromisoformat(until) if until else max(d for ds in seen.values() for d in ds)
    start = newest - timedelta(days=days - 1)
    return {p: len([d for d in ds if d >= start]) / days for p, ds in seen.items()}


def main() -> None:
    unbounded, capped = sys.argv[1], sys.argv[2]
    dest = sys.argv[3] if len(sys.argv) > 3 else None
    until = sys.argv[4] if len(sys.argv) > 4 else None
    per_entry = json.load(open(os.path.join(os.path.dirname(__file__), "marginal-kind.json")))
    live = rates(unbounded, until=until)

    rows = []
    print(f"{'page':<19}{'arts':>5}{'gz':>7}{'B/e':>6}{'rate/d':>7}{'+1y':>8}{'capped':>8}{'stops at':>9}")
    for page in PAGES:
        kind = page.split("/")[1]
        now_gz = gz_file(f"{unbounded}/build/{page}/index.html")
        arts = count_articles(f"{unbounded}/build/{page}/index.html")
        cap_path = f"{capped}/build/{page}/index.html"
        cap_gz = gz_file(cap_path) if os.path.exists(cap_path) else now_gz
        be = per_entry["kinds"][kind]["marginal_gzip_per_entry"]
        rate = live[page]
        n_year = arts + rate * HORIZON
        year_gz = round(now_gz + be * (n_year - arts))
        stops = round((200_000 - now_gz) / be / rate / 30.44, 1) if rate and be else None
        rows.append({
            "page": page, "kind": kind, "articles_now": arts,
            "gzip_now": now_gz, "gzip_per_entry": be, "entries_per_day": round(rate, 3),
            "gzip_at_365d": year_gz, "gzip_capped_at_20": cap_gz,
            "months_to_200kb": stops,
        })
        print(f"{page:<19}{arts:>5}{now_gz:>7}{be:>6.0f}{rate:>7.2f}{year_gz:>8}{cap_gz:>8}{stops:>8}mo")

    unbounded_year = sum(r["gzip_at_365d"] for r in rows)
    capped_total = sum(r["gzip_capped_at_20"] for r in rows)
    now_total = sum(r["gzip_now"] for r in rows)
    out = {
        "tree": {"repo": "aivara-se/.website", "commit": "f75460b", "date": "2026-12-08"},
        "cap": K,
        "horizon_days": HORIZON,
        "rate_window": f"30 days ending {until or 'the newest entry date'}",
        "pages": rows,
        "totals": {
            "gzip_now": now_total,
            "gzip_capped_at_20": capped_total,
            "gzip_at_365d_unbounded": unbounded_year,
            "ratio_year_vs_capped": round(unbounded_year / capped_total, 1),
        },
    }
    print(
        f"\nall eight pages: {now_total} today, {unbounded_year} at a year unbounded, "
        f"{capped_total} with the cap ({out['totals']['ratio_year_vs_capped']}x)"
    )
    if dest:
        json.dump(out, open(dest, "w"), indent=1)
        print("wrote", dest)


if __name__ == "__main__":
    main()
