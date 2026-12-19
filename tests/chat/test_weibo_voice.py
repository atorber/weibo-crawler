# -*- coding: utf-8 -*-

import contextlib
import importlib.util
import io
import json
import os
import sys
import tempfile
import unittest
from datetime import datetime
from types import SimpleNamespace
from unittest import mock

from tests import _support

_support.bootstrap()

from requests.exceptions import RequestException as RequestsRequestException  # noqa: E402

from util.chat import (  # noqa: E402
    WeiboChatClient,
    download_voice_file,
    normalize_voice_url,
    voice_metadata,
    voice_url_for_id,
)
from util.media.media_check import validate_file  # noqa: E402

service = _support.import_service_isolated()

VOICE_A = "5374949772756506"
VOICE_B = "5374942239002131"
MP3_FRAME = bytes([0xFF, 0xE3, 0x18, 0xC4]) + bytes(68)
MP3_BYTES = MP3_FRAME * 3
COOKIE = "SUB=super_secret_voice_cookie"


def _url(voice_id):
    return voice_url_for_id(voice_id)


class _FakeVoiceResponse:
    def __init__(
        self, payload=b"", status=200, headers=None, chunks=None, iter_error=None
    ):
        self.status_code = status
        self.headers = headers or {}
        self.payload = payload
        self.chunks = chunks
        self.iter_error = iter_error
        self.closed = False

    def iter_content(self, chunk_size=None):
        if self.iter_error is not None:
            raise self.iter_error
        if self.chunks is not None:
            for chunk in self.chunks:
                yield chunk
        elif self.payload:
            yield self.payload

    def close(self):
        self.closed = True


class _VoiceSession:
    def __init__(self, response):
        self._next = response
        self.calls = []
        self.responses = []
        self.closed = False

    def get(self, url, **kwargs):
        self.calls.append((url, kwargs))
        if isinstance(self._next, Exception):
            error = self._next
            self._next = None
            raise error
        response = self._next
        self._next = None
        self.responses.append(response)
        return response

    def close(self):
        self.closed = True


class _VoiceSessionFactory:
    def __init__(self, responses):
        self._responses = list(responses)
        self.sessions = []

    def __call__(self):
        if not self._responses:
            raise AssertionError("unexpected extra download attempt")
        session = _VoiceSession(self._responses.pop(0))
        self.sessions.append(session)
        return session


class VoiceMetadataTest(unittest.TestCase):
    def test_url_normalization_and_id_safety(self):
        canonical = _url(VOICE_A)
        self.assertEqual(canonical, f"https://api.weibo.com/amrdata/{VOICE_A}?source=209678993")
        self.assertEqual(normalize_voice_url(canonical), canonical)
        self.assertEqual(normalize_voice_url(f"/amrdata/{VOICE_A}/"), canonical)
        self.assertEqual(
            normalize_voice_url(f"//api.weibo.com/amrdata/{VOICE_A}?source=old"), canonical
        )
        for invalid in (
            "",
            None,
            "http://api.weibo.com.evil.test/amrdata/1",
            "https://api.weibo.com@evil.test/amrdata/1",
            "https://user:pass@api.weibo.com/amrdata/1",
            "https://api.weibo.com:443/amrdata/1",
            "https://api.weibo.com/webim/amrdata/1",
            "https://api.weibo.com/amrdata/../secret",
            "https://api.weibo.com/amrdata/1/extra",
            "javascript:alert(1)",
            "https://api.weibo.com/amrdata/1\r\nX-Test: 1",
            "https://api.weibo.com/amrdata/%2e%2e",
        ):
            with self.subTest(invalid=invalid):
                self.assertEqual(normalize_voice_url(invalid), "")
        for bad_id in ("", "../x", "a/b", "x?y", "x" * 129, "中文"):
            with self.subTest(bad_id=bad_id):
                with self.assertRaises(ValueError):
                    voice_url_for_id(bad_id)

    def test_marker_and_attachment_ids_parse_without_media_type_guess(self):
        cases = [
            ({"text": "分享语音", "att_ids": [VOICE_A], "media_type": 999}, [VOICE_A]),
            ({"content": " 分享语音 ", "fids": [" " + VOICE_B + " "]}, [VOICE_B]),
            ({"ext_text": "分享语音", "att_ids": [], "fids": [VOICE_B]}, [VOICE_B]),
        ]
        for raw, expected in cases:
            with self.subTest(raw=raw):
                meta = voice_metadata(raw)
                self.assertTrue(meta["is_voice"])
                self.assertEqual(meta["voice_ids"], expected)
                self.assertEqual(meta["voice_urls"], [_url(expected[0])])
        ordinary = voice_metadata({"text": "分享图片", "att_ids": [VOICE_A], "media_type": 1})
        self.assertEqual(ordinary, {"is_voice": False, "voice_ids": [], "voice_urls": []})
        guessed = voice_metadata({"text": "hello", "fids": [VOICE_A], "media_type": 17})
        self.assertFalse(guessed["is_voice"])
        self.assertEqual(guessed["voice_urls"], [])

    def test_fallback_fids_and_att_ids_precedence(self):
        fallback = voice_metadata({"text": "分享语音"}, fallback_fids=[VOICE_A])
        self.assertEqual(fallback["voice_ids"], [VOICE_A])
        self.assertEqual(fallback["voice_urls"], [_url(VOICE_A)])
        prioritized = voice_metadata({"text": "分享语音", "att_ids": [VOICE_A], "fids": [VOICE_B]})
        self.assertEqual(prioritized["voice_ids"], [VOICE_A])
        self.assertNotIn(_url(VOICE_B), prioritized["voice_urls"])
        bad_values = voice_metadata({"text": "分享语音", "att_ids": [True, "../bad", {"x": 1}]})
        self.assertTrue(bad_values["is_voice"])
        self.assertEqual(bad_values["voice_urls"], [])

    def test_explicit_nested_urls_and_deduplication(self):
        raw = {
            "text": "分享语音",
            "att_ids": [VOICE_A, VOICE_A],
            "data": {"audio": {"urls": [_url(VOICE_A), f"/amrdata/{VOICE_B}", "https://evil.test/amrdata/x"]}},
        }
        meta = voice_metadata(raw)
        self.assertTrue(meta["is_voice"])
        self.assertEqual(meta["voice_ids"], [VOICE_A, VOICE_B])
        self.assertEqual(meta["voice_urls"], [_url(VOICE_A), _url(VOICE_B)])
        explicit_only = voice_metadata({"data": {"audio_url": _url(VOICE_B)}})
        self.assertTrue(explicit_only["is_voice"])
        self.assertEqual(explicit_only["voice_urls"], [_url(VOICE_B)])


class VoiceDownloaderTest(unittest.TestCase):
    def setUp(self):
        self.root = tempfile.mkdtemp(prefix="weibo-voice-download-test-")
        self.out = os.path.join(self.root, "out")

    def tearDown(self):
        _support.remove_tree(self.root)

    def _run(self, responses, **kwargs):
        factory = _VoiceSessionFactory(responses)
        sleeps = []
        result = download_voice_file(
            kwargs.pop("voice_id", VOICE_A),
            self.out,
            kwargs.pop("cookie", COOKIE),
            session_factory=factory,
            sleep_func=sleeps.append,
            **kwargs,
        )
        return result, factory, sleeps

    def test_success_streams_and_atomically_saves_verified_mp3(self):
        response = _FakeVoiceResponse(
            chunks=[MP3_BYTES[:100], MP3_BYTES[100:]],
            headers={"content-length": str(len(MP3_BYTES)), "content-type": "audio/mpeg"},
        )
        result, factory, sleeps = self._run([response])
        self.assertEqual(result["status"], "downloaded")
        self.assertEqual(result["attempts"], 1)
        self.assertEqual(result["size"], len(MP3_BYTES))
        self.assertEqual(result["error"], "")
        destination = os.path.join(self.out, VOICE_A + ".mp3")
        self.assertEqual(result["path"], destination)
        with open(destination, "rb") as handle:
            self.assertEqual(handle.read(), MP3_BYTES)
        self.assertTrue(validate_file(destination)[0])
        self.assertEqual(os.listdir(self.out), [VOICE_A + ".mp3"])
        self.assertEqual(len(factory.sessions), 1)
        session = factory.sessions[0]
        self.assertTrue(session.closed and response.closed)
        self.assertEqual(sleeps, [])
        url, kwargs = session.calls[0]
        self.assertEqual(url, _url(VOICE_A))
        self.assertEqual(kwargs["headers"]["Cookie"], COOKIE)
        self.assertEqual(kwargs["headers"]["Referer"], "https://api.weibo.com/chat")
        self.assertEqual(kwargs["headers"]["Accept-Encoding"], "identity")
        self.assertTrue(kwargs["stream"])
        self.assertFalse(kwargs["allow_redirects"])

    def test_existing_valid_file_is_skipped_without_network(self):
        os.makedirs(self.out)
        destination = os.path.join(self.out, VOICE_A + ".mp3")
        with open(destination, "wb") as handle:
            handle.write(MP3_BYTES)
        result, factory, _ = self._run([])
        self.assertEqual(result["status"], "skipped")
        self.assertEqual(result["size"], len(MP3_BYTES))
        self.assertEqual(result["attempts"], 0)
        self.assertEqual(result["path"], destination)
        self.assertEqual(factory.sessions, [])

    def test_invalid_existing_file_is_replaced(self):
        os.makedirs(self.out)
        destination = os.path.join(self.out, VOICE_A + ".mp3")
        with open(destination, "wb") as handle:
            handle.write(b"broken download")
        result, _, _ = self._run([_FakeVoiceResponse(MP3_BYTES)])
        self.assertEqual(result["status"], "downloaded")
        with open(destination, "rb") as handle:
            self.assertEqual(handle.read(), MP3_BYTES)

    def test_invalid_inputs_make_no_network_request(self):
        for bad_id in ("", "../escape", "a/b", "x" * 129):
            with self.subTest(bad_id=bad_id):
                result, factory, _ = self._run([], voice_id=bad_id)
                self.assertEqual(result["status"], "failed")
                self.assertEqual(factory.sessions, [])
                self.assertFalse(os.path.exists(os.path.join(self.root, "escape.mp3")))
        for bad_cookie in ("", "SUB=a\r\nInjected: b"):
            result, factory, _ = self._run([], cookie=bad_cookie)
            self.assertEqual(result["status"], "failed")
            self.assertEqual(factory.sessions, [])

    def test_permanent_rejections_and_malformed_content_are_not_retried(self):
        cases = [
            (_FakeVoiceResponse(b"denied", status=403), "HTTP 403"),
            (_FakeVoiceResponse(b"moved", status=302), "HTTP 302"),
            (_FakeVoiceResponse(b"<html>not audio</html>", headers={"Content-Type": "text/html"}), "内容校验失败"),
            (_FakeVoiceResponse(MP3_BYTES[:-1], headers={"Content-Length": str(len(MP3_BYTES) - 1)}), "内容校验失败"),
            (_FakeVoiceResponse(b"#!AMR\n" + bytes(100), headers={"Content-Type": "audio/amr"}), "内容校验失败"),
        ]
        for index, (response, expected_error) in enumerate(cases):
            with self.subTest(expected_error=expected_error):
                self.out = os.path.join(self.root, f"case-{index}")
                result, factory, sleeps = self._run([response])
                self.assertEqual(result["status"], "failed")
                self.assertEqual(result["attempts"], 1)
                self.assertIn(expected_error, result["error"])
                self.assertEqual(result["path"], "")
                self.assertEqual(len(factory.sessions), 1)
                self.assertTrue(factory.sessions[0].closed and response.closed)
                self.assertEqual(sleeps, [])
                self.assertFalse(os.path.exists(os.path.join(self.out, VOICE_A + ".mp3")))

    def test_size_limit_fails_without_writing_file(self):
        result, factory, sleeps = self._run(
            [_FakeVoiceResponse(chunks=[MP3_FRAME, MP3_FRAME, MP3_FRAME, MP3_FRAME])],
            max_bytes=200,
        )
        self.assertEqual(result["status"], "failed")
        self.assertEqual(result["attempts"], 1)
        self.assertIn("大小上限", result["error"])
        self.assertTrue(factory.sessions[0].closed and factory.sessions[0].responses[0].closed)
        self.assertEqual(sleeps, [])
        self.assertEqual(os.listdir(self.out), [])

    def test_network_error_then_success_retries_and_closes_sessions(self):
        result, factory, sleeps = self._run([
            RequestsRequestException("first failure"),
            _FakeVoiceResponse(MP3_BYTES),
        ])
        self.assertEqual(result["status"], "downloaded")
        self.assertEqual(result["attempts"], 2)
        self.assertEqual(result["size"], len(MP3_BYTES))
        self.assertEqual(sleeps, [0.5])
        self.assertEqual(len(factory.sessions), 2)
        self.assertTrue(all(session.closed for session in factory.sessions))
        self.assertEqual(factory.sessions[0].calls[0][0], _url(VOICE_A))
        self.assertEqual(factory.sessions[1].calls[0][0], _url(VOICE_A))

    def test_content_length_mismatch_retries_then_succeeds(self):
        bad_headers = {"Content-Length": str(len(MP3_BYTES) + 10)}
        response1 = _FakeVoiceResponse(MP3_BYTES, headers=bad_headers)
        response2 = _FakeVoiceResponse(MP3_BYTES, headers={"Content-Length": str(len(MP3_BYTES))})
        result, factory, sleeps = self._run([response1, response2])
        self.assertEqual(result["status"], "downloaded")
        self.assertEqual(result["attempts"], 2)
        self.assertEqual(len(factory.sessions), 2)
        self.assertEqual(sleeps, [0.5])
        self.assertTrue(response1.closed and response2.closed)
        self.assertTrue(all(session.closed for session in factory.sessions))

    def test_persistent_truncation_exhausts_tries_and_leaves_no_partial(self):
        responses = [
            _FakeVoiceResponse(MP3_BYTES[:-1], headers={"Content-Length": str(len(MP3_BYTES))})
            for _ in range(3)
        ]
        result, factory, sleeps = self._run(responses)
        self.assertEqual(result["status"], "failed")
        self.assertEqual(result["attempts"], 3)
        self.assertIn("不完整", result["error"])
        self.assertEqual(sleeps, [0.5, 1.0])
        self.assertTrue(all(r.closed for r in responses))
        self.assertTrue(all(s.closed for s in factory.sessions))
        self.assertEqual(os.listdir(self.out), [])

    def test_network_error_redacts_cookie_and_never_persists_it(self):
        error = RequestsRequestException(f"refused cookie {COOKIE}")
        result, factory, sleeps = self._run([error, error], max_try=2)
        self.assertEqual(result["status"], "failed")
        self.assertEqual(result["attempts"], 2)
        self.assertNotIn(COOKIE, json.dumps(result, ensure_ascii=False))
        self.assertIn("***", result["error"])
        self.assertEqual(sleeps, [0.5])
        self.assertTrue(all(session.closed for session in factory.sessions))
        self.assertEqual(os.listdir(self.out), [])

    def test_retryable_http_status_retries_and_nonretryable_stops(self):
        result, factory, sleeps = self._run([
            _FakeVoiceResponse(status=503),
            _FakeVoiceResponse(status=403),
            _FakeVoiceResponse(MP3_BYTES),
        ])
        self.assertEqual(result["status"], "failed")
        self.assertEqual(result["attempts"], 2)
        self.assertIn("HTTP 403", result["error"])
        self.assertEqual(sleeps, [0.5])
        self.assertEqual(len(factory.sessions), 2)
        self.assertTrue(all(s.closed for s in factory.sessions))


class VoiceClientTest(unittest.TestCase):
    def setUp(self):
        self.root = tempfile.mkdtemp(prefix="weibo-voice-client-test-")
        self.out = os.path.join(self.root, "voices")
        self.client = WeiboChatClient(cookie="SUB=explicit_cookie", project_root=self.root, auto_refresh=False)

    def tearDown(self):
        _support.remove_tree(self.root)

    def _dm_history(self):
        return {
            "ok": True,
            "items": [
                {"mid": "m1", "is_voice": True, "voice_ids": [VOICE_A], "voice_urls": [_url(VOICE_A)]},
                {"mid": "m2", "is_voice": True, "voice_ids": [VOICE_A], "voice_urls": [_url(VOICE_A)]},
                {"mid": "m4", "is_voice": True, "voice_ids": [VOICE_B], "voice_urls": [_url(VOICE_B)]},
                {"mid": "m5", "is_voice": False, "voice_ids": [], "voice_urls": []},
            ],
        }

    def test_conversation_and_group_items_are_enriched_without_changing_shape(self):
        dm_voice = {"id": 5374001, "text": "分享语音", "att_ids": [VOICE_A], "sender_id": 1669879400, "sender_screen_name": "好友A", "created_at": "2026-12-11 12:00:00", "media_type": 42}
        dm_text = {"id": 5374002, "text": "普通消息", "att_ids": [VOICE_B], "sender_id": 1669879400, "created_at": "2026-12-11 12:01:00"}
        self.client._get_webim = mock.Mock(return_value=(True, {"direct_messages": [dm_voice, dm_text], "total_number": 2}, ""))
        dm = self.client.get_conversation(uid="1669879400")
        self.assertTrue(dm["ok"])
        self.assertEqual(dm["messages"][0]["mid"], "5374001")
        self.assertTrue(dm["messages"][0]["is_voice"])
        self.assertEqual(dm["messages"][0]["fids"], [VOICE_A])
        self.assertEqual(dm["messages"][0]["voice_urls"], [_url(VOICE_A)])
        self.assertFalse(dm["messages"][1]["is_voice"])
        self.assertEqual(dm["messages"][1]["voice_urls"], [])
        self.assertEqual(dm["messages"][1]["fids"], [VOICE_B])
        self.assertIn("att_ids", dm["raw"]["direct_messages"][0])
        group_voice = {"id": 5375001, "content": "分享语音", "att_ids": [VOICE_B], "from_uid": 1669879400, "sender_info": {"screen_name": "群友B"}, "time": 1765425600}
        group_text = {"id": 5375002, "content": "群普通消息", "from_uid": 1669879400}
        self.client._get_webim = mock.Mock(return_value=(True, {"messages": [group_voice, group_text]}, ""))
        group = self.client.get_group_messages(gid="4912345678901234")
        self.assertTrue(group["ok"])
        self.assertEqual(group["messages"][0]["mid"], "5375001")
        self.assertTrue(group["messages"][0]["is_voice"])
        self.assertEqual(group["messages"][0]["fids"], [VOICE_B])
        self.assertEqual(group["messages"][0]["voice_urls"], [_url(VOICE_B)])
        self.assertFalse(group["messages"][1]["is_voice"])

    def test_download_voices_deduplicates_files_aggregates_message_ids(self):
        self.client.get_group_messages = mock.Mock(return_value=self._dm_history())
        self.client.get_conversation = mock.Mock(side_effect=AssertionError("group target must not use DM path"))
        calls = []
        def fake_download(voice_id, directory, cookie, **kwargs):
            calls.append((voice_id, directory, cookie, kwargs))
            return {"voice_id": voice_id, "status": "downloaded" if voice_id == VOICE_A else "skipped", "path": os.path.join(directory, voice_id + ".mp3"), "size": 216, "attempts": 1, "error": ""}
        factory = object()
        sleep_func = lambda _: None
        with mock.patch("util.chat.weibo_chat.download_voice_file", side_effect=fake_download):
            result = self.client.download_voice_messages(uid="4912345678901234", count=7, max_id=91, output_dir=self.out, session_factory=factory, sleep_func=sleep_func, max_try=2)
        self.client.get_group_messages.assert_called_once_with(gid="4912345678901234", count=7, max_mid=91)
        self.client.get_conversation.assert_not_called()
        self.assertEqual([call[0] for call in calls], [VOICE_A, VOICE_B])
        self.assertTrue(all(call[1] == os.path.abspath(self.out) and call[2] == "SUB=explicit_cookie" for call in calls))
        self.assertTrue(all(call[3]["session_factory"] is factory and call[3]["sleep_func"] is sleep_func and call[3]["max_try"] == 2 for call in calls))
        self.assertTrue(result["ok"])
        self.assertEqual(result["target_id"], "4912345678901234")
        self.assertTrue(result["is_group"])
        self.assertEqual(result["voice_message_count"], 3)
        self.assertEqual(result["voice_file_count"], 2)
        self.assertEqual(result["downloaded"], 1)
        self.assertEqual(result["skipped"], 1)
        self.assertEqual(result["failed"], 0)
        self.assertEqual(len(result["items"]), 2)
        by_fid = {item["voice_id"]: item for item in result["items"]}
        self.assertEqual(by_fid[VOICE_A]["mids"], ["m1", "m2"])
        self.assertEqual(by_fid[VOICE_B]["mids"], ["m4"])

    def test_voice_without_valid_audio_url_reports_failure(self):
        history = {"ok": True, "items": [{"mid": "m3", "is_voice": True, "voice_ids": ["bad/id"], "voice_urls": ["https://evil.test/amrdata/1"]}]}
        self.client.get_conversation = mock.Mock(return_value=history)
        with mock.patch("util.chat.weibo_chat.download_voice_file") as download:
            result = self.client.download_voice_messages(uid="1669879400", output_dir=self.out)
        download.assert_not_called()
        self.assertFalse(result["ok"])
        self.assertEqual(result["voice_message_count"], 1)
        self.assertEqual(result["voice_file_count"], 0)
        self.assertEqual(result["failed"], 1)
        self.assertEqual(result["items"][0]["mids"], ["m3"])
        self.assertIn("未提供可下载的音频地址", result["items"][0]["error"])

    def test_default_output_directory_and_empty_voice_history(self):
        self.client.get_conversation = mock.Mock(return_value={"ok": True, "items": [{"mid": "m1", "is_voice": False}]})
        result = self.client.download_voice_messages(uid="1669879400", count=9, max_id=77, unfollow=True, folder_id="folder-1")
        self.assertTrue(result["ok"])
        self.assertEqual(result["voice_message_count"], 0)
        self.assertEqual(result["output_dir"], os.path.join(self.root, "weibo_data", "chat_voices", datetime.now().strftime("%Y%m%d")))
        self.client.get_conversation.assert_called_once_with(uid="1669879400", count=9, max_id=77, unfollow=True, folder_id="folder-1")
        self.assertEqual(result["items"], [])

    def test_http_transport_without_cookie_does_not_leak_or_request(self):
        http_client = WeiboChatClient(project_root=self.root, passthrough_base_url="http://127.0.0.1:15001", auto_refresh=False)
        http_client.get_conversation = mock.Mock(return_value={"ok": True, "items": [{"mid": "m1", "is_voice": True, "voice_urls": [_url(VOICE_A)]}]})
        with mock.patch("util.chat.weibo_chat.download_voice_file") as download:
            result = http_client.download_voice_messages(uid="1669879400", output_dir=self.out)
        download.assert_not_called()
        self.assertFalse(result["ok"])
        self.assertEqual(result["failed"], 1)
        self.assertIn("/api/chat/voices/download", result["items"][0]["error"])
        self.assertEqual(result["voice_file_count"], 1)
        self.assertEqual(result["downloaded"], 0)

    def test_explicit_cookie_allows_http_client_to_download(self):
        http_client = WeiboChatClient(cookie="SUB=explicit_cookie", project_root=self.root, passthrough_base_url="http://127.0.0.1:15001", auto_refresh=False)
        http_client.get_conversation = mock.Mock(return_value={"ok": True, "items": [{"mid": "m1", "is_voice": True, "voice_urls": [_url(VOICE_A)]}]})
        fake_result = {"voice_id": VOICE_A, "status": "downloaded", "path": os.path.join(self.out, VOICE_A + ".mp3"), "size": 216, "attempts": 1, "error": ""}
        with mock.patch("util.chat.weibo_chat.download_voice_file", return_value=fake_result) as download:
            result = http_client.download_voice_messages(uid="1669879400", output_dir=self.out)
        self.assertTrue(result["ok"])
        self.assertEqual(download.call_args.args[2], "SUB=explicit_cookie")
        self.assertEqual(result["items"][0]["mids"], ["m1"])

    def test_local_client_resolves_file_cookie_for_download(self):
        os.makedirs(os.path.join(self.root, "config"), exist_ok=True)
        with open(os.path.join(self.root, "config", "config.json"), "w", encoding="utf-8") as handle:
            json.dump({"cookie": "SUB=file_cookie"}, handle)
        local = WeiboChatClient(project_root=self.root, auto_refresh=False)
        self.assertEqual(local._resolve_direct_cookie(), "SUB=file_cookie")
        local.get_conversation = mock.Mock(return_value={"ok": True, "items": [{"mid": "m1", "is_voice": True, "voice_urls": [_url(VOICE_A)]}]})
        with mock.patch("util.chat.weibo_chat.download_voice_file", return_value={"voice_id": VOICE_A, "status": "downloaded", "path": "x", "size": 216, "attempts": 1, "error": ""}) as download:
            result = local.download_voice_messages(uid="1669879400")
        self.assertTrue(result["ok"])
        self.assertEqual(download.call_args.args[2], "SUB=file_cookie")

    def test_download_partial_failure_reports_unsuccessful_result(self):
        self.client.get_conversation = mock.Mock(return_value={"ok": True, "items": [{"mid": "m1", "is_voice": True, "voice_urls": [_url(VOICE_A)]}]})
        failed = {"voice_id": VOICE_A, "status": "failed", "path": "", "size": 0, "attempts": 3, "error": "HTTP 503"}
        with mock.patch("util.chat.weibo_chat.download_voice_file", return_value=failed):
            result = self.client.download_voice_messages(uid="1669879400", output_dir=self.out)
        self.assertFalse(result["ok"])
        self.assertEqual((result["downloaded"], result["failed"]), (0, 1))
        self.assertEqual(result["items"][0]["error"], "HTTP 503")


@unittest.skipIf(service is None, "Flask is not installed")
class VoiceServiceEndpointTest(unittest.TestCase):
    def setUp(self):
        self.http = service.app.test_client()
        self.fake = mock.MagicMock()
        self.fake.trace = [{"path": "/webim/fake", "status": 200}]
        self.fake.download_voice_messages.return_value = {"ok": True, "items": [{"voice_id": VOICE_A, "status": "downloaded"}], "downloaded": 1, "message": "done"}

    def test_dm_download_passes_all_options_and_returns_envelope(self):
        with mock.patch.object(service, "WeiboChatClient", return_value=self.fake):
            response = self.http.post("/api/chat/voices/download", json={"uid": " 1669879400 ", "count": "7", "max_id": "91", "unfollow": True, "folder_id": "folder-1", "output_dir": " C:/voice-out "})
        self.assertEqual(response.status_code, 200)
        body = response.get_json()
        self.assertEqual(body["code"], 200)
        self.assertTrue(body["data"]["ok"])
        self.assertEqual(body["passthrough"], self.fake.trace)
        self.fake.download_voice_messages.assert_called_once_with(uid="1669879400", gid="", count=7, max_id=91, unfollow=True, folder_id="folder-1", output_dir="C:/voice-out")

    def test_long_uid_targets_group_and_bad_integers_use_defaults(self):
        with mock.patch.object(service, "WeiboChatClient", return_value=self.fake):
            response = self.http.post("/api/chat/voices/download", json={"uid": "4912345678901234", "count": "nope", "max_id": "bad", "unfollow": False})
        self.assertEqual(response.status_code, 200)
        self.fake.download_voice_messages.assert_called_once_with(uid="", gid="4912345678901234", count=20, max_id=0, unfollow=False, folder_id=None, output_dir=None)

    def test_missing_target_returns_400_without_creating_client(self):
        with mock.patch.object(service, "WeiboChatClient") as factory:
            response = self.http.post("/api/chat/voices/download", json={})
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.get_json()["code"], 400)
        self.assertFalse(response.get_json()["data"]["ok"])
        factory.assert_not_called()

    def test_failed_download_maps_to_400_response(self):
        self.fake.download_voice_messages.return_value = {"ok": False, "failed": 1, "items": [{"status": "failed"}]}
        with mock.patch.object(service, "WeiboChatClient", return_value=self.fake):
            response = self.http.post("/api/chat/voices/download", json={"gid": "4912345678901234"})
        self.assertEqual(response.status_code, 400)
        self.assertFalse(response.get_json()["data"]["ok"])
        self.assertEqual(response.get_json()["passthrough"], self.fake.trace)
        self.fake.download_voice_messages.assert_called_once_with(uid="", gid="4912345678901234", count=20, max_id=0, unfollow=False, folder_id=None, output_dir=None)


class VoiceCliTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        path = os.path.join(_support.PROJECT_ROOT, "skills", "weibo-viewer", "scripts", "weibo_ctl.py")
        spec = importlib.util.spec_from_file_location("weibo_ctl_voice_tests", path)
        cls.cli = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.cli)

    def setUp(self):
        self.root = tempfile.mkdtemp(prefix="weibo-voice-cli-test-")
        self.fake = mock.MagicMock()
        self.fake.transport = "in-process"
        self.fake.trace = [{"path": "/webim/fake", "status": 200}]
        self.history = {"ok": True, "items": [
            {"mid": "v1", "created_at": "2026-12-11 12:00:00", "sender_name": "好友A", "is_voice": True, "voice_ids": [VOICE_A, VOICE_B], "voice_urls": [_url(VOICE_A), _url(VOICE_B)]},
            {"mid": "v2", "created_at": "2026-12-11 12:01:00", "sender_name": "好友B", "is_voice": True, "voice_ids": [VOICE_A], "voice_urls": [_url(VOICE_A)]},
            {"mid": "t1", "text": "普通消息", "is_voice": False},
        ], "messages": [], "raw": {"secret": "do-not-dump-by-default"}, "msg": "ok"}
        self.fake.get_conversation.return_value = self.history

    def tearDown(self):
        _support.remove_tree(self.root)

    def _args(self, **overrides):
        values = dict(action="voices", json=True, raw_json=False, via="auto", verbose=False, uid="1669879400", gid=None, limit=20, max_id=0, unfollow=False, download=False, out=None)
        values.update(overrides)
        return SimpleNamespace(**values)

    def _run(self, args):
        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            self.cli.cmd_chat(args)
        return output.getvalue()

    def test_list_voices_filters_history_and_json_omits_raw(self):
        with mock.patch.object(self.cli, "_build_chat_client", return_value=self.fake):
            out = self._run(self._args(json=True))
        payload = json.loads(out)
        self.assertEqual([m["mid"] for m in payload["messages"]], ["v1", "v2"])
        self.assertEqual(payload["voice_message_count"], 2)
        self.assertEqual(payload["voice_file_count"], 2)
        self.assertNotIn("raw", payload)
        self.assertEqual(payload["passthrough"], self.fake.trace)
        self.fake.get_conversation.assert_called_once_with(uid="1669879400", count=20, max_id=0, unfollow=False)
        with mock.patch.object(self.cli, "_build_chat_client", return_value=self.fake):
            text = self._run(self._args(json=False))
        self.assertIn("[语音] " + _url(VOICE_A), text)
        self.assertIn("[v1]", text)
        self.assertNotIn("[t1]", text)

    def test_local_download_calls_client_and_outputs_result_json(self):
        result = {"ok": True, "downloaded": 1, "skipped": 0, "failed": 0, "message": "done", "items": [{"voice_id": VOICE_A, "status": "downloaded", "path": os.path.join(self.root, VOICE_A + ".mp3")}]}
        self.fake.download_voice_messages.return_value = result
        args = self._args(download=True, out=os.path.join(self.root, "out"))
        with mock.patch.object(self.cli, "_build_chat_client", return_value=self.fake):
            out = self._run(args)
        payload = json.loads(out)
        self.assertEqual(payload["downloaded"], 1)
        self.assertEqual(payload["passthrough"], self.fake.trace)
        self.fake.download_voice_messages.assert_called_once_with(uid="1669879400", gid="", count=20, max_id=0, unfollow=False, output_dir=os.path.abspath(args.out))

    def test_http_download_uses_server_endpoint_with_service_trace(self):
        self.fake.transport = "http"
        server_trace = [{"path": "/webim/server-side", "status": 200}]
        server_result = {"ok": True, "downloaded": 1, "failed": 0, "message": "remote done", "items": []}
        args = self._args(download=True, out=os.path.join(self.root, "out"))
        with mock.patch.object(self.cli, "_build_chat_client", return_value=self.fake), mock.patch.object(self.cli, "http_request", return_value={"code": 200, "data": server_result, "passthrough": server_trace}) as http:
            out = self._run(args)
        payload = json.loads(out)
        self.assertEqual(payload["downloaded"], 1)
        self.assertEqual(payload["passthrough"], server_trace)
        self.fake.download_voice_messages.assert_not_called()
        http.assert_called_once_with("/api/chat/voices/download", method="POST", payload={"uid": "1669879400", "gid": "", "count": 20, "max_id": 0, "unfollow": False, "output_dir": os.path.abspath(args.out)}, timeout=300)

    def test_http_download_failure_exits_nonzero_after_json(self):
        self.fake.transport = "http"
        failed = {"code": 400, "data": {"ok": False, "failed": 1, "message": "部分失败", "items": [{"voice_id": VOICE_A, "status": "failed", "error": "HTTP 503"}]}, "passthrough": []}
        output = io.StringIO()
        with mock.patch.object(self.cli, "_build_chat_client", return_value=self.fake), mock.patch.object(self.cli, "http_request", return_value=failed), contextlib.redirect_stdout(output):
            with self.assertRaises(SystemExit) as raised:
                self.cli.cmd_chat(self._args(download=True))
        self.assertEqual(raised.exception.code, 1)
        payload = json.loads(output.getvalue())
        self.assertFalse(payload["ok"])
        self.assertEqual(payload["items"][0]["error"], "HTTP 503")

    def test_parser_accepts_voices_download_flags(self):
        argv = ["weibo_ctl.py", "chat", "voices", "--uid", "1669879400", "--download", "--out", "out-dir", "--limit", "5", "--json"]
        with mock.patch.object(sys, "argv", argv), mock.patch.object(self.cli, "cmd_chat") as command:
            self.cli.main()
        args = command.call_args.args[0]
        self.assertEqual(args.action, "voices")
        self.assertTrue(args.download)
        self.assertEqual(args.out, "out-dir")
        self.assertEqual(args.limit, 5)
        self.assertTrue(args.json)


if __name__ == "__main__":
    unittest.main()
