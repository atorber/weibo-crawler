# -*- coding: utf-8 -*-

"""Static contracts for the dedicated following timeline page and sidebar entry."""

import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TEMPLATE = ROOT / "templates" / "index.html"
CONSOLE_JS = ROOT / "static" / "js" / "console.js"
CONSOLE_CSS = ROOT / "static" / "css" / "console.css"


class FollowingTimelineContractTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html = TEMPLATE.read_text(encoding="utf-8")
        cls.js = CONSOLE_JS.read_text(encoding="utf-8")
        cls.css = CONSOLE_CSS.read_text(encoding="utf-8")

    def test_left_sidebar_has_a_dedicated_following_menu_under_weibo_client(self):
        start = self.html.index('id="sidebar-weibo-client"')
        end = self.html.index('</div>', start)
        sidebar = self.html[start:end]
        self.assertRegex(
            sidebar,
            r'data-tab="publish" href="/publish">[\s\S]*?<span>我的微博</span>',
        )
        self.assertRegex(
            sidebar,
            r'<a class="nav-item" data-tab="following" href="/following">\s*<span class="nav-icon" aria-hidden="true">👥</span>\s*<span>全部关注</span>',
        )
        self.assertRegex(sidebar, r'data-tab="chat" href="/chat">[\s\S]*?<span>私信</span>')
        order = [
            sidebar.index('data-tab="following"'),
            sidebar.index('data-tab="publish"'),
            sidebar.index('data-tab="chat"'),
        ]
        self.assertEqual(order, sorted(order))
        self.assertEqual(sidebar.count('class="nav-item"'), 3)

    def test_following_is_removed_from_the_publish_feed_tabs(self):
        self.assertEqual(self.html.count('id="btn-posts-following"'), 0)
        self.assertEqual(self.html.count('id="publish-posts-title"'), 1)
        order = [
            self.html.index('id="btn-posts-remote"'),
            self.html.index('id="btn-posts-local"'),
        ]
        self.assertEqual(order, sorted(order))
        for control_id in (
            "btn-posts-refresh",
            "publish-posts-list",
            "btn-posts-prev",
            "publish-posts-page",
            "btn-posts-next",
        ):
            with self.subTest(control_id=control_id):
                self.assertEqual(self.html.count('id="%s"' % control_id), 1)

    def test_view_following_is_a_separate_page_with_its_own_controls(self):
        self.assertEqual(self.html.count('id="view-following"'), 1)
        self.assertEqual(self.html.count('id="view-publish"'), 1)
        start = self.html.index('<section class="page-view" id="view-following">')
        end = self.html.index('<!-- VIEW 1.8: Direct Messages -->', start)
        view = self.html[start:end]
        for control_id in (
            "following-posts-hint",
            "following-posts-list",
            "btn-following-refresh",
            "btn-following-prev",
            "following-posts-page",
            "btn-following-next",
        ):
            with self.subTest(control_id=control_id):
                self.assertEqual(view.count('id="%s"' % control_id), 1)
        self.assertIn('aria-label="全部关注"', view)
        self.assertNotIn('id="publish-posts-list"', view)
        self.assertNotIn("btn-posts-refresh", view)
        publish_start = self.html.index('<section class="page-view" id="view-publish">')
        publish = self.html[publish_start:start]
        self.assertNotIn('id="following-posts-list"', publish)
        self.assertNotIn('id="btn-following-next"', publish)

    def test_asset_versions_are_bumped_past_the_previous_release(self):
        css = re.search(r"console\.css\?v=(\d+)", self.html)
        js = re.search(r"console\.js\?v=(\d+)", self.html)
        self.assertIsNotNone(css)
        self.assertIsNotNone(js)
        self.assertGreaterEqual(int(css.group(1)), 17)
        self.assertGreaterEqual(int(js.group(1)), 21)

    def test_navigation_registers_following_as_a_weibo_client_tab(self):
        for snippet in (
            "following: { title: '全部关注', subtitle: '浏览我关注账号的最新微博' },",
            "'weibo-client': ['following', 'publish', 'chat']",
            "if (tab === 'following') loadFollowingView();",
            "if (tab !== 'following' && state.followingPostsLoading) {",
            "state.followingPostsRequest++;",
            "tab === 'publish' || tab === 'following' || tab === 'chat'",
            "function loadFollowingView() {",
            "initFollowingCenter();",
        ):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, self.js)
        self.assertIn("const groupForTab = tab => Object.keys(navGroups).find(group => navGroups[group].includes(tab)) || 'crawler';", self.js)

    def test_console_state_is_separate_and_cursor_paging_targets_the_dedicated_page(self):
        for field in (
            "followingPostsPage",
            "followingPostsLoading",
            "followingPostsRequest",
            "followingCursors",
            "followingNextCursor",
            "followingHasMore",
            "followingLongText",
            "followingExpanded",
        ):
            with self.subTest(field=field):
                self.assertRegex(self.js, r"\b%s:" % field)
        self.assertNotIn("publishFollowing", self.js)
        for snippet in (
            "'/api/publish/posts?source=following&count=20&page='",
            "if (cursor) url += '&max_id=' + encodeURIComponent(cursor);",
            "const cursor = state.followingCursors[cursorIndex] || '';",
            "const requestId = ++state.followingPostsRequest;",
            "if (requestId !== state.followingPostsRequest) return;",
            "if (d.remote_error) throw new Error(d.remote_error);",
            "state.followingCursors.push(state.followingNextCursor);",
            "nextBtn.disabled = loading || !state.followingHasMore || !state.followingNextCursor;",
        ):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, self.js)
        for dom_id in (
            "following-posts-list",
            "following-posts-page",
            "following-posts-hint",
            "btn-following-refresh",
            "btn-following-prev",
            "btn-following-next",
        ):
            with self.subTest(dom_id=dom_id):
                self.assertIn("document.getElementById('%s')" % dom_id, self.js)

    def test_publish_page_only_keeps_remote_and_local_sources(self):
        fetch_block = self.js[self.js.index("async function fetchPublishPosts() {"):self.js.index("async function fetchFollowingPosts(options) {")]
        self.assertNotIn("following", fetch_block)
        self.assertIn("const source = state.publishPostsSource === 'local' ? 'local' : 'remote';", fetch_block)
        init_start = self.js.index("  const remoteBtn = document.getElementById('btn-posts-remote');")
        init_end = self.js.index("  document.getElementById('btn-confirm-edit-weibo')?.addEventListener('click', async () => {", init_start)
        init_block = self.js[init_start:init_end]
        self.assertNotIn("following", init_block)
        self.assertNotIn("btn-posts-following", self.js)
        self.assertIn("headingEl.textContent = source === 'local' ? '发布记录' : '我的微博';", init_block)
        self.assertIn("state.publishPostsSource = 'remote';", init_block)
        self.assertIn("state.publishPostsSource = 'local';", init_block)
        for snippet in (
            "function initFollowingCenter() {",
            "function resetFollowingTimeline() {",
            "event.target.closest('.wb-follow-expand')",
            "fetchFollowingPosts({ refresh: true });",
        ):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, self.js)

    def test_long_text_is_loaded_on_demand_and_never_injected_as_html(self):
        self.assertIn(
            "'/api/publish/longtext?mid=' + encodeURIComponent(mid)",
            self.js,
        )
        self.assertIn(
            "if (!res.ok || json.code !== 200 || !json.success || typeof (json.data && json.data.text) !== 'string') {",
            self.js,
        )
        self.assertIn("textEl.textContent = full;", self.js)
        self.assertIn(
            "textEl.textContent = btn.getAttribute('data-preview') || '';",
            self.js,
        )
        self.assertIn("state.followingLongText[mid] = full;", self.js)
        self.assertIn("if (state.followingExpanded[mid]) {", self.js)
        self.assertNotIn("textEl.innerHTML", self.js)

    def test_following_cards_are_read_only_escaped_and_have_no_video_stream(self):
        start = self.js.index("function renderFollowingAvatar(author) {")
        end = self.js.index("async function toggleFollowingLongText(btn) {")
        block = self.js[start:end]
        for control in (
            "btn-post-edit",
            "btn-post-delete",
            "btn-post-vis",
            "post-vis-select",
        ):
            with self.subTest(control=control):
                self.assertNotIn(control, block)
        for snippet in (
            "escapeHtml(author.screen_name || '微博用户')",
            "escapeHtml(formatFollowingTime(item.created_at))",
            "escapeHtml(value)",
            "escapeHtml(video.url)",
            'target="_blank" rel="noopener noreferrer"',
            "proxyWeiboImageUrl(p.url || p.large_url || '')",
        ):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, block)
        for leaked in ("stream_url", "mp4_hd_url", "mp4_sd_url"):
            with self.subTest(leaked=leaked):
                self.assertNotIn(leaked, self.js)

    def test_styles_cover_the_dedicated_page_and_narrow_screens(self):
        self.assertIn("#view-publish, #view-following, #view-chat {", self.css)
        self.assertIn(".wb-following-layout {", self.css)
        for selector in (
            ".wb-follow-item",
            ".wb-follow-avatar",
            ".wb-follow-main",
            ".wb-follow-head",
            ".wb-follow-name",
            ".wb-follow-verified",
            ".wb-follow-time",
            ".wb-follow-text",
            ".wb-follow-expand",
            ".wb-follow-pics",
            ".wb-follow-pics-1",
            ".wb-follow-pics-2",
            ".wb-follow-pics-4",
            ".wb-follow-media-tile",
            ".wb-follow-video",
            ".wb-follow-video-play",
            ".wb-follow-video-duration",
            ".wb-follow-retweeted",
            ".wb-follow-retweet-head",
            ".wb-follow-stats",
            ".wb-follow-error",
        ):
            with self.subTest(selector=selector):
                self.assertIn(selector, self.css)
        marker = "@media (max-width: 520px)"
        blocks = [self.css[i:i + 900] for i in range(len(self.css)) if self.css.startswith(marker, i)]
        self.assertTrue(
            any(".wb-follow-item" in block and ".wb-follow-stats" in block for block in blocks),
            "a narrow-screen block must adapt the following cards",
        )


    def test_view_following_shows_the_followed_users_panel_on_the_left(self):
        start = self.html.index('<section class="page-view" id="view-following">')
        end = self.html.index('<!-- VIEW 1.8: Direct Messages -->', start)
        view = self.html[start:end]
        self.assertIn('<aside class="wb-follow-users-card" aria-label="已关注的微博用户">', view)
        self.assertLess(view.index('wb-follow-users-card'), view.index('wb-client-main'))
        self.assertLess(view.index('</aside>'), view.index('id="following-posts-list"'))
        for control_id in (
            "following-users-count",
            "following-users-list",
            "following-users-note",
            "btn-following-users-refresh",
            "btn-following-users-more",
        ):
            with self.subTest(control_id=control_id):
                self.assertEqual(view.count('id="%s"' % control_id), 1)
                self.assertEqual(self.html.count('id="%s"' % control_id), 1)
        self.assertIn('hidden>微博可能隐藏了部分账号</p>', view)

    def test_followed_users_state_fetch_and_append(self):
        for field in (
            "followingUsers",
            "followingUsersPage",
            "followingUsersHasMore",
            "followingUsersTotal",
            "followingUsersFiltered",
            "followingUsersLoading",
            "followingUsersRequest",
            "followingUsersLoaded",
            "followingUsersError",
        ):
            with self.subTest(field=field):
                self.assertRegex(self.js, r"\b%s:" % field)
        for snippet in (
            "function resetFollowingUsers() {",
            "function renderFollowingUser(user) {",
            "function renderFollowingUsers() {",
            "function updateFollowingUsersControls() {",
            "async function fetchFollowingUsers(options) {",
            "'/api/publish/following-users?page=' + encodeURIComponent(String(nextPage))",
            "const requestId = ++state.followingUsersRequest;",
            "if (requestId !== state.followingUsersRequest) return;",
            "const merged = append ? state.followingUsers.slice() : [];",
            "if (!uid || known.has(uid)) return;",
            "fetchFollowingUsers({ append: true });",
            "if (tab !== 'following' && state.followingUsersLoading) {",
            "state.followingUsersRequest++;",
        ):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, self.js)
        load_view = self.js[self.js.index("function loadFollowingView() {"):self.js.index("async function fetchPublishStatus() {")]
        self.assertIn("document.getElementById('following-users-list')", self.js)
        self.assertIn("fetchFollowingPosts();", load_view)
        self.assertIn("fetchFollowingUsers();", load_view)
        init_block = self.js[self.js.index("function initFollowingCenter() {"):self.js.index("function renderChatTrace(json) {")]
        for dom_id in ("btn-following-users-refresh", "btn-following-users-more"):
            with self.subTest(dom_id=dom_id):
                self.assertIn("getElementById('%s')" % dom_id, init_block)

    def test_followed_user_rows_are_escaped_and_open_externally(self):
        block = self.js[self.js.index("function renderFollowingUser(user) {"):self.js.index("function renderFollowingUsers() {")]
        for snippet in (
            "escapeHtml(avatarUrl)",
            "escapeHtml(name)",
            "escapeHtml(href)",
            "escapeHtml(uid)",
            "proxyWeiboImageUrl(user.avatar)",
            "'https://weibo.com/u/' + uid",
            "target=\"_blank\" rel=\"noopener noreferrer\"",
        ):
            with self.subTest(snippet=snippet):
                self.assertIn(snippet, block)
        self.assertNotIn("innerHTML", block)
        self.assertNotIn("+ name +", block)
        self.assertNotIn("+ href +", block)

    def test_styles_cover_the_followed_users_panel(self):
        self.assertIn(".wb-following-layout { grid-template-columns: 248px minmax(0, 1fr); max-width: 1120px; }", self.css)
        for selector in (
            ".wb-follow-users-card",
            ".wb-follow-users-head",
            ".wb-follow-users-count",
            ".wb-follow-users-list",
            ".wb-follow-user {",
            ".wb-follow-user-main",
            ".wb-follow-user-name",
            ".wb-follow-user-tag",
            ".wb-follow-users-note",
            ".wb-follow-users-more",
        ):
            with self.subTest(selector=selector):
                self.assertIn(selector, self.css)
        narrow = self.css[self.css.rindex("@media (max-width: 1040px) {"):]
        self.assertIn(".wb-following-layout { grid-template-columns: minmax(0, 1fr); }", narrow)
        self.assertIn(".wb-follow-users-card { position: static; max-height: none; }", narrow)

if __name__ == "__main__":
    unittest.main()
