# -*- coding: utf-8 -*-

"""Static contracts for the private-chat voice controls in the browser console."""

import re
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
TEMPLATE = ROOT / "templates" / "index.html"
CONSOLE_JS = ROOT / "static" / "js" / "console.js"
CONSOLE_CSS = ROOT / "static" / "css" / "console.css"


class VoiceConsoleContractTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html = TEMPLATE.read_text(encoding="utf-8")
        cls.js = CONSOLE_JS.read_text(encoding="utf-8")
        cls.css = CONSOLE_CSS.read_text(encoding="utf-8")

    def test_toolbar_exposes_filter_download_open_and_accessible_result(self):
        for control_id in (
            "chat-voices-only",
            "chat-voice-count",
            "btn-chat-download-voices",
            "btn-chat-open-voice-dir",
            "chat-voice-directory",
            "chat-voice-result",
        ):
            with self.subTest(control_id=control_id):
                self.assertEqual(self.html.count('id="%s"' % control_id), 1)
        self.assertIn('id="chat-voices-only"> 只看语音', self.html)
        self.assertIn('id="btn-chat-download-voices" disabled>', self.html)
        self.assertIn('id="btn-chat-open-voice-dir" disabled>', self.html)
        self.assertRegex(
            self.html,
            r'<div id="chat-voice-result"[^>]*role="status" aria-live="polite" hidden>',
        )
        self.assertIn("存放目录（运行服务的电脑）", self.html)

    def test_console_wires_the_voice_controls_to_the_three_routes(self):
        for endpoint in (
            "/api/chat/voices/directory",
            "/api/chat/voices/download",
            "/api/chat/voices/open-directory",
        ):
            with self.subTest(endpoint=endpoint):
                self.assertIn(endpoint, self.js)
        self.assertIn("document.getElementById('chat-voices-only')?.addEventListener('change'", self.js)
        self.assertIn("document.getElementById('btn-chat-download-voices')?.addEventListener('click', downloadChatVoices)", self.js)
        self.assertIn("document.getElementById('btn-chat-open-voice-dir')?.addEventListener('click', openChatVoiceDirectory)", self.js)
        self.assertIn("const payload = {count: 30, unfollow: state.chatUnfollowBox};", self.js)
        self.assertIn("state.chatMessages = sortChatMessagesChronologically(data.messages || data.items || []);", self.js)
        self.assertNotIn(".slice().reverse()", self.js)
        self.assertIn("m.is_voice", self.js)

    def test_voice_results_are_escaped_and_directory_capability_controls_state(self):
        self.assertIn("escapeHtml(summary)", self.js)
        self.assertIn("escapeHtml(item.voice_id || '未知语音')", self.js)
        self.assertIn("escapeHtml(item.error)", self.js)
        self.assertIn("escapeHtml(item.path)", self.js)
        self.assertIn("if (data.directory_token) state.chatVoiceDirectory = {path: data.output_dir, exists: true, directory_token: data.directory_token};", self.js)
        self.assertIn("open.disabled = !directory?.directory_token;", self.js)
        self.assertIn("if ([400, 403, 404].includes(res.status) && state.chatVoiceDirectory?.directory_token === token)", self.js)
        self.assertIn("if (res.status !== 403) await fetchChatVoiceDirectory();", self.js)

    def test_voice_messages_have_a_dedicated_audio_card_presentation(self):
        for selector in (
            ".chat-msg-bubble-voice",
            ".chat-voice-card",
            ".chat-voice-icon",
            ".chat-voice-title",
            ".chat-voice-wave",
            ".chat-voice-meta",
            ".chat-voice-id",
            ".chat-voice-id-missing",
        ):
            with self.subTest(selector=selector):
                self.assertIn(selector, self.css)
        self.assertIn("function renderChatVoiceCard(message)", self.js)
        self.assertIn('<span class="chat-voice-icon" aria-hidden="true"><svg', self.js)
        self.assertIn('<strong class="chat-voice-title">语音消息</strong>', self.js)
        self.assertIn('<span class="chat-voice-wave" aria-hidden="true">', self.js)
        self.assertIn('<span class="chat-voice-meta">', self.js)
        self.assertIn('class="chat-voice-id">${escapeHtml(id)}</code>', self.js)
        self.assertIn("chat-voice-id chat-voice-id-missing", self.js)
        self.assertIn("const hasVoiceCaption = rawText && rawText !== '分享语音' && rawText !== '(空消息或富媒体消息)';", self.js)
        self.assertIn("chat-voice-caption", self.js)
        self.assertIn("chat-msg-bubble${m.is_voice ? ' chat-msg-bubble-voice' : ''}", self.js)
        self.assertNotIn('使用上方“下载本页语音”', self.js)
        self.assertIn('[data-theme="light"] .chat-voice-card', self.css)
        self.assertIn('[data-theme="light"] .chat-voice-id', self.css)

    def test_console_css_and_script_cache_versions_are_updated_with_the_feature(self):
        self.assertEqual(self.html.count("chat-voice-toolbar"), 1)
        for class_name in (
            ".chat-voice-toolbar",
            ".chat-voice-filter",
            ".chat-voice-location",
            ".chat-voice-result",
            ".chat-voice-card",
        ):
            self.assertIn(class_name, self.css)
        css_version = re.search(r'/static/css/console\.css\?v=(\d+)', self.html)
        js_version = re.search(r'/static/js/console\.js\?v=(\d+)', self.html)
        self.assertIsNotNone(css_version)
        self.assertIsNotNone(js_version)
        self.assertGreaterEqual(int(css_version.group(1)), 9)
        self.assertGreaterEqual(int(js_version.group(1)), 13)


if __name__ == "__main__":
    unittest.main()
