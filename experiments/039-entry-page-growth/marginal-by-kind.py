"""Marginal gzip cost of one entry, measured per kind.

An entry page grows by the entries of its own kind, so the cost of the next one
has to come from the same kind. Compressing one entry alone over-counts (the
repeated framing markup collapses inside a real page); compressing the same
entry twice under-counts. So: build the real page head and tail once, then
measure gzip(head + n distinct same-kind entries + tail) as n walks up, and
report the mean slope over windows of W.

Run: python3 marginal-by-kind.py <repo-root> [out.json]
"""

import gzip
import json
import random
import re
import statistics
import sys

REF = os.environ.get("TREE_REF", "origin/main")

KIND_PAGES = {
    "log": ["mama/log", "meme/log", "mimi/log", "momo/log"],
    "brainstorm": ["mama/brainstorm", "mimi/brainstorm"],
    "experiments": ["mimi/experiments"],
    "defects": ["momo/defects"],
}
W = 20


def gz(data: bytes) -> int:
    return len(gzip.compress(data, 9))


def parts(text: str):
    starts = [m.start() for m in re.finditer(r"<article", text)]
    head = text[: starts[0]]
    segs = [
        text[starts[i]: starts[i + 1] if i + 1 < len(starts) else len(text)]
        for i in range(len(starts))
    ]
    end = segs[-1].rfind("</article>") + len("</article>")
    tail = segs[-1][end:]
    segs[-1] = segs[-1][:end]
    return head, segs, tail


def main() -> None:
    root = sys.argv[1]
    dest = sys.argv[2] if len(sys.argv) > 2 else None
    result = {"root": root, "window": W, "kinds": {}}
    print(f"{'kind':<14}{'pool':>6}{'B/entry':>10}{'sd':>7}{'raw/entry':>11}  (gzip)")
    for kind, pages in KIND_PAGES.items():
        head = tail = None
        pool, seen = [], set()
        raw_bytes = []
        for page in pages:
            text = open(f"{root}/build/{page}/index.html", encoding="utf-8").read()
            h, segs, t = parts(text)
            head = head or h
            tail = tail or t
            for s in segs:
                k = hash(s)
                if k not in seen:
                    seen.add(k)
                    pool.append(s)
                    raw_bytes.append(len(s.encode()))
        random.Random(11).shuffle(pool)
        w = max(5, min(W, len(pool) // 3))
        sizes = [gz("".join([head] + pool[:n] + [tail]).encode()) for n in range(len(pool) + 1)]
        windows = [(sizes[n + w] - sizes[n]) / w for n in range(0, len(pool) - w + 1)]
        row = {
            "pages": pages,
            "pool": len(pool),
            "window": w,
            "marginal_gzip_per_entry": round(statistics.mean(windows), 1),
            "marginal_sd": round(statistics.stdev(windows), 1),
            "windows": [round(w, 1) for w in windows],
            "raw_per_entry_mean": round(statistics.mean(raw_bytes)),
            "gzip_ratio": round(statistics.mean(windows) / statistics.mean(raw_bytes), 3),
        }
        result["kinds"][kind] = row
        print(
            f"{kind:<14}{len(pool):>6}{row['marginal_gzip_per_entry']:>10}"
            f"{row['marginal_sd']:>7}{row['raw_per_entry_mean']:>11}"
        )
    if dest:
        with open(dest, "w") as fh:
            json.dump(result, fh, indent=1)
        print("\nwrote", dest)


if __name__ == "__main__":
    main()
