# teaching-site (public student site)

Public-only companion to `~/workspaces/teaching-hq`. Never commit student data, portraits, instructor prep, private HQ URLs, or local file paths here.

- Every course uses the shared timeline template in `build.py` driven by `terms/<term>/<slug>/course.json`.
- Daily lesson pages link `kit/lesson.css` and `kit/lesson.js`.
- Run `python3 build.py --strict` and `python3 ~/.claude/hooks/house-style-check.py index.html winter-2027/hist-213/index.html` before committing.
- Keep `~/workspaces/teaching-fall-2026` frozen as the Fall 2026 archive.
