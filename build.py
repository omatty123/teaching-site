#!/usr/bin/env python3
"""Build the permanent public teaching site from terms/<term>/<slug>/course.json.

    python3 build.py           # build all configured terms
    python3 build.py --strict  # also run strict privacy & boundary checks

Matches the Fall 2026 visual system (Today's Prep Cards + Hero B Course Timeline).
"""
import argparse
import datetime as dt
import hashlib
import html
import json
from pathlib import Path
import re
import sys
from zoneinfo import ZoneInfo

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

DAY_NAMES = [
    ("Mon", "Monday"),
    ("Tue", "Tuesday"),
    ("Wed", "Wednesday"),
    ("Thu", "Thursday"),
    ("Fri", "Friday"),
]


def asset_hash(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()[:10]


def short_date(iso):
    d = dt.date.fromisoformat(iso)
    return d.strftime("%a %b ") + str(d.day)


def clock(hhmm):
    h, m = map(int, hhmm.split(":"))
    return f"{h % 12 or 12}:{m:02} " + ("a.m." if h < 12 else "p.m.")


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


def parse_minutes(hhmm):
    h, m = str(hhmm).split(":")
    return int(h) * 60 + int(m)


def course_gradient(theme):
    if theme.get("gradient"):
        return theme["gradient"]
    color = theme.get("color", "#7a3030")
    if color.lower() == "#7a3030":
        return "linear-gradient(135deg, #542020 0%, #873a3a 100%)"
    if color.lower() == "#245a8d":
        return "linear-gradient(135deg, #173f67 0%, #2d689f 100%)"
    if color.lower() == "#2d5a50":
        return "linear-gradient(135deg, #17352e 0%, #3f6a60 100%)"
    return f"linear-gradient(135deg, {color} 0%, {color} 100%)"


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
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&family=Outfit:wght@400;500;600;700&display=swap" rel="stylesheet">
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
        cur_cls = " is-current" if is_open else ""
        n_cls = len(u["days"])
        extra = f'<p class="ft-unit-mats">Across the unit: {chips(u.get("materials"))}</p>' if u.get("materials") else ""
        unit_blocks.append(
            f'<details class="ft-unit{cur_cls}" data-start="{e(first)}" data-end="{e(last)}"{" open" if is_open else ""}>'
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

    due_block = ""
    if due:
        due_link = (
            f'<a id="ft-due-link" href="{e(due["href"])}"><strong id="ft-due-label">{e(due["label"])}</strong></a>'
            if due.get("href")
            else f'<strong id="ft-due-label">{e(due["label"])}</strong>'
        )
        due_block = (
            f'<p class="ft-date-label" id="ft-due-h">Upcoming</p>'
            f"{due_link}"
            f'<p class="ft-due-when" id="ft-due-when">{e(due_label(due["due"]))}</p>'
            f'<p class="ft-due-note" id="ft-due-note">{e(due.get("note", ""))}</p>'
        )

    out_html = f"""<!doctype html>
<html lang="en">
<head>
{page_head(site, title=f"{course['code']} · {course['title']} · {term['name']}",
           description=course["description"], og_image=banner["src"], rel=rel,
           og_path=f"{term_id}/{slug}/")}
</head>
<body class="ft-page" style="--course:{e(course['theme']['color'])}">
<a class="skip-link" href="#main">Skip to schedule</a>
<nav class="ft-crumb" aria-label="Breadcrumb"><a href="{rel}">&larr; All {e(term['name'])} courses</a><span>{e(course['displayCode'])} · {e(term['name'])}</span></nav>

<header class="ft-hero" style="background-image:url('{rel}{e(banner['src'])}');background-position:{e(banner.get('position', 'center 38%'))}">
  <div class="ft-day-lead">
    <p class="ft-date-label" id="ft-next-date">Next class · {e(long_date(nxt['date']))}</p>
    <h1 id="ft-next-topic">{e(nxt['topic'])}</h1>
    <p class="ft-day-detail" id="ft-next-detail">{e(nxt.get('detail', ''))}</p>
    <p class="ft-day-links" id="ft-next-mats">{chips(nxt.get('materials', []))}</p>
  </div>
  <aside class="ft-due-b" aria-labelledby="ft-due-h">
    {due_block}
    <p class="ft-course-line">{e(course['code'])} · {e(course['title'])}<br>{e(m['daysLabel'])} · {e(m['timeLabel'])} · {e(m['shortLocation'])}</p>
  </aside>
</header>

<nav class="ft-standing" aria-label="Course links">{standing}</nav>

<main class="ft-main" id="main">
  <section class="ft-term" aria-labelledby="term-heading">
    <h2 id="term-heading">The term, unit by unit</h2>
    {"".join(unit_blocks)}
  </section>
  <aside class="ft-side">
    <section aria-labelledby="assign-heading">
      <h2 id="assign-heading">{e(course.get("assignmentsHeading", "Assignments"))}</h2>
      <ol class="ft-assigns">{"".join(assign_items)}</ol>
    </section>
    <section class="ft-record" aria-labelledby="record-heading">
      <h2 id="record-heading">Course record</h2>
      <dl>
        <div><dt>Instructor</dt><dd>{e(" · ".join(reg["instructors"]))}</dd></div>
        <div><dt>Meets</dt><dd>{e(m["daysLabel"])}<br>{e(m["timeLabel"])} · {e(m["location"])}</dd></div>
        <div><dt>Term</dt><dd>{e(term["startsLabel"])} – {e(term["endsLabel"])}</dd></div>
        <div><dt>Credits</dt><dd>{e(reg["credits"])} · CRN {e(reg["crn"])}</dd></div>
      </dl>
    </section>
  </aside>
</main>

<footer class="site-footer">
  <span>{e(course['displayCode'])} · {e(term['name'])} · {e(site['institution'])}</span>
  <a href="{rel}">All {e(term['name'])} courses</a>
</footer>
<script type="application/json" id="ft-data">{client_data}</script>
<script src="{rel}kit/course-timeline.js?v={js_v}"></script>
</body>
</html>
"""
    out_dir = root / term_id / slug
    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / "index.html"
    out_path.write_text(out_html)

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
    (out_dir / "next.html").write_text(build_next(site, term, course, rel))
    return out_path


def build_next(site, term, course, rel):
    """next.html: the next class by date, for the box on the Canvas home page (Canvas blocks scripts in its own files)."""
    meet = course["meeting"]
    end = dt.time.fromisoformat(meet["end"])
    start = meet["timeLabel"].split("–")[0]
    labels = r"(?:^| )(Textbook|Primary sources|Secondary reading|In class|Platebook|Due): "

    def section(day, when, topic, detail):
        d = dt.date.fromisoformat(day)
        until = dt.datetime.combine(d, end, ZoneInfo("America/Chicago")).isoformat()
        parts = re.split(labels, detail or "")
        body = f"<p>{e(parts[0])}</p>" if parts[0] else ""
        body += "".join(f"<p><strong>{k}:</strong> {e(v)}</p>" for k, v in zip(parts[1::2], parts[2::2]))
        return f'<section data-until="{until}" hidden><p class="date">{long_date(day)} · {e(when)}</p><h1>{e(topic)}</h1>{body}</section>'

    days = [(s["date"], f'{start} · {meet["location"]}', s["topic"], s.get("detail")) for s in course["schedule"]]
    days += [(x["date"], "No class", x["label"], "") for x in term.get("noClassDates", [])
             if dt.date.fromisoformat(x["date"]).strftime("%a") in meet["days"]]
    days.sort()
    last = max(s["date"] for s in course["schedule"])
    later = "".join(
        f'<p>{e(a["label"])}: due {long_date(a["due"][:10])}, {clock(a["due"][11:16])}</p>'
        for a in course.get("assignments", []) if a["due"][:10] > last
    )
    head = page_head(site, title=f'What’s next · {course["code"]}', description=f'The next {course["code"]} class.',
                     og_image=course["theme"]["banner"]["src"], rel=rel, og_path=f'{term["term"]}/{course["slug"]}/next.html').split('<link rel="preconnect"')[0]
    return f"""<!doctype html>
<html lang="en"><head>{head}<style>body{{margin:0;background:#f7f1ef;color:#241f1e;font:15px/1.4 "Helvetica Neue",Helvetica,Arial,sans-serif}}h1{{font-size:19px;line-height:1.25;margin:2px 0 5px}}p{{margin:0 0 4px}}.date{{font-size:14px;color:{e(course["theme"]["color"])};font-weight:bold}}</style></head>
<body><noscript><p><a href="./" target="_blank">Every class, day by day</a></p></noscript>
{"".join(section(*x) for x in days)}<section data-until="end" hidden><p>Our last class was {long_date(last)}.</p>{later}</section>
<script>const s=[...document.querySelectorAll("section")];(s.find(x=>Date.parse(x.dataset.until)>Date.now())||s[s.length-1]).hidden=false;</script></body></html>
"""


def build_weekly_schedule(term, courses):
    """Build Fall-style visual Mon-Fri block schedule + mobile list + key term dates."""
    term_id = term["term"]
    start_hour = 10
    end_hour = 14
    for c in courses:
        s_min = parse_minutes(c["meeting"]["start"])
        e_min = parse_minutes(c["meeting"]["end"])
        start_hour = min(start_hour, s_min // 60)
        end_hour = max(end_hour, (e_min + 59) // 60)
    px_per_hour = 46
    track_h = (end_hour - start_hour) * px_per_hour + 18

    time_labels = "".join(
        f'<span class="time-label" style="top:{(h - start_hour) * px_per_hour}px">'
        f'{(h if h <= 12 else h - 12)}:00</span>'
        for h in range(start_hour, end_hour + 1)
    )

    desktop_cols = []
    mobile_days = []
    for short_d, full_d in DAY_NAMES:
        blocks = []
        mblocks = []
        for c in courses:
            m = c["meeting"]
            if short_d not in m.get("days", []):
                continue
            s_min = parse_minutes(m["start"])
            e_min = parse_minutes(m["end"])
            top_px = round((s_min - start_hour * 60) * px_per_hour / 60)
            h_px = round((e_min - s_min) * px_per_hour / 60)
            href = f'{e(term_id)}/{e(c["slug"])}/'
            col = e(c["theme"]["color"])
            blocks.append(
                f'<a class="class-block" style="--top:{top_px}px;--height:{h_px}px;--course:{col}" '
                f'href="{href}" aria-label="{e(c["code"])}, {full_d}, {e(m["timeLabel"])}, {e(m["location"])}">'
                f'<strong>{e(c["code"])}</strong><span>{e(m["start"])}–{e(m["end"])} · {e(m["shortLocation"])}</span></a>'
            )
            mblocks.append(
                f'<a class="mobile-block" style="--course:{col}" href="{href}">'
                f'<b>{e(c["code"])}</b><span>{e(m["start"])}–{e(m["end"])} · {e(m["shortLocation"])}</span></a>'
            )
        desktop_cols.append(
            f'<div class="day-column"><div class="day-name">{short_d}</div>'
            f'<div class="day-track">{"".join(blocks)}</div></div>'
        )
        if mblocks:
            mobile_days.append(f'<div class="mobile-day"><strong>{full_d}</strong><div>{"".join(mblocks)}</div></div>')

    milestones = [
        (term["startsLabel"].replace(", 2027", ""), "Term classes begin"),
        *[(short_date(x["date"]).split(" ", 1)[1], x["label"]) for x in term.get("noClassDates", [])],
        (term["endsLabel"].replace(", 2027", ""), "Last day of classes"),
    ]
    strip = "".join(f'<div class="term-date"><strong>{e(d)}</strong>{e(lbl)}</div>' for d, lbl in milestones)

    return f"""<section class="week-panel" id="week" aria-labelledby="weekTitle">
  <div class="section-heading"><h2 id="weekTitle">Weekly schedule</h2><p>Appleton Main Campus</p></div>
  <div class="week-card" style="--track-height:{track_h}px">
    <div class="week-desktop" aria-label="{e(term['name'])} weekly schedule">
      <div class="time-column"><div class="day-name" aria-hidden="true"></div><div class="day-track" aria-hidden="true">{time_labels}</div></div>
      {"".join(desktop_cols)}
    </div>
    <div class="week-mobile">{"".join(mobile_days)}</div>
    <div class="term-strip" aria-label="Key {e(term['name'])} dates">{strip}</div>
  </div>
</section>"""


def build_term_index(site, term, courses, root=ROOT):
    term_id = term["term"]
    today = dt.date.today().isoformat()
    cards = []
    soonest = None

    for c in courses:
        slug = c["slug"]
        m = c["meeting"]
        banner = c["theme"]["banner"]
        grad = course_gradient(c["theme"])
        nxt = next((s for s in c["schedule"] if s["date"] >= today), c["schedule"][-1])
        if soonest is None or nxt["date"] < soonest[0]["date"]:
            soonest = (nxt, c)
        links = [f'<a href="{e(term_id)}/{e(slug)}/">Course home</a>']
        for l in c.get("standingLinks", []):
            links.append(f'<a href="{e(l["href"])}">{e(l["label"])}</a>')
        cards.append(f"""
<article class="course-dispatch" style="--course:{e(c['theme']['color'])};--course-gradient:{e(grad)}">
  <figure class="dispatch-image">
    <img src="{e(banner['src'])}" alt="{e(banner['alt'])}" style="object-position:{e(banner.get('position', 'center 38%'))}">
    <figcaption>{e(banner['credit'])}</figcaption>
  </figure>
  <div class="dispatch-identity">
    <h3>{e(c['title'])}</h3>
    <p class="course-code">{e(c['displayCode'])}</p>
    <p>{e(m['daysLabel'])} · {e(m['timeLabel'])} · {e(m['location'])}</p>
  </div>
  <nav class="dispatch-links" aria-label="{e(c['code'])} destinations">{"".join(links)}</nav>
  <div class="dispatch-session">
    <span>Next meeting</span>
    <strong>{e(short_date(nxt['date']))}</strong>
    <p>{e(nxt['topic'])}</p>
  </div>
</article>""")

    archives_html = "".join(
        f'<li><a href="{e(a["href"])}">{e(a["label"])}</a></li>'
        for a in site.get("archives", [])
    )
    first_img = courses[0]["theme"]["banner"]["src"]
    next_strip = ""
    if soonest:
        s_row, s_course = soonest
        detail = f" · {s_row['detail']}" if s_row.get("detail") else ""
        next_strip = (
            f'<section class="homepage-next" aria-labelledby="nextUpHeading">'
            f'<h2 id="nextUpHeading">Next up</h2>'
            f'<div><strong>{e(s_course["code"])} · {e(long_date(s_row["date"]))}</strong>'
            f'<p>{e(s_row["topic"])}{e(detail)}</p></div>'
            f'<a href="{e(term_id)}/{e(s_course["slug"])}/">Open course home &rarr;</a>'
            f"</section>"
        )

    week_html = build_weekly_schedule(term, courses)
    if len(courses) == 1:
        stage_html = (
            f'<div class="term-stage--single">'
            f'<div class="student-dispatches">{"".join(cards)}</div>'
            f"{week_html}"
            f"</div>"
        )
    else:
        stage_html = (
            f'<div class="student-dispatches">{"".join(cards)}</div>'
            f'<div class="week-section--below">{week_html}</div>'
        )

    index_html = f"""<!doctype html>
<html lang="en">
<head>
{page_head(site, title=f"{term['name']} Courses · Matty Wegehaupt",
           description=f"Public course homes, schedules, and links for {term['name']} at {site['institution']}.",
           og_image=first_img, rel="", og_path="")}
</head>
<body class="student-index-page">
<a class="skip-link" href="#courses">Skip to courses</a>
<header class="student-masthead">
  <p class="mast-meta">{e(site['institution'])} · {e(term['name'])}</p>
  <h1>{e(term['name'])} Courses</h1>
  <span class="mast-dates">{e(term['startsLabel'])} – {e(term['endsLabel'])}</span>
</header>
<main id="courses" class="student-index-main">
  {next_strip}
  {stage_html}
  <section class="archive-bar" aria-labelledby="arch-h">
    <h2 id="arch-h">Past terms</h2>
    <ul class="archive-list">{archives_html}</ul>
  </section>
</main>
<footer class="site-footer">
  <span>Matty Wegehaupt · {e(site['institution'])}</span>
  <span>{e(term['name'])}</span>
</footer>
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
        probs = strict_privacy_check(built + [p for p in (b.with_name("next.html") for b in built) if p.exists()])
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
