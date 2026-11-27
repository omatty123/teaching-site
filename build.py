#!/usr/bin/env python3
"""Build the permanent public teaching site from terms/<term>/<slug>/course.json.

    python3 build.py           # build all configured terms
    python3 build.py --strict  # also run strict privacy & boundary checks

Nothing outside terms/, kit/, and images/ is hand-edited. Adding a new term is
one folder under terms/<term>/ and one entry in terms/active.json.
"""
import argparse
import datetime as dt
import hashlib
import html
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parent
KIT = ROOT / "kit"
TERMS = ROOT / "terms"

e = lambda v: html.escape(str(v or ""), quote=True)

FORBIDDEN_PUBLIC_PATTERNS = [
    (r"/Users/", "local filesystem path"),
    (r"teaching-hq\.pages\.dev", "private Teaching HQ URL"),
    (r"teaching-fall-2026-roster\.pages\.dev", "private Fall roster/HQ URL"),
    (r"private-data/", "private-data path"),
    (r"students\.json", "student roster JSON"),
    (r"attendance\.html", "attendance link"),
]


def asset_hash(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()[:10]


def short_date(iso):
    d = dt.date.fromisoformat(iso)
    return d.strftime("%a %b ") + str(d.day)


def long_date(iso):
    d = dt.date.fromisoformat(iso)
    return d.strftime("%A, %B ") + str(d.day)


def date_range(a, b):
    x, y = dt.date.fromisoformat(a), dt.date.fromisoformat(b)
    if x.month == y.month:
        return f"{x.strftime('%b')} {x.day}–{y.day}"
    return f"{x.strftime('%b')} {x.day} – {y.strftime('%b')} {y.day}"


def due_label(stamp):
    d = dt.datetime.fromisoformat(stamp)
    hour = d.strftime("%I:%M %p").lstrip("0").replace(":00", "").lower()
    return d.strftime("%a %b ") + str(d.day) + " · " + hour


def chips(items):
    return "".join(
        f'<a class="ft-chip" href="{e(m["href"])}">{e(m["label"])}</a>'
        for m in (items or [])
        if m.get("href")
    )


def page_head(site, *, title, description, og_image, rel="", og_path=""):
    base = site["baseUrl"].rstrip("/")
    css_v = asset_hash(KIT / "site.css")
    return f"""<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(title)}</title>
<link rel="icon" type="image/svg+xml" href="{rel}favicon.svg">
<meta name="description" content="{e(description)}">
<meta property="og:title" content="{e(title)}">
<meta property="og:description" content="{e(description)}">
<meta property="og:type" content="website">
<meta property="og:url" content="{base}/{og_path}">
<meta property="og:image" content="{base}/{og_image}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{e(title)}">
<meta name="twitter:description" content="{e(description)}">
<meta name="twitter:image" content="{base}/{og_image}">
<link rel="stylesheet" href="{rel}kit/site.css?v={css_v}">"""


def build_course_home(site, term, course, root=ROOT):
    slug = course["slug"]
    term_id = term["term"]
    m = course["meeting"]
    reg = course["registrar"]
    sched = course["schedule"]
    today = dt.date.today().isoformat()
    nxt = next((s for s in sched if s["date"] >= today), sched[-1])
    assigns = course.get("assignments") or []
    due = next((a for a in assigns if a["due"][:10] >= today), assigns[-1]) if assigns else None

    units = {u["key"]: dict(u, days=[]) for u in course["units"]}
    for s in sched:
        units[s["unit"]]["days"].append(s)

    no_class = {x["date"]: x["label"] for x in term.get("noClassDates", [])}

    def day_row(s):
        cls = "ft-day" + (" is-past" if s["date"] < nxt["date"] else "") + (" is-next" if s is nxt else "")
        detail_html = f"<span>{e(s['detail'])}</span>" if s.get("detail") else ""
        row = (
            f'<li class="{cls}" data-date="{e(s["date"])}">'
            f'<span class="ft-date">{e(short_date(s["date"]))}</span>'
            f'<span class="ft-what"><strong>{e(s["topic"])}</strong>{detail_html}</span>'
            f'<span class="ft-mats">{chips(s.get("materials", []))}</span>'
            f"</li>"
        )
        # Insert Mid-Term Reading Period notice immediately after Tue Feb 9 if present.
        if s["date"] == "2027-02-09" and "2027-02-11" in no_class:
            row += (
                '<li class="ft-day is-break">'
                '<span class="ft-date">Thu Feb 11</span>'
                f'<span class="ft-what"><strong>{e(no_class["2027-02-11"])}</strong></span>'
                "</li>"
            )
        return row

    unit_blocks = []
    for u in units.values():
        if not u["days"]:
            continue
        first, last = u["days"][0]["date"], u["days"][-1]["date"]
        is_open = first <= nxt["date"] <= last
        n_cls = len(u["days"])
        extra = f'<p class="ft-unit-mats">Unit resources: {chips(u.get("materials"))}</p>' if u.get("materials") else ""
        unit_blocks.append(
            f'<details class="ft-unit" data-start="{e(first)}" data-end="{e(last)}"{" open" if is_open else ""}>'
            f'<summary><span class="ft-unit-dates">{e(date_range(first, last))}</span>'
            f'<span class="ft-unit-title"><strong>{e(u["title"])}</strong></span>'
            f'<span class="ft-unit-count">{n_cls} class{"es" if n_cls != 1 else ""}</span></summary>'
            f'<ol class="ft-days">{"".join(day_row(d) for d in u["days"])}</ol>{extra}</details>'
        )

    assign_items = []
    for a in assigns:
        cls = "ft-assign" + (" is-past" if a["due"][:10] < today else "") + (" is-due" if a is due else "")
        note_html = f"<span>{e(a['note'])}</span>" if a.get("note") else ""
        inner = f'<span class="ft-assign-due">{e(due_label(a["due"]))}</span><strong>{e(a["label"])}</strong>{note_html}'
        body = f'<a href="{e(a["href"])}">{inner}</a>' if a.get("href") else f'<div class="assign-row">{inner}</div>'
        assign_items.append(f'<li class="{cls}" data-due="{e(a["due"])}">{body}</li>')

    standing = "".join(f'<a href="{e(l["href"])}">{e(l["label"])}</a>' for l in course.get("standingLinks", []))
    banner = course["theme"]["banner"]
    rel = "../../"
    js_v = asset_hash(KIT / "course-timeline.js")
    client_data = json.dumps({
        "schedule": [
            {"date": s["date"], "topic": s["topic"], "detail": s.get("detail", ""), "materials": s.get("materials", [])}
            for s in sched
        ],
        "assignments": assigns,
        "classEnd": m["end"],
    }, ensure_ascii=False).replace("</", "<\\/")

    due_html = ""
    if due:
        due_link = (
            f'<a id="ft-due-link" href="{e(due["href"])}"><strong id="ft-due-label">{e(due["label"])}</strong></a>'
            if due.get("href")
            else f'<strong id="ft-due-label">{e(due["label"])}</strong>'
        )
        due_html = (
            f'<aside class="now-panel due-panel" aria-labelledby="ft-due-h">'
            f'<p class="panel-label" id="ft-due-h">Upcoming</p>'
            f"{due_link}"
            f'<p id="ft-due-when">{e(due_label(due["due"]))}</p>'
            f'<p id="ft-due-note">{e(due.get("note", ""))}</p>'
            f"</aside>"
        )

    out_html = f"""<!doctype html>
<html lang="en">
<head>
{page_head(site, title=f"{course['code']} · {course['title']} · {term['name']}",
           description=course["description"], og_image=banner["src"], rel=rel,
           og_path=f"{term_id}/{slug}/")}
</head>
<body style="--course:{e(course['theme']['color'])}">
<a class="skip-link" href="#main">Skip to schedule</a>
<nav class="crumb" aria-label="Breadcrumb"><a href="{rel}">&larr; Back to {e(term['name'])} courses</a><span>{e(course['displayCode'])} · {e(term['name'])}</span></nav>
<div class="wrap" id="main">
  <header class="course-head">
    <div>
      <h1>{e(course['title'])}</h1>
      <p class="term-meta">{e(course['displayCode'])} · {e(term['name'])} · {e(m['daysLabel'])}, {e(m['timeLabel'])} · {e(m['location'])}</p>
    </div>
    <figure class="course-head-thumb">
      <img src="{rel}{e(banner['src'])}" alt="{e(banner['alt'])}" style="object-position:{e(banner.get('position', 'center'))}">
      <figcaption>{e(banner['credit'])}</figcaption>
    </figure>
  </header>

  <div class="now-grid">
    <section class="now-panel" aria-labelledby="ft-next-date">
      <p class="panel-label" id="ft-next-date">Next class · {e(long_date(nxt['date']))}</p>
      <h2 id="ft-next-topic">{e(nxt['topic'])}</h2>
      <p id="ft-next-detail">{e(nxt.get('detail', ''))}</p>
      <p class="chip-row" id="ft-next-mats">{chips(nxt.get('materials', []))}</p>
    </section>
    {due_html}
  </div>

  <nav class="standing-bar" aria-label="Course links">{standing}</nav>

  <div class="timeline-layout">
    <section aria-labelledby="term-heading">
      <h2 id="term-heading">Schedule ({len(sched)} regular meetings)</h2>
      {"".join(unit_blocks)}
    </section>
    <aside class="side-col">
      <section aria-labelledby="assign-heading">
        <h2 id="assign-heading">{e(course.get("assignmentsHeading", "Assignments"))}</h2>
        <ol class="ft-assigns">{"".join(assign_items)}</ol>
      </section>
      <section class="course-record" aria-labelledby="record-heading">
        <h2 id="record-heading">Course record</h2>
        <dl>
          <div><dt>Instructor</dt><dd>{e(" · ".join(reg["instructors"]))}</dd></div>
          <div><dt>Meets</dt><dd>{e(m["daysLabel"])}<br>{e(m["timeLabel"])} · {e(m["location"])}</dd></div>
          <div><dt>Term</dt><dd>{e(term["startsLabel"])} – {e(term["endsLabel"])}</dd></div>
          <div><dt>Credits</dt><dd>{e(reg["credits"])} · CRN {e(reg["crn"])}</dd></div>
        </dl>
      </section>
    </aside>
  </div>

  <footer class="site-footer">
    <span>{e(course['displayCode'])} · {e(term['name'])} · {e(site['institution'])}</span>
    <a href="{rel}">Back to {e(term['name'])} courses</a>
  </footer>
</div>
<script type="application/json" id="ft-data">{client_data}</script>
<script src="{rel}kit/course-timeline.js?v={js_v}"></script>
</body>
</html>
"""
    out_dir = root / term_id / slug
    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / "index.html"
    out_path.write_text(out_html)

    # Fixed Canvas redirect for today's lesson page (falls back to course home).
    lesson_pages = [
        {"date": s["date"], "href": mat["href"]}
        for s in sched
        for mat in (s.get("materials") or [])
        if mat.get("label") == "Class page"
    ]
    today_html = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Today's class · {e(course['code'])}</title><link rel="icon" href="{rel}favicon.svg">
<noscript><meta http-equiv="refresh" content="0; url=./"></noscript></head>
<body style="font:16px system-ui,sans-serif;padding:24px"><p><a id="go" href="./">Open today's class</a></p>
<script>(function(){{var p={json.dumps(lesson_pages)};var t=new Date().toLocaleDateString('en-CA',{{timeZone:'America/Chicago'}});
var h='./';for(var i=0;i<p.length;i++){{if(p[i].date>=t){{h=p[i].href;break;}}}}
document.getElementById('go').href=h;location.replace(h);}})();</script></body></html>
"""
    (out_dir / "today.html").write_text(today_html)
    return out_path


def build_term_index(site, term, courses, root=ROOT):
    term_id = term["term"]
    today = dt.date.today().isoformat()
    cards = []
    week_rows = []
    soonest = None

    for c in courses:
        slug = c["slug"]
        m = c["meeting"]
        banner = c["theme"]["banner"]
        nxt = next((s for s in c["schedule"] if s["date"] >= today), c["schedule"][-1])
        if soonest is None or nxt["date"] < soonest[0]["date"]:
            soonest = (nxt, c)
        links = [f'<a href="{e(term_id)}/{e(slug)}/">Course page</a>']
        for l in c.get("standingLinks", []):
            links.append(f'<a href="{e(l["href"])}">{e(l["label"])}</a>')
        cards.append(f"""
<article class="course-card" style="--course:{e(c['theme']['color'])}">
  <div class="course-card-img" style="background-image:url('{e(banner['src'])}');background-position:{e(banner.get('position', 'center'))}" role="img" aria-label="{e(banner['alt'])}"></div>
  <div class="course-card-body">
    <span class="course-code">{e(c['displayCode'])}</span>
    <h2><a href="{e(term_id)}/{e(slug)}/">{e(c['title'])}</a></h2>
    <p class="course-meets">{e(m['daysLabel'])} · {e(m['timeLabel'])} · {e(m['location'])}</p>
    <p class="course-next"><strong>Next:</strong> {e(short_date(nxt['date']))} · {e(nxt['topic'])}</p>
    <div class="course-links">{"".join(links)}</div>
  </div>
</article>""")
        week_rows.append(
            f"<tr><td><strong>{e(c['displayCode'])}</strong></td>"
            f"<td>{e(c['title'])}</td>"
            f"<td>{e(m['daysLabel'])}</td>"
            f"<td>{e(m['timeLabel'])}</td>"
            f"<td>{e(m['location'])}</td></tr>"
        )

    archives_html = "".join(
        f'<li><a href="{e(a["href"])}">{e(a["label"])}</a></li>'
        for a in site.get("archives", [])
    )
    first_img = courses[0]["theme"]["banner"]["src"]
    next_strip = ""
    if soonest:
        s_row, s_course = soonest
        next_strip = (
            f'<section class="next-strip" aria-label="Next meeting">'
            f'<div><strong>Next class: {e(s_course["code"])} · {e(long_date(s_row["date"]))}</strong>'
            f'<p>{e(s_row["topic"])} · {e(s_row.get("detail", ""))}</p></div>'
            f'<a href="{e(term_id)}/{e(s_course["slug"])}/">Open course page &rarr;</a>'
            f"</section>"
        )

    index_html = f"""<!doctype html>
<html lang="en">
<head>
{page_head(site, title=f"{term['name']} Courses · Matty Wegehaupt",
           description=f"Public course homes, schedules, and links for {term['name']} at {site['institution']}.",
           og_image=first_img, rel="", og_path="")}
</head>
<body>
<a class="skip-link" href="#courses">Skip to courses</a>
<div class="wrap" id="courses">
  <header class="term-head">
    <h1>{e(term['name'])} Courses</h1>
    <p class="term-meta">{e(site['institution'])} · {e(term['startsLabel'])} – {e(term['endsLabel'])}</p>
  </header>

  {next_strip}

  <div class="course-grid">{"".join(cards)}</div>

  <section class="section-block" aria-labelledby="sched-h">
    <h2 id="sched-h">Weekly schedule</h2>
    <table class="week-table">
      <thead><tr><th scope="col">Course</th><th scope="col">Title</th><th scope="col">Days</th><th scope="col">Time</th><th scope="col">Room</th></tr></thead>
      <tbody>{"".join(week_rows)}</tbody>
    </table>
  </section>

  <section class="section-block" aria-labelledby="arch-h">
    <h2 id="arch-h">Past terms</h2>
    <ul class="archive-list">{archives_html}</ul>
  </section>

  <footer class="site-footer">
    <span>Matty Wegehaupt · {e(site['institution'])}</span>
    <span>{e(term['name'])}</span>
  </footer>
</div>
</body>
</html>
"""
    out_path = root / "index.html"
    out_path.write_text(index_html)
    return out_path


def strict_privacy_check(files):
    problems = []
    for path in files:
        text = Path(path).read_text(encoding="utf-8", errors="replace")
        for pat, label in FORBIDDEN_PUBLIC_PATTERNS:
            if re.search(pat, text, re.I):
                problems.append(f"{path}: contains forbidden {label} ({pat})")
    return problems


def build_all(root=ROOT, strict=False):
    site = json.loads((root / "terms/active.json").read_text())
    current_id = site["current"]
    built = []
    for term_id in site["terms"]:
        term = json.loads((root / "terms" / term_id / "term.json").read_text())
        courses = []
        for slug in term["courseOrder"]:
            course = json.loads((root / "terms" / term_id / slug / "course.json").read_text())
            built.append(build_course_home(site, term, course, root=root))
            courses.append(course)
        if term_id == current_id:
            built.append(build_term_index(site, term, courses, root=root))
    if strict:
        probs = strict_privacy_check(built)
        if probs:
            raise RuntimeError("Strict public boundary check failed:\n  - " + "\n  - ".join(probs))
    return built


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--strict", action="store_true")
    args = ap.parse_args(argv)
    built = build_all(strict=args.strict)
    for p in built:
        print(f"built {p.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
