# Public Teaching Site (`teaching-site`)

Permanent, term-agnostic public course site for Matty Wegehaupt at Lawrence University.

- **Data owns the site:** edit `terms/active.json`, `terms/<term>/term.json`, and `terms/<term>/<slug>/course.json`. Never hand-edit generated `index.html` or `<term>/<slug>/index.html`.
- **Build:** `python3 build.py --strict`
- **New term:** `python3 new-term.py <term-id> "<Label>" <start> <end>`
- **Daily lesson pages:** use `kit/lesson.css` + `kit/lesson.js` (light-only, sans-serif, projector large-text mode, B&W print).
- **Privacy wall:** zero student names, zero photos, zero instructor notes, zero private HQ URLs, zero local file paths. Enforced by `build.py --strict`.
