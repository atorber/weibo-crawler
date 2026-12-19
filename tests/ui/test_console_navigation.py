# -*- coding: utf-8 -*-

"""Static contracts for the console shell: top-level groups and left submenus."""

import re
import unittest
from html.parser import HTMLParser
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
TEMPLATE = ROOT / "templates" / "index.html"
CONSOLE_JS = ROOT / "static" / "js" / "console.js"
CONSOLE_CSS = ROOT / "static" / "css" / "console.css"
VOID_TAGS = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"}


class Node:
    def __init__(self, tag, attrs, parent):
        self.tag = tag
        self.attrs = attrs
        self.parent = parent
        self.children = []

    def get(self, name, default=None):
        return self.attrs.get(name, default)

    def has_class(self, class_name):
        return class_name in (self.get("class") or "").split()

    def walk(self):
        yield self
        for child in self.children:
            yield from child.walk()

    def by_class(self, class_name):
        return [node for node in self.walk() if node.has_class(class_name)]

    def by_id(self, element_id):
        return [node for node in self.walk() if node.get("id") == element_id]


class TreeParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = Node("root", {}, None)
        self.stack = [self.root]

    def _append(self, tag, attrs):
        parent = self.stack[-1]
        node = Node(tag, dict(attrs), parent)
        parent.children.append(node)
        return node

    def handle_starttag(self, tag, attrs):
        node = self._append(tag, attrs)
        if tag not in VOID_TAGS:
            self.stack.append(node)

    def handle_startendtag(self, tag, attrs):
        self._append(tag, attrs)

    def handle_endtag(self, tag):
        for index in range(len(self.stack) - 1, 0, -1):
            if self.stack[index].tag == tag:
                del self.stack[index:]
                return


def _compact(text):
    return re.sub(r"\s+", " ", text).strip()


def _css_rule(css, selector):
    match = re.search(r"(?m)^\s*" + re.escape(selector) + r"\s*\{([^}]*)\}", css)
    return _compact(match.group(1)) if match else None


def _block_at(css, opening_brace):
    depth = 0
    for index in range(opening_brace, len(css)):
        if css[index] == "{":
            depth += 1
        elif css[index] == "}":
            depth -= 1
            if depth == 0:
                return css[opening_brace + 1:index]
    raise AssertionError("unbalanced CSS block")


class ConsoleNavigationContractTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html = TEMPLATE.read_text(encoding="utf-8")
        cls.js = CONSOLE_JS.read_text(encoding="utf-8")
        cls.compact_js = _compact(cls.js)
        cls.css = CONSOLE_CSS.read_text(encoding="utf-8")
        cls.css_without_comments = re.sub(r"/\*.*?\*/", "", cls.css, flags=re.S)
        parser = TreeParser()
        parser.feed(cls.html)
        parser.close()
        cls.root = parser.root

    def test_top_bar_holds_three_groups_without_dropdowns(self):
        topbar = self.root.by_class("app-topbar")
        self.assertEqual(len(topbar), 1)
        topbar = topbar[0]
        self.assertIs(topbar.parent.has_class("app-container"), True)
        topnav = topbar.by_class("top-nav")
        self.assertEqual(len(topnav), 1)
        topnav = topnav[0]
        self.assertFalse(any(node.tag == "details" for node in self.root.walk()))
        self.assertFalse(any(node.tag in {"ul", "ol", "li"} for node in topnav.walk()))
        buttons = [node for node in topnav.walk() if node.has_class("top-nav-group")]
        self.assertEqual([button.tag for button in buttons], ["button", "button", "button"])
        self.assertEqual([button.get("data-nav-group") for button in buttons], ["crawler", "gateway", "weibo-client"])
        self.assertTrue(all(button.get("type") == "button" for button in buttons))
        self.assertEqual([button.get("aria-expanded") for button in buttons], ["true", "false", "false"])
        self.assertEqual([button.has_class("active") for button in buttons], [True, False, False])
        for button in buttons:
            panel = self.root.by_id(button.get("aria-controls"))
            self.assertEqual(len(panel), 1)
            self.assertEqual(panel[0].get("data-nav-group"), button.get("data-nav-group"))

    def test_internal_submenus_live_in_the_left_sidebar(self):
        workspace = self.root.by_class("app-workspace")
        self.assertEqual(len(workspace), 1)
        workspace = workspace[0]
        self.assertIs(workspace.parent.has_class("app-container"), True)
        container_ids = [node.get("id") for node in self.root.walk() if node.get("id")]
        self.assertEqual(len(container_ids), len(set(container_ids)), "element ids must be unique")
        direct_tags = [node.tag for node in workspace.children]
        self.assertIn("aside", direct_tags)
        self.assertIn("main", direct_tags)
        self.assertLess(direct_tags.index("aside"), direct_tags.index("main"))
        sidebar = [node for node in workspace.children if node.tag == "aside"][0]
        self.assertTrue(sidebar.has_class("app-sidebar"))
        groups = sidebar.by_class("sidebar-group")
        self.assertEqual([group.get("data-nav-group") for group in groups], ["crawler", "gateway", "weibo-client"])
        self.assertEqual([group.get("id") for group in groups], ["sidebar-crawler", "sidebar-gateway", "sidebar-weibo-client"])
        self.assertEqual(["hidden" in group.attrs for group in groups], [False, True, True])
        expected_tabs = {
            "crawler": ["dashboard", "targets", "settings", "output", "logs", "data"],
            "gateway": ["api"],
            "weibo-client": ["following", "publish", "chat"],
        }
        expected_hrefs = {
            "dashboard": "/", "targets": "/targets", "settings": "/settings",
            "output": "/output", "logs": "/logs", "data": "/data",
            "publish": "/publish", "following": "/following", "chat": "/chat", "api": "/api-docs",
        }
        for group in groups:
            group_name = group.get("data-nav-group")
            items = [node for node in group.walk() if node.has_class("nav-item")]
            self.assertEqual([item.get("data-tab") for item in items], expected_tabs[group_name])
            for item in items:
                self.assertEqual(item.tag, "a")
                self.assertEqual(item.get("href"), expected_hrefs[item.get("data-tab")])
        nav_items = [node for node in sidebar.walk() if node.has_class("nav-item")]
        self.assertEqual(len(nav_items), 10)
        self.assertEqual([item.get("data-tab") for item in nav_items if item.has_class("active")], ["dashboard"])
        self.assertEqual([item.get("data-tab") for item in nav_items if item.get("aria-current") == "page"], ["dashboard"])
        self.assertFalse(any(node.has_class("top-nav-link") for node in sidebar.walk()))

    def test_top_bar_external_links_use_native_new_tab_navigation(self):
        topnav = self.root.by_class("top-nav")[0]
        external_links = [node for node in topnav.children if node.tag == "a"]
        self.assertEqual(len(external_links), 2)
        self.assertIn("https://atorber.github.io/weibo-crawler/", [link.get("href") for link in external_links])
        self.assertIn("https://github.com/atorber/weibo-crawler", [link.get("href") for link in external_links])
        for link in external_links:
            self.assertTrue(link.has_class("top-nav-link"))
            self.assertIsNone(link.get("data-tab"))
            self.assertEqual(link.get("target"), "_blank")
            self.assertEqual(set((link.get("rel") or "").split()), {"noopener", "noreferrer"})

    def test_script_opens_default_tabs_and_restores_on_history(self):
        code = self.compact_js
        self.assertIn("const navGroups = { crawler: ['dashboard', 'targets', 'settings', 'output', 'logs', 'data'], gateway: ['api'], 'weibo-client': ['following', 'publish', 'chat'] };", code)
        self.assertIn("const groupForTab = tab => Object.keys(navGroups).find(group => navGroups[group].includes(tab)) || 'crawler';", code)
        self.assertIn("function renderNavGroup(group) {", code)
        self.assertIn("if (!Object.prototype.hasOwnProperty.call(navGroups, group)) group = 'crawler'; state.navGroup = group;", code)
        self.assertIn("button.setAttribute('aria-expanded', selected ? 'true' : 'false');", code)
        self.assertIn("panel.hidden = panel.dataset.navGroup !== group;", code)
        self.assertIn("button.addEventListener('click', () => { const defaultTab = navGroups[button.dataset.navGroup]?.[0]; if (defaultTab && defaultTab !== state.currentTab) switchTab(defaultTab); });", code)
        self.assertIn("if (!titles[tab]) tab = 'dashboard'; renderNavGroup(groupForTab(tab));", code)
        self.assertIn("if (tab !== state.currentTab) switchTab(tab);", code)
        self.assertIn("window.addEventListener('popstate', (e) => { const tab = (e.state && e.state.tab) || resolveTabFromUrl(); switchTab(tab, false); });", code)
        self.assertNotIn("nav-group-toggle", self.js)
        self.assertNotIn("details[open]", self.js)
        self.assertNotIn("closeMenus", self.js)

    def test_css_places_submenus_in_a_responsive_left_rail(self):
        css = self.css_without_comments
        self.assertTrue(_css_rule(css, ".top-nav-group"), "missing top group selector")
        self.assertIn(".top-nav-link, .top-nav-group {", _compact(css))
        top_group_rule = _css_rule(css, ".top-nav-group")
        for declaration in ("display:inline-flex", "align-items:center", "background:transparent", "white-space:nowrap"):
            self.assertIn(declaration, top_group_rule.replace(" ", ""))
        self.assertIn("box-shadow:inset0-2px", _css_rule(css, ".top-nav-group.active").replace(" ", ""))
        self.assertIn("outline:2pxsolid", _css_rule(css, ".top-nav-group:focus-visible").replace(" ", ""))
        self.assertIn("display:flex", _css_rule(css, ".app-workspace").replace(" ", ""))
        self.assertIn("align-items:stretch", _css_rule(css, ".app-workspace").replace(" ", ""))
        sidebar_rule = _css_rule(css, ".app-sidebar").replace(" ", "")
        for declaration in ("flex:00232px", "width:232px", "background:var(--bg-sidebar)", "border-right:1pxsolidvar(--border-subtle)"):
            self.assertIn(declaration, sidebar_rule)
        self.assertEqual(_css_rule(css, ".sidebar-group[hidden]"), "display: none;")
        nav_menu_rule = _css_rule(css, ".nav-menu")
        self.assertIn("flex-direction:column", nav_menu_rule.replace(" ", ""))
        self.assertNotIn("position:absolute", nav_menu_rule.replace(" ", ""))
        active_rule = _css_rule(css, ".nav-item.active").replace(" ", "")
        self.assertIn("box-shadow:inset3px0var(--primary)", active_rule)
        self.assertIn("[data-theme=\"light\"] .top-nav-group.active", _compact(css))
        self.assertIn("[data-theme=\"light\"] .nav-item.active", _compact(css))
        self.assertNotIn(".nav-group", css)
        compact_css = _compact(css)
        self.assertIn(".top-nav { order: 1; width: 100%; }", compact_css)
        mobile_match = re.search(r"@media\s*\(max-width:\s*820px\)\s*\{", css)
        self.assertIsNotNone(mobile_match)
        mobile = _compact(_block_at(css, mobile_match.end() - 1))
        for fragment in (
            ".app-workspace { flex-direction: column; }",
            ".app-sidebar { flex: none; width: 100%;",
            "border-right: 0;",
            ".sidebar-group-title { display: none; }",
            ".sidebar-group .nav-menu { flex-direction: row; flex-wrap: wrap; gap: 6px; }",
            ".nav-item.active { box-shadow: inset 0 -2px var(--primary); }",
        ):
            self.assertIn(fragment, mobile)

    def test_asset_versions_are_bumped_for_the_navigation_shell(self):
        css_version = re.search(r"/static/css/console\.css\?v=(\d+)", self.html)
        js_version = re.search(r"/static/js/console\.js\?v=(\d+)", self.html)
        self.assertIsNotNone(css_version)
        self.assertIsNotNone(js_version)
        self.assertGreaterEqual(int(css_version.group(1)), 12)
        self.assertGreaterEqual(int(js_version.group(1)), 17)


if __name__ == "__main__":
    unittest.main()
