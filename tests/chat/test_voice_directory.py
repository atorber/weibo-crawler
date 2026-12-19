# -*- coding: utf-8 -*-

import os
import subprocess
import tempfile
import unittest
from unittest import mock

from tests import _support

_support.bootstrap()
service = _support.import_service_isolated()
if service is not None:
    from util.chat import voice_directory


@unittest.skipIf(service is None, "Flask is not installed")
class VoiceDirectoryTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="weibo-voice-directory-")
        self.root = self.temp.name
        self.directory = os.path.join(self.root, "weibo_data", "chat_voices")
        self.http = service.app.test_client()
        self.base_patch = mock.patch.object(service, "BASE_DIR", self.root)
        self.base_patch.start()

    def tearDown(self):
        self.base_patch.stop()
        self.temp.cleanup()

    def _token(self):
        os.makedirs(self.directory, exist_ok=True)
        return voice_directory.issue_directory_token(self.directory)

    def _post(self, token, **kwargs):
        return self.http.post("/api/chat/voices/open-directory", json={"directory_token": token}, **kwargs)

    def _download(self, result, **kwargs):
        client = mock.Mock()
        client.trace = []
        client.download_voice_messages.return_value = result
        with mock.patch.object(service, "_chat_client", return_value=client):
            return self.http.post("/api/chat/voices/download", json={"uid": "123"}, **kwargs)

    def _file(self):
        os.makedirs(self.directory, exist_ok=True)
        path = os.path.join(self.directory, "voice.mp3")
        with open(path, "wb") as handle:
            handle.write(b"saved voice")
        return path

    def test_default_directory_missing_is_reported_without_creation(self):
        response = self.http.get("/api/chat/voices/directory")
        self.assertEqual(response.status_code, 200)
        body = response.get_json()
        self.assertEqual(body["code"], 200)
        self.assertEqual(body["data"], {"path": self.directory, "exists": False, "directory_token": ""})
        self.assertFalse(os.path.exists(self.directory))

    def test_directory_get_only_issues_token_to_local_same_origin_reader(self):
        self._token()
        remote = self.http.get("/api/chat/voices/directory", environ_overrides={"REMOTE_ADDR": "192.0.2.1", "HTTP_X_FORWARDED_FOR": "127.0.0.1"})
        data = remote.get_json()["data"]
        self.assertTrue(data["exists"])
        self.assertEqual(data["directory_token"], "")
        self.assertIn("只能在该电脑本机同源页面打开", remote.get_json()["message"])
        with self.assertRaises(ValueError):
            voice_directory.resolve_directory_token(data["directory_token"])
        local = self.http.get("/api/chat/voices/directory", headers={"Origin": "http://localhost"})
        local_data = local.get_json()["data"]
        self.assertEqual(voice_directory.resolve_directory_token(local_data["directory_token"]), os.path.realpath(self.directory))
        cross_origin = self.http.get("/api/chat/voices/directory", headers={"Origin": "http://evil.test"})
        self.assertEqual(cross_origin.get_json()["data"]["directory_token"], "")

    def test_open_success_with_same_origin(self):
        token = self._token()
        with mock.patch.object(voice_directory, "open_directory") as opener:
            response = self._post(token, headers={"Origin": "http://localhost"})
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.get_json()["data"]["ok"])
        self.assertIn("服务所在电脑", response.get_json()["message"])
        opener.assert_called_once_with(os.path.realpath(self.directory))

    def test_open_accepts_ipv6_loopback_and_default_port_origin(self):
        with mock.patch.object(voice_directory, "open_directory") as opener:
            response = self._post(self._token(), headers={"Origin": "http://localhost:80"}, environ_overrides={"REMOTE_ADDR": "::1"})
        self.assertEqual(response.status_code, 200)
        opener.assert_called_once()

    def test_remote_request_is_forbidden_even_with_forwarded_loopback(self):
        with mock.patch.object(voice_directory, "open_directory") as opener:
            response = self._post(self._token(), environ_overrides={"REMOTE_ADDR": "192.0.2.1"}, headers={"X-Forwarded-For": "127.0.0.1"})
        self.assertEqual(response.status_code, 403)
        self.assertIn("服务所在电脑", response.get_json()["message"])
        opener.assert_not_called()

    def test_cross_origin_and_invalid_origin_are_forbidden(self):
        token = self._token()
        for origin in ("http://evil.test", "https://localhost", "http://localhost:8080", "http://localhost:0", "null", "http://localhost@evil.test", "http://localhost/extra"):
            with self.subTest(origin=origin), mock.patch.object(voice_directory, "open_directory") as opener:
                self.assertEqual(self._post(token, headers={"Origin": origin}).status_code, 403)
                opener.assert_not_called()

    def test_missing_invalid_or_raw_path_token_returns_400(self):
        token = self._token()
        for bad in (None, "", "nonsense", token + "tampered", self.directory, {}, []):
            with self.subTest(token=bad), mock.patch.object(voice_directory, "open_directory") as opener:
                response = self._post(bad)
                self.assertEqual(response.status_code, 400)
                opener.assert_not_called()
        response = self.http.post("/api/chat/voices/open-directory", json={"path": self.directory})
        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.http.post("/api/chat/voices/open-directory", json=["bad"]).status_code, 400)

    def test_deleted_directory_returns_404(self):
        token = self._token()
        os.rmdir(self.directory)
        with mock.patch.object(voice_directory, "open_directory") as opener:
            self.assertEqual(self._post(token).status_code, 404)
        opener.assert_not_called()

    def test_changed_symlink_resolution_is_rejected(self):
        token = self._token()
        original_realpath = os.path.realpath
        def changed(path):
            return os.path.join(self.root, "swapped") if path == self.directory else original_realpath(path)
        with mock.patch.object(voice_directory.os.path, "realpath", side_effect=changed), mock.patch.object(voice_directory, "open_directory") as opener:
            response = self._post(token)
        self.assertEqual(response.status_code, 400)
        self.assertIn("目标已改变", response.get_json()["message"])
        opener.assert_not_called()

    def test_opener_failures_have_clear_server_computer_error(self):
        token = self._token()
        for error in (OSError("no opener"), RuntimeError("no desktop"), subprocess.CalledProcessError(1, ["open"]), subprocess.TimeoutExpired(["open"], 10)):
            with self.subTest(error=error), mock.patch.object(voice_directory, "open_directory", side_effect=error):
                response = self._post(token)
            self.assertEqual(response.status_code, 500)
            self.assertFalse(response.get_json()["data"]["ok"])
            self.assertIn("服务所在电脑", response.get_json()["message"])

    def test_downloaded_and_skipped_files_issue_directory_token(self):
        path = self._file()
        for status in ("downloaded", "skipped"):
            with self.subTest(status=status):
                response = self._download({"ok": True, "output_dir": self.directory, "items": [{"status": status, "path": path}]})
                self.assertEqual(response.status_code, 200)
                data = response.get_json()["data"]
                self.assertEqual(voice_directory.resolve_directory_token(data["directory_token"]), os.path.realpath(self.directory))

    def test_remote_or_cross_origin_download_cannot_obtain_directory_token(self):
        result = {"ok": True, "output_dir": self.directory, "items": [{"status": "downloaded", "path": self._file()}]}
        for environ, headers in (({"REMOTE_ADDR": "192.0.2.1"}, {}), ({}, {"Origin": "http://evil.test"})):
            with self.subTest(environ=environ, headers=headers):
                response = self._download(dict(result), environ_overrides=environ, headers=headers)
                self.assertEqual(response.status_code, 200)
                self.assertNotIn("directory_token", response.get_json()["data"])
        local = self._download(result, headers={"Origin": "http://localhost"})
        self.assertTrue(local.get_json()["data"]["directory_token"])

    def test_partial_download_keeps_400_and_issues_success_directory_token(self):
        response = self._download({"ok": False, "downloaded": 1, "failed": 1, "output_dir": self.directory, "items": [{"status": "downloaded", "path": self._file()}, {"status": "failed", "path": ""}]})
        self.assertEqual(response.status_code, 400)
        data = response.get_json()["data"]
        self.assertFalse(data["ok"])
        self.assertEqual(data["failed"], 1)
        self.assertTrue(data["directory_token"])

    def test_empty_failed_or_fake_downloads_do_not_issue_token(self):
        path = self._file()
        cases = ([], [{"status": "failed", "path": path}], [{"status": "downloaded", "path": path + "missing"}], [{"status": "downloaded"}], [{"status": "downloaded", "path": self.directory}])
        for items in cases:
            with self.subTest(items=items):
                response = self._download({"ok": True, "output_dir": self.directory, "items": items})
                self.assertEqual(response.status_code, 200)
                self.assertNotIn("directory_token", response.get_json()["data"])

    def test_download_file_outside_output_directory_cannot_authorize_it(self):
        path = self._file()
        other = os.path.join(self.root, "other")
        os.makedirs(other)
        response = self._download({"ok": True, "output_dir": other, "items": [{"status": "downloaded", "path": path}]})
        self.assertNotIn("directory_token", response.get_json()["data"])

    def test_missing_download_output_directory_preserves_success(self):
        response = self._download({"ok": True, "items": [{"status": "downloaded", "path": self._file()}]})
        self.assertEqual(response.status_code, 200)
        self.assertNotIn("directory_token", response.get_json()["data"])

    def test_windows_opener_uses_startfile(self):
        with mock.patch.object(voice_directory.sys, "platform", "win32"), mock.patch.object(voice_directory.os, "startfile", create=True) as startfile, mock.patch.object(voice_directory.subprocess, "run") as run:
            voice_directory.open_directory(self.directory)
        startfile.assert_called_once_with(self.directory)
        run.assert_not_called()

    def test_macos_opener_uses_argument_list_without_shell(self):
        with mock.patch.object(voice_directory.sys, "platform", "darwin"), mock.patch.object(voice_directory.subprocess, "run") as run:
            voice_directory.open_directory(self.directory)
        self.assertEqual(run.call_args.args[0], ["open", self.directory])
        self.assertTrue(run.call_args.kwargs["check"])
        self.assertNotIn("shell", run.call_args.kwargs)

    def test_linux_opener_uses_argument_list_without_shell(self):
        with mock.patch.object(voice_directory.sys, "platform", "linux"), mock.patch.dict(os.environ, {"DISPLAY": ":0"}, clear=True), mock.patch.object(voice_directory.subprocess, "run") as run:
            voice_directory.open_directory(self.directory)
        self.assertEqual(run.call_args.args[0], ["xdg-open", self.directory])
        self.assertNotIn("shell", run.call_args.kwargs)

    def test_headless_linux_fails_without_invoking_opener(self):
        with mock.patch.object(voice_directory.sys, "platform", "linux"), mock.patch.dict(os.environ, {}, clear=True), mock.patch.object(voice_directory.subprocess, "run") as run:
            with self.assertRaisesRegex(RuntimeError, "服务所在电脑没有可用的桌面"):
                voice_directory.open_directory(self.directory)
        run.assert_not_called()


if __name__ == "__main__":
    unittest.main()
