#!/usr/bin/env python3
"""Scaffold a new term folder inside teaching-site without creating a new repo.

    python3 new-term.py spring-2027 "Spring 2027" 2027-03-29 2027-06-04
"""
import argparse
import datetime as dt
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent


def fmt_long(iso):
    d = dt.date.fromisoformat(iso)
    return d.strftime("%B %-d, %Y")


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("term_id", help="Slug like spring-2027")
    ap.add_argument("name", help='Display name like "Spring 2027"')
    ap.add_argument("starts", help="YYYY-MM-DD")
    ap.add_argument("ends", help="YYYY-MM-DD")
    args = ap.parse_args(argv)

    term_dir = ROOT / "terms" / args.term_id
    if term_dir.exists():
        sys.exit(f"{term_dir} already exists")
    term_dir.mkdir(parents=True)
    term_json = {
        "term": args.term_id,
        "name": args.name,
        "starts": args.starts,
        "ends": args.ends,
        "startsLabel": fmt_long(args.starts),
        "endsLabel": fmt_long(args.ends),
        "calendarSource": "https://www.lawrence.edu/academics/trimester-schedule/",
        "noClassDates": [],
        "courseOrder": [],
    }
    (term_dir / "term.json").write_text(json.dumps(term_json, indent=2) + "\n")
    print(f"Created {term_dir / 'term.json'}. Add courses under {term_dir}/<slug>/course.json and list them in courseOrder.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
