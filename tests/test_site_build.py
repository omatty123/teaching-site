"""Tests for teaching-site generator, privacy wall, and house-style compliance."""
from pathlib import Path
import subprocess
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import build


class TeachingSiteTests(unittest.TestCase):
    def test_strict_build_generates_index_and_winter_2027_course_home(self):
        built = build.build_all(root=ROOT, strict=True)
        rels = {str(p.relative_to(ROOT)) for p in built}
        self.assertIn("index.html", rels)
        self.assertIn("winter-2027/hist-213/index.html", rels)
        course_html = (ROOT / "winter-2027/hist-213/index.html").read_text()
        self.assertIn("Mid-Term Reading Period", course_html)
        self.assertIn("Schoppa", course_html)
        self.assertIn("og:image", course_html)
        self.assertIn("twitter:card", course_html)

    def test_next_box_has_every_class_in_date_order(self):
        build.build_all(root=ROOT, strict=True)
        import json, re
        box = (ROOT / "winter-2027/hist-213/next.html").read_text()
        course = json.loads((ROOT / "terms/winter-2027/hist-213/course.json").read_text())
        dates = re.findall(r'data-until="(\d{4}-\d\d-\d\d)T', box)
        self.assertEqual(dates, sorted(dates))
        self.assertTrue({s["date"] for s in course["schedule"]} <= set(dates))

    def test_map_quiz_is_complete_and_has_no_private_paths(self):
        import re
        quiz = ROOT / "winter-2027/hist-213/map-quiz"
        page = (quiz / "index.html").read_text()
        for part in re.findall(r'(?:src|href)="((?!https?:)[^"]+)"', page):
            self.assertTrue((quiz / part).is_file(), part)
        for f in [quiz / "index.html", *quiz.glob("assets/*.js"), *quiz.glob("assets/*.css")]:
            for pattern, label in build.FORBIDDEN_PUBLIC_PATTERNS:
                self.assertIsNone(re.search(pattern, f.read_text()), f"{label} in {f.name}")
        self.assertIn("map-quiz/", (ROOT / "winter-2027/hist-213/index.html").read_text())

    def test_house_style_check_clean_on_generated_pages(self):
        checker = Path.home() / ".claude/hooks/house-style-check.py"
        if not checker.is_file():
            return
        for rel in ("index.html", "winter-2027/hist-213/index.html", "winter-2027/hist-213/next.html"):
            proc = subprocess.run([sys.executable, str(checker), str(ROOT / rel)], capture_output=True, text=True)
            self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)


if __name__ == "__main__":
    unittest.main()
