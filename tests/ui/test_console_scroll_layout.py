# -*- coding: utf-8 -*-

"""Static contracts for the fixed console shell and the independently scrolling lists."""

import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TEMPLATE = ROOT / "templates" / "index.html"
CONSOLE_CSS = ROOT / "static" / "css" / "console.css"


def _media_block(css, header, last=False):
    """Return the text of the @media block that starts with the given header."""
    start = css.rindex(header) if last else css.index(header)
    end = css.index("\n}", start)
    return css[start:end]


class ConsoleScrollLayoutTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html = TEMPLATE.read_text(encoding="utf-8")
        cls.css = CONSOLE_CSS.read_text(encoding="utf-8")

    def test_wide_screens_use_a_fixed_shell_with_a_pinned_left_menu(self):
        shell = _media_block(self.css, "@media (min-width: 821px) {")
        for rule in (
            ".app-container { height: 100vh; height: 100dvh; overflow: hidden; }",
            ".app-workspace { min-height: 0; overflow: hidden; }",
            ".app-sidebar { overflow-y: auto; overscroll-behavior: contain; }",
            ".app-main { min-height: 0; overflow: hidden; }",
            ".app-main > .top-header { flex: 0 0 auto; }",
            ".app-main > .page-view.active { flex: 1 1 auto; min-height: 0; overflow-y: auto; }",
        ):
            with self.subTest(rule=rule):
                self.assertIn(rule, shell)
        # Narrow screens keep the natural page scroll instead of the fixed shell.
        narrow = _media_block(self.css, "@media (max-width: 820px) {")
        self.assertIn(".app-workspace { flex-direction: column; }", narrow)
        self.assertNotIn("height: 100vh", narrow)

    def test_following_lists_scroll_independently_on_wide_screens(self):
        wide = _media_block(self.css, "@media (min-width: 1041px) {")
        for rule in (
            "#view-following.active { display: flex; flex-direction: column; overflow: hidden; }",
            "#view-following .wb-following-layout { flex: 1 1 auto; width: 100%; min-height: 0; align-items: stretch; grid-template-rows: minmax(0, 1fr); }",
            "#view-following .wb-follow-users-card { position: static; align-self: stretch; max-height: none; min-height: 0; display: flex; flex-direction: column; }",
            "#view-following .wb-follow-users-card > * { flex: 0 0 auto; }",
            "#view-following .wb-follow-users-list { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }",
            "#view-following .wb-client-main { min-height: 0; grid-template-rows: minmax(0, 1fr); }",
            "#view-following .wb-feed-card { display: flex; flex-direction: column; min-height: 0; }",
            "#view-following #following-posts-list { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }",
        ):
            with self.subTest(rule=rule):
                self.assertIn(rule, wide)

    def test_narrow_screens_stack_the_panels_and_keep_the_page_scrollable(self):
        narrow = _media_block(self.css, "@media (max-width: 1040px) {", last=True)
        self.assertIn(".wb-following-layout { grid-template-columns: minmax(0, 1fr); }", narrow)
        self.assertIn(".wb-follow-users-card { position: static; max-height: none; }", narrow)
        self.assertIn(".wb-follow-users-list { max-height: 260px; }", narrow)

    def test_log_terminal_fills_the_remaining_height_in_the_shell(self):
        shell = _media_block(self.css, "@media (min-width: 821px) {")
        self.assertIn("#view-logs.active { display: flex; flex-direction: column; }", shell)
        self.assertIn("#view-logs .log-terminal-container { flex: 1 1 auto; height: auto; min-height: 240px; }", shell)

    def test_following_page_still_has_both_scrollable_lists(self):
        start = self.html.index('<section class="page-view" id="view-following">')
        end = self.html.index("<!-- VIEW 1.8: Direct Messages -->", start)
        view = self.html[start:end]
        self.assertIn('id="following-users-list" class="wb-follow-users-list"', view)
        self.assertIn('id="following-posts-list" class="publish-posts-list wb-post-list"', view)

    def test_stylesheet_version_is_bumped_for_the_new_layout(self):
        css = re.search(r"console\.css\?v=(\d+)", self.html)
        self.assertIsNotNone(css)
        self.assertGreaterEqual(int(css.group(1)), 18)

    def test_scrollbars_are_hidden_without_disabling_scrolling(self):
        tail = self.css[self.css.index("/* Hidden scrollbars"):]
        self.assertIn("* {\n  scrollbar-width: none;\n  -ms-overflow-style: none;\n}", tail)
        self.assertIn("*::-webkit-scrollbar {\n  display: none;\n  width: 0;\n  height: 0;\n}", tail)
        # Hiding the bars must not turn the containers into clipped, non-scrollable areas.
        self.assertIn("overflow-y: auto;", self.css)
        self.assertNotIn("overflow: hidden !important", tail)


if __name__ == "__main__":
    unittest.main()
