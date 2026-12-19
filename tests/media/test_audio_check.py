"""MP3 音频识别与完整性校验测试（纯函数，不访问网络）。"""

import os
import tempfile
import unittest

from tests import _support  # noqa: E402
from util.media import media_check  # noqa: E402

# 与实存微博语音样本相同的 MPEG 2.5 Layer III / 8 kHz / 8 kbps 帧头（无 ID3，72 字节一帧）。
FRAME_HEADER = b"\xff\xe3\x18\xc4"
FRAME_SIZE = 72
FRAME = FRAME_HEADER + b"\x00" * (FRAME_SIZE - len(FRAME_HEADER))


def mp3_frames(count=4):
    return FRAME * count


def id3v2_tag(payload_size=10, footer=False):
    flags = 0x10 if footer else 0x00
    size = bytes(
        [
            (payload_size >> 21) & 0x7F,
            (payload_size >> 14) & 0x7F,
            (payload_size >> 7) & 0x7F,
            payload_size & 0x7F,
        ]
    )
    body = b"TITLE" + b"x" * max(0, payload_size - 5)
    result = b"ID3\x04\x00" + bytes([flags]) + size + body
    if footer:
        result += b"3DI\x04\x00" + bytes([flags]) + size
    return result


class Mp3DetectionTest(unittest.TestCase):
    def test_detects_actual_style_frame_header(self):
        self.assertEqual(media_check.detect_kind(FRAME), "mp3")
        ok, reason, kind, ext = media_check.validate_bytes(
            mp3_frames(4), "https://api.weibo.com/amrdata/5374949772756506?source=209678993"
        )
        self.assertTrue(ok, reason)
        self.assertEqual((kind, ext), ("mp3", ".mp3"))

    def test_id3v2_and_id3v1_are_skipped(self):
        data = id3v2_tag() + mp3_frames(4) + b"TAG" + b"\x00" * 125
        ok, reason, kind, ext = media_check.validate_bytes(data, "https://e/amrdata/1", "audio/mpeg")
        self.assertTrue(ok, reason)
        self.assertEqual((kind, ext), ("mp3", ".mp3"))

    def test_id3v2_footer_is_skipped(self):
        data = id3v2_tag(payload_size=10, footer=True) + mp3_frames(4)
        ok, reason, _kind, ext = media_check.validate_bytes(data, "https://e/amrdata/1")
        self.assertTrue(ok, reason)
        self.assertEqual(ext, ".mp3")

    def test_vbr_frames_with_different_bitrates_accepted(self):
        # MPEG1 Layer III、44.1kHz：128kbps 帧长 417，160kbps 帧长 522。
        frame_128 = b"\xff\xfb\x90\x00" + b"\x00" * 413
        frame_160 = b"\xff\xfb\xa0\x00" + b"\x00" * 518
        ok, reason, kind, _ext = media_check.validate_bytes(
            frame_128 + frame_160, "https://e/voice"
        )
        self.assertTrue(ok, reason)
        self.assertEqual(kind, "mp3")

    def test_one_frame_is_too_short(self):
        ok, reason, kind, ext = media_check.validate_bytes(mp3_frames(1), "")
        self.assertFalse(ok)
        self.assertEqual(kind, "mp3")
        self.assertIsNone(ext)
        self.assertIn("过少", reason)

    def test_truncated_frame_rejected(self):
        ok, reason, _kind, _ext = media_check.validate_bytes(mp3_frames(4)[:-1], "")
        self.assertFalse(ok)
        self.assertIn("不完整", reason)
        self.assertIn("字节偏移 216", reason)

    def test_trailing_garbage_rejected(self):
        ok, reason, _kind, _ext = media_check.validate_bytes(mp3_frames(4) + b"junk", "")
        self.assertFalse(ok)
        self.assertIn("帧损坏", reason)

    def test_inconsistent_sampling_rejected(self):
        v1_frame = b"\xff\xfb\x90\x00" + b"\x00" * 413
        ok, reason, _kind, _ext = media_check.validate_bytes(mp3_frames(2) + v1_frame, "")
        self.assertFalse(ok)
        self.assertIn("采样参数不一致", reason)

    def test_truncated_or_invalid_id3_rejected(self):
        # 不足 10 字节的 ID3 头不构成合法标签，也不能靠媒体提示被放行。
        ok, reason, kind, _ext = media_check.validate_bytes(
            id3v2_tag()[:8] + mp3_frames(4), "https://e/voice.mp3", "audio/mpeg", ".mp3"
        )
        self.assertFalse(ok)
        self.assertEqual(kind, "unknown")
        self.assertIn("无法识别", reason)
        ok, reason, _kind, _ext = media_check.validate_bytes(
            (id3v2_tag(payload_size=100) + mp3_frames(4))[:108], ""
        )
        self.assertFalse(ok)
        self.assertIn("截断", reason)

    def test_html_and_unknown_audio_rejected(self):
        ok, reason, kind, ext = media_check.validate_bytes(
            b"<!DOCTYPE html><html>login</html>", "https://api.weibo.com/amrdata/1", "audio/mpeg"
        )
        self.assertFalse(ok)
        self.assertEqual(kind, "html")
        self.assertIsNone(ext)
        self.assertIn("HTML", reason)
        ok, reason, kind, ext = media_check.validate_bytes(
            b"not audio", "https://api.weibo.com/amrdata/1", "audio/mpeg", ".mp3"
        )
        self.assertFalse(ok)
        self.assertEqual(kind, "unknown")
        self.assertIsNone(ext)
        self.assertIn("无法识别", reason)

    def test_invalid_frame_header_not_detected_as_mp3(self):
        # Layer II（非 Layer III）或 bitrate index=15 不应识别为 MP3。
        self.assertEqual(media_check.detect_kind(b"\xff\xfd\x90\x00" + b"\x00" * 10), "unknown")
        self.assertEqual(media_check.detect_kind(b"\xff\xfb\xf0\x00" + b"\x00" * 10), "unknown")


class Mp3FileValidationTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()

    def tearDown(self):
        self.tmp.cleanup()

    def _write(self, data):
        path = os.path.join(self.tmp.name, "voice.mp3")
        with open(path, "wb") as f:
            f.write(data)
        return path

    def test_valid_file(self):
        path = self._write(id3v2_tag() + mp3_frames(4))
        ok, reason = media_check.validate_file(path)
        self.assertTrue(ok, reason)

    def test_truncated_and_html_file(self):
        ok, reason = media_check.validate_file(self._write(mp3_frames(4)[:-1]))
        self.assertFalse(ok)
        self.assertIn("不完整", reason)
        ok, reason = media_check.validate_file(self._write(b"<html>nope</html>"))
        self.assertFalse(ok)

    def test_large_valid_file(self):
        ok, reason = media_check.validate_file(self._write(mp3_frames(800)))
        self.assertTrue(ok, reason)


if __name__ == "__main__":
    unittest.main()
