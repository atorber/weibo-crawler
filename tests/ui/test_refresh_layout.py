# -*- coding: utf-8 -*-

"""Static contracts for refresh stability: a refresh keeps the current content or shows a fixed skeleton."""

import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TEMPLATE = ROOT / "templates" / "index.html"
CONSOLE_JS = ROOT / "static" / "js" / "console.js"
CONSOLE_CSS = ROOT / "static" / "css" / "console.css"


def _block(js, start, end):
    begin = js.index(start)
    return js[begin:js.index(end, begin)]


class RefreshStabilityContractTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html = TEMPLATE.read_text(encoding="utf-8")
        cls.js = CONSOLE_JS.read_text(encoding="utf-8")
        cls.css = CONSOLE_CSS.read_text(encoding="utf-8")

    def test_shared_helpers_keep_content_and_render_skeletons(self):
        helpers = _block(self.js, "function setRefreshBusy(", "// Theme Switcher")
        for snippet in (
            "function setRefreshBusy(el, busy, keepContent = false) {",
            "el.classList.toggle('wb-is-refreshing', !!(busy && keepContent));",
            "function setRefreshIcon(id, busy) {",
            "el.classList.toggle('is-loading', !!busy);",
            "function renderLoadingSkeleton(kind, label) {",
            'role="status" aria-label="${text}"',
            '<span class="wb-sr-only">${text}</span>',
        ):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, helpers)
        for kind in ("following-feed", "publish-feed", "following-users", "chat-contacts", "chat-messages"):
            with self.subTest(kind=kind):
                self.assertIn("kind === '%s'" % kind, helpers)
        self.assertIn("wb-skeleton-${kind}", helpers)
        # Skeletons are static markup; only the escaped label is dynamic.
        self.assertNotIn("innerHTML", helpers)

    def test_publish_feed_keeps_cards_only_for_the_same_view(self):
        block = _block(self.js, "async function fetchPublishPosts() {", "async function fetchFollowingPosts(options) {")
        for snippet in (
            "const viewKey = source + ':' + state.publishPostsPage;",
            "const keepCurrent = listEl.dataset.viewKey === viewKey && listEl.childElementCount > 0;",
            "listEl.innerHTML = renderLoadingSkeleton('publish-feed', '正在加载微博…');",
            "setRefreshBusy(listEl, true, true);",
            "listEl.dataset.viewKey = viewKey;",
            "if (!res.ok || json.code !== 200) throw new Error(json.message || ('HTTP ' + res.status));",
            "if (keepCurrent && source === 'remote' && d.remote_error && !items.length) throw new Error(d.remote_error);",
            "showToast('刷新微博失败：' + (err.message || '未知错误'), 'error');",
        ):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, block)
        self.assertNotIn("正在加载微博…</div>", block)
        self.assertNotIn("following", block)

    def test_following_feed_refresh_keeps_posts_and_state_until_success(self):
        block = _block(self.js, "async function fetchFollowingPosts(options) {", "function resetFollowingTimeline() {")
        for snippet in (
            "const refresh = !!(options && options.refresh);",
            "const targetPage = refresh ? 1 : state.followingPostsPage;",
            "const keepCurrent = listEl.childElementCount > 0 && (refresh || listEl.dataset.viewKey === viewKey);",
            "listEl.innerHTML = renderLoadingSkeleton('following-feed', '正在加载关注动态…');",
            "if (refresh) resetFollowingTimeline();",
            "listEl.dataset.viewKey = viewKey;",
            "showToast('刷新关注动态失败：' + (err.message || '未知错误'), 'error');",
        ):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, block)
        # While the old page is still visible neither the page label nor the hint may change.
        keep_branch = block[block.index("  if (keepCurrent) {"):block.index("  } else {")]
        self.assertNotIn("pageEl.textContent", keep_branch)
        self.assertNotIn("hintEl.textContent", keep_branch)
        self.assertNotIn("innerHTML", keep_branch)
        skeleton_branch = block[block.index("  } else {"):block.index("  try {")]
        self.assertIn("renderLoadingSkeleton('following-feed', '正在加载关注动态…')", skeleton_branch)
        handler = _block(
            self.js,
            "document.getElementById('btn-following-refresh')?.addEventListener('click'",
            "document.getElementById('btn-following-prev')?.addEventListener('click'",
        )
        self.assertIn("if (state.followingPostsLoading) return;", handler)
        self.assertIn("fetchFollowingPosts({ refresh: true });", handler)
        self.assertNotIn("resetFollowingTimeline();", handler)

    def test_followed_users_refresh_never_drops_the_list(self):
        block = _block(self.js, "async function fetchFollowingUsers(options) {", "function initFollowingCenter() {")
        for snippet in (
            "const hadUsers = state.followingUsers.length > 0;",
            "setRefreshBusy(listEl, true, !append && hadUsers);",
            "} else if (hadUsers) {",
            "showToast('刷新关注用户失败：' + message, 'error');",
            "if (rendered || !state.followingUsers.length) renderFollowingUsers();",
        ):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, block)
        render = _block(self.js, "function renderFollowingUsers() {", "function updateFollowingUsersControls() {")
        self.assertIn("renderLoadingSkeleton('following-users', '正在加载关注用户…')", render)
        controls = _block(self.js, "function updateFollowingUsersControls() {", "async function fetchFollowingUsers(options) {")
        self.assertIn("moreBtn.textContent = '加载更多';", controls)
        self.assertNotIn("加载中…", controls)
        self.assertIn("refreshBtn.classList.toggle('is-loading', loading);", controls)

    def test_chat_keeps_messages_and_contacts_while_refreshing(self):
        messages = _block(self.js, "async function fetchChatMessages() {", "function renderChatMessages() {")
        for snippet in (
            "const keepCurrent = box.dataset.targetKey === targetKey && state.chatMessages.length > 0;",
            "state.chatMessagesLoading = true;",
            "box.innerHTML = renderLoadingSkeleton('chat-messages', '正在读取消息…');",
            "state.chatMessages = sortChatMessagesChronologically(data.messages || data.items || []);",
            "box.dataset.targetKey = targetKey;",
            "showToast('刷新消息失败：' + (err.message || '未知错误'), 'error');",
        ):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, messages)
        # Keeping the old messages must not flip the loaded flag that drives the counters.
        self.assertEqual(messages.count("state.chatMessagesLoaded = false;"), 2)
        controls = _block(self.js, "function updateChatVoiceControls() {", "async function fetchChatVoiceDirectory() {")
        self.assertIn("refresh.disabled = !state.chatActiveTargetId || !!state.chatMessagesLoading;", controls)
        contacts = _block(self.js, "async function fetchChatContacts() {", "function selectChatTarget(")
        for snippet in (
            "const requestId = ++state.chatContactsRequest;",
            "const keepCurrent = state.chatContacts.length > 0 && listEl.childElementCount > 0;",
            "listEl.innerHTML = renderLoadingSkeleton('chat-contacts', '正在加载会话…');",
            "if (requestId !== state.chatContactsRequest) return;",
            "if (!res.ok || (json.code !== undefined && json.code !== 200)) throw new Error(json.message || ('HTTP ' + res.status));",
            "showToast('刷新会话失败：' + (err.message || '未知错误'), 'error');",
        ):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, contacts)
        for field in ("chatMessagesLoading", "chatContactsLoading", "chatContactsRequest"):
            with self.subTest(field=field):
                self.assertRegex(self.js, r"\b%s:" % field)

    def test_status_checks_keep_the_existing_cards(self):
        publish = _block(self.js, "async function fetchPublishStatus() {", "function proxyWeiboImageUrl(rawUrl) {")
        for snippet in (
            "const keepCurrent = state.publishStatus !== null;",
            "if (!keepCurrent) {",
            "showToast('刷新登录状态失败：' + (err.message || '未知错误'), 'error');",
            "refreshBtn.classList.add('is-loading');",
            "if (!res.ok || (json.code !== undefined && json.code !== 200)) throw new Error(json.message || ('HTTP ' + res.status));",
        ):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, publish)
        chat = _block(self.js, "async function fetchChatStatus() {", "async function fetchChatContacts() {")
        for snippet in (
            "const keepCurrent = state.chatStatus !== null;",
            "if (!res.ok || (json.code !== undefined && json.code !== 200)) throw new Error(json.message || ('HTTP ' + res.status));",
            "showToast('刷新私信状态失败：' + (err.message || '未知错误'), 'error');",
        ):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, chat)
        # Leaving the page mid-load must also clear the busy visuals.
        nav = _block(self.js, "function switchTab(tab, updateHistory = true) {", "document.body.classList.toggle('weibo-client-view'")
        self.assertIn("setRefreshBusy(document.getElementById('following-posts-list'), false);", nav)
        self.assertIn("setRefreshBusy(document.getElementById('following-users-list'), false);", nav)

    def test_styles_define_skeletons_dimming_and_spinner(self):
        block = self.css[self.css.index("/* Refresh stability"):]
        for selector in (
            ".wb-skeleton {",
            ".wb-skeleton-line, .wb-skeleton-avatar, .wb-skeleton-media, .wb-skeleton-bubble, .wb-skeleton-pill {",
            ".wb-skeleton-post {",
            ".wb-skeleton-row {",
            ".wb-skeleton-contact {",
            ".wb-skeleton-message {",
            ".wb-skeleton-message.is-right {",
            ".wb-is-refreshing {",
            ".wb-icon-btn.is-loading {",
            ".wb-tool-btn.is-loading {",
            "@keyframes wb-skeleton-shimmer",
            "@keyframes wb-refresh-spin",
            "@media (prefers-reduced-motion: reduce) {",
        ):
            with self.subTest(selector=selector):
                self.assertIn(selector, block)
        self.assertIn('[data-theme="light"] .wb-skeleton {', block)
        # The client layout must fill its page instead of shrinking to short content.
        self.assertIn(
            ".wb-client-layout { display: grid; grid-template-columns: minmax(0, 1fr) 230px; align-items: start; gap: 16px; width: 100%; max-width: 1080px; margin: auto; }",
            self.css,
        )
        self.assertIn("#view-following .wb-following-layout { flex: 1 1 auto; width: 100%;", self.css)
        self.assertIn("animation: wb-skeleton-shimmer 1.4s ease infinite;", block)
        self.assertIn("width: 100%; min-width: 0;", block)

    def test_asset_versions_are_bumped_for_the_refresh_stability_release(self):
        css = re.search(r"console\.css\?v=(\d+)", self.html)
        js = re.search(r"console\.js\?v=(\d+)", self.html)
        self.assertIsNotNone(css)
        self.assertIsNotNone(js)
        self.assertGreaterEqual(int(css.group(1)), 19)
        self.assertGreaterEqual(int(js.group(1)), 22)


if __name__ == "__main__":
    unittest.main()
