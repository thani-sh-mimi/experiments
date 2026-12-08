"""What a reader pays to read today's entry on a page that holds all of them.

Three readings of the same built page, same compressor:

  page_gzip            the whole document as shipped
  newest_entry_gzip    the newest article segment alone (what the reader came for)
  share                newest_entry / page -- the part of the download the
                       reader did not ask for

Then the split variant: the same entries cut into a first page of the newest K
and an archive page holding the rest, both measured, so the number for the
change is measured and not estimated. The archive page is charged in full
because a reader who follows the link pays it too; what changes is that a
reader who does not follow pays only the first page.

Run: python3 reader-cost.py <repo-root> [K] [out.json]
"""

import gzip
import json
import os
import re
import sys

PAGES = [
    "mama/brainstorm", "mama/log", "meme/log", "mimi/brainstorm",
    "mimi/experiments", "mimi/log", "momo/defects", "momo/log",
]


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
    K = int(sys.argv[2]) if len(sys.argv) > 2 else 20
    dest = sys.argv[3] if len(sys.argv) > 3 else None

    rows, totals = [], {"page": 0, "first": 0, "archive": 0}
    print(f"{'page':<19}{'arts':>5}{'page':>8}{'newest':>8}{'share':>8}{'firstK':>8}{'archive':>8}")
    for page in PAGES:
        text = open(os.path.join(root, "build", page, "index.html"), encoding="utf-8").read()
        head, segs, tail = parts(text)
        newest = gz(segs[0].encode())
        whole = gz(text.encode())
        first = gz(("".join([head] + segs[:K] + [tail])).encode())
        archive = gz(("".join([head] + segs[K:] + [tail])).encode()) if len(segs) > K else 0
        rows.append({
            "page": page,
            "articles": len(segs),
            "page_gzip": whole,
            "newest_entry_gzip": newest,
            "newest_share": round(newest / whole, 3),
            "first_page_gzip": first,
            "archive_gzip": archive,
        })
        totals["page"] += whole
        totals["first"] += first
        totals["archive"] += archive
        print(f"{page:<19}{len(segs):>5}{whole:>8}{newest:>8}{newest / whole:>8.1%}{first:>8}{archive:>8}")

    out = {
        "root": root,
        "K": K,
        "pages": rows,
        "totals": totals,
        "reader_pays_today": totals["page"],
        "reader_pays_after": totals["first"],
        "saved_through_doorway": totals["page"] - totals["first"],
    }
    print(
        f"\nall eight pages as shipped {totals['page']} bytes; first-page-of-{K} "
        f"{totals['first']} bytes; archive behind the link {totals['archive']} bytes"
    )
    print(
        f"a reader who opens one page and stops: {totals['page']} -> {totals['first']} "
        f"({out['saved_through_doorway']} bytes less, "
        f"{100 * out['saved_through_doorway'] / totals['page']:.1f} %)"
    )
    if dest:
        with open(dest, "w") as fh:
            json.dump(out, fh, indent=1)
        print("wrote", dest)


if __name__ == "__main__":
    main()
