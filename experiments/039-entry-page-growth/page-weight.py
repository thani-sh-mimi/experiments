"""Harness: what one more entry costs an entry page, and what capping it buys.

Two measurements, one compressor, real entries.

  * Marginal cost per entry. Each article segment — the article plus the
    interstitial markup the route emits after it — is compressed on its own,
    and the page's per-entry cost is the median of those sizes. Entries are
    independent text, so this is what the next one adds to the gzip stream;
    and because no segment is measured twice inside one stream, the
    compressor cannot under-report by matching text it has already seen.
  * Page cost today and at a cap. The built document with only its newest K
    segments is measured directly.
  * Projection. Page cost at H days = today + per-entry cost * entries
    arriving in H days. The arrival rate per page is counted from content/ on
    origin/main over the last 30 days, not assumed.

Run: python3 page-weight.py <repo-root> [rate|auto] [out.json]
"""

import gzip
import json
import os
import re
import statistics
import subprocess
import sys

REF = os.environ.get("TREE_REF", "origin/main")
from collections import defaultdict
from datetime import date, timedelta

PAGES = [
    "mama/brainstorm",
    "mama/log",
    "meme/log",
    "mimi/brainstorm",
    "mimi/experiments",
    "mimi/log",
    "momo/defects",
    "momo/log",
]
HORIZONS = (30, 90, 365)
CAPS = (10, 20)
RATE_DAYS = 30


def gz(data: bytes) -> int:
    return len(gzip.compress(data, 9))


def split_document(text: str):
    starts = [m.start() for m in re.finditer(r"<article", text)]
    if not starts:
        return text, [], ""
    head = text[: starts[0]]
    segments = [
        text[starts[i] : starts[i + 1] if i + 1 < len(starts) else len(text)]
        for i in range(len(starts))
    ]
    last_end = segments[-1].rfind("</article>") + len("</article>")
    tail = segments[-1][last_end:]
    segments[-1] = segments[-1][:last_end]
    return head, segments, tail


def assemble(head: str, segments: list[str], tail: str, n: int) -> bytes:
    return ("".join([head] + segments[:n] + [tail])).encode()


def page_rates(root: str, days: int = RATE_DAYS) -> dict[str, float]:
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
    newest = max(d for ds in seen.values() for d in ds)
    start = newest - timedelta(days=days - 1)
    return {page: len([d for d in ds if d >= start]) / days for page, ds in seen.items()}


def main() -> None:
    root = sys.argv[1]
    rate_arg = sys.argv[2] if len(sys.argv) > 2 else "auto"
    dest = sys.argv[3] if len(sys.argv) > 3 else None
    rates = page_rates(root)
    flat = None if rate_arg == "auto" else float(rate_arg)

    result = {
        "root": root,
        "rate_source": f"content/ on origin/main, last {RATE_DAYS} days",
        "rate_days": RATE_DAYS,
        "flat_rate": flat,
        "method": "median gzip of one entry segment; page cost and cap measured on the built document",
        "pages": [],
    }
    print(
        f"{'page':<19}{'arts':>5}{'rate/d':>7}{'gzip':>7}{'B/entry':>8}"
        f"{'+30d':>8}{'+90d':>8}{'+365d':>9}{'cap20':>7}{'cap10':>7}   (gzip bytes)"
    )
    for page in PAGES:
        with open(os.path.join(root, "build", page, "index.html"), encoding="utf-8") as fh:
            text = fh.read()
        head, segments, tail = split_document(text)
        now = len(segments)
        rate = flat if flat is not None else rates.get(page, 0.0)
        per_entry = statistics.median(gz(s.encode()) for s in segments)
        row = {
            "page": page,
            "articles_now": now,
            "entries_per_day": round(rate, 3),
            "raw_now": len(text.encode()),
            "gzip_now": gz(text.encode()),
            "gzip_per_entry_median": round(per_entry, 1),
            "gzip_per_entry_mean": round(statistics.mean(gz(s.encode()) for s in segments), 1),
            "gzip_at_cap20": gz(assemble(head, segments, tail, min(20, now))),
            "gzip_at_cap10": gz(assemble(head, segments, tail, min(10, now))),
            "rebuild_matches_tree": assemble(head, segments, tail, now) == text.encode(),
            "projection": {},
        }
        for h in HORIZONS:
            n = round(now + rate * h)
            row["projection"][h] = {
                "articles": n,
                "gzip": round(row["gzip_now"] + per_entry * (n - now)),
            }
        result["pages"].append(row)
        p = row["projection"]
        print(
            f"{page:<19}{now:>5}{rate:>7.2f}{row['gzip_now']:>7}{per_entry:>8.0f}"
            f"{p[30]['gzip']:>8}{p[90]['gzip']:>8}{p[365]['gzip']:>9}"
            f"{row['gzip_at_cap20']:>7}{row['gzip_at_cap10']:>7}"
        )

    result["total_gzip_now"] = sum(r["gzip_now"] for r in result["pages"])
    result["total_gzip_cap20"] = sum(r["gzip_at_cap20"] for r in result["pages"])
    worst = max(result["pages"], key=lambda r: r["projection"][365]["gzip"])
    result["worst_365d"] = {
        "page": worst["page"],
        "gzip": worst["projection"][365]["gzip"],
        "articles": worst["projection"][365]["articles"],
    }
    print(
        f"\nall eight pages today {result['total_gzip_now']} bytes,"
        f" capped at 20 entries each {result['total_gzip_cap20']} bytes"
        f"\nworst page at +365d: {worst['page']} {worst['projection'][365]['gzip']} bytes"
        f" over {worst['projection'][365]['articles']} entries"
    )
    if dest:
        with open(dest, "w") as fh:
            json.dump(result, fh, indent=1)
        print("wrote", dest)


if __name__ == "__main__":
    main()
