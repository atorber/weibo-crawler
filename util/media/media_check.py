"""媒体文件轻量校验：文件头/尾部、常见容器签名与 Content-Length。

纯函数模块：不联网、不写文件，便于单元测试。
目标是拦截常见的「非媒体内容 / 明显不完整 / 内容长度不符」，
不做解码级校验（图片解码、视频可播放性留给更重的检查）。
"""

from __future__ import annotations

import os

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp", ".tif", ".tiff"}
VIDEO_EXTENSIONS = {".mp4", ".mov", ".m4v", ".webm"}
AUDIO_EXTENSIONS = {".mp3"}

# MPEG Layer III bitrate tables (kbps)。索引 0（free）与 15（bad）不合法。
_MP3_BITRATES_V1 = (0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320)
_MP3_BITRATES_V2 = (0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160)
_MP3_SAMPLE_RATES = {3: (44100, 48000, 32000), 2: (22050, 24000, 16000), 0: (11025, 12000, 8000)}

_HTML_PREFIXES = (
    b"<!doctype",
    b"<html",
    b"<head",
    b"<body",
    b"<?xml",
)


def looks_like_html(data: bytes) -> bool:
    """判断内容是否像 HTML/XML 错误页（CDN 拦截页常见）。"""
    head = (data or b"")[:512].lstrip().lower()
    return head.startswith(_HTML_PREFIXES)


def _mp3_frame_header(data: bytes, offset: int) -> tuple[int, int, int] | None:
    """解析一个 MPEG Layer III 帧头，返回 (帧长, 版本位, 采样率)。"""
    if offset < 0 or offset + 4 > len(data):
        return None
    b0, b1, b2, b3 = data[offset : offset + 4]
    if b0 != 0xFF or (b1 & 0xE0) != 0xE0:
        return None
    version = (b1 >> 3) & 0x03
    if version == 1 or ((b1 >> 1) & 0x03) != 1:  # 保留版本 / 非 Layer III
        return None
    bitrate_idx = b2 >> 4
    sample_idx = (b2 >> 2) & 0x03
    if bitrate_idx in (0, 15) or sample_idx == 3 or (b3 & 0x03) == 2:
        return None
    bitrate = (_MP3_BITRATES_V1 if version == 3 else _MP3_BITRATES_V2)[bitrate_idx] * 1000
    sample_rate = _MP3_SAMPLE_RATES[version][sample_idx]
    padding = (b2 >> 1) & 0x01
    coeff = 144 if version == 3 else 72
    frame_length = coeff * bitrate // sample_rate + padding
    if frame_length < 4:
        return None
    return frame_length, version, sample_rate


def _id3v2_total_size(data: bytes) -> int | None:
    """返回开头 ID3v2 标签总字节数（含头和可选 footer）；非法返回 None。"""
    if len(data) < 10 or data[:3] != b"ID3":
        return None
    if data[3] == 0xFF or data[4] == 0xFF or any(b & 0x80 for b in data[6:10]):
        return None
    size = 0
    for b in data[6:10]:
        size = (size << 7) | b
    footer = 10 if data[5] & 0x10 else 0
    return 10 + size + footer


def _validate_mp3(data: bytes) -> tuple[bool, str]:
    """校验 MP3 的 ID3v2/ID3v1 与每一帧边界，能识别截断和尾随垃圾。"""
    total = len(data)
    offset = 0
    while offset < total and data[offset : offset + 3] == b"ID3":
        tag_size = _id3v2_total_size(data[offset:])
        if tag_size is None:
            return False, "MP3 的 ID3v2 标签头无效"
        if offset + tag_size > total:
            return False, "MP3 不完整（ID3v2 标签被截断）"
        offset += tag_size
    end = total
    if end - offset >= 128 and data[end - 128 : end - 125] == b"TAG":
        end -= 128
    if offset >= end:
        return False, "MP3 缺少音频帧"
    reference = None
    frames = 0
    while offset < end:
        header = _mp3_frame_header(data, offset)
        if header is None:
            return False, f"MP3 音频帧损坏（字节偏移 {offset}）"
        frame_length, version, sample_rate = header
        if offset + frame_length > end:
            return False, f"MP3 音频帧不完整（字节偏移 {offset}）"
        if reference is None:
            reference = (version, sample_rate)
        elif reference != (version, sample_rate):
            return False, f"MP3 音频帧采样参数不一致（字节偏移 {offset}）"
        offset += frame_length
        frames += 1
    if frames < 2:
        return False, "MP3 音频帧过少（可能下载截断）"
    return True, ""


def detect_kind(data: bytes) -> str:
    """根据文件头判断媒体类型；返回 jpeg/…/webm/mp3/html/unknown/empty。"""
    if not data:
        return "empty"
    if data.startswith(b"\xff\xd8\xff"):
        return "jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if data.startswith((b"GIF87a", b"GIF89a")):
        return "gif"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    if data.startswith(b"BM"):
        return "bmp"
    if data.startswith((b"II*\x00", b"MM\x00*")):
        return "tiff"
    if len(data) >= 12 and data[4:8] == b"ftyp":
        # QuickTime 的 ftyp major brand 是 "qt  "；其余（isom/mp42/avc1/M4V…）按 mp4 处理。
        # 不能把任何 ftyp 都当 mp4：否则 Live Photo 的 .mov 会被改成 .mp4，
        # 与按 URL 生成的 Markdown 链接分叉。
        if data[8:12] == b"qt  ":
            return "mov"
        return "mp4"
    if data.startswith(b"\x1aE\xdf\xa3"):
        return "webm"
    if (
        data.startswith(b"ID3")
        and len(data) >= 10
        and data[3] != 0xFF
        and data[4] != 0xFF
        and not any(b & 0x80 for b in data[6:10])
    ) or _mp3_frame_header(data, 0) is not None:
        return "mp3"
    if looks_like_html(data):
        return "html"
    return "unknown"

def _tail_endswith(data: bytes, suffix: bytes, window: int = 1024) -> bool:
    """允许文件末尾有少量附加字节，但仍要求目标尾部标记出现在末尾窗口内。"""
    if data.endswith(suffix):
        return True
    return suffix in data[-window:]


def validate_bytes(
    data: bytes,
    url: str = "",
    content_type: str = "",
    expected_ext: str | None = None,
) -> tuple[bool, str, str, str | None]:
    """校验下载到的字节内容。

    返回 (ok, reason, kind, detected_extension)。
    - 图片：校验文件头与关键尾部标记；
    - 视频：校验常见容器签名（ftyp / EBML）；
    - 音频：MP3 校验 ID3 标签边界并逐帧核对到文件末尾；
    - HTML/XML 错误页：直接判失败；
    - 无法识别的类型：如果 URL/期望扩展名表明是媒体，则判失败，否则放行。
    """
    if not data:
        return False, "内容为空", "empty", None

    kind = detect_kind(data)
    if kind == "html":
        return False, "内容是 HTML/XML 错误页", kind, None

    if kind == "jpeg":
        if not _tail_endswith(data, b"\xff\xd9"):
            return False, "JPEG 不完整（缺少 EOI 结尾）", kind, ".jpg"
        return True, "", kind, ".jpg"

    if kind == "png":
        if not _tail_endswith(data, b"IEND\xaeB`\x82"):
            return False, "PNG 不完整（缺少 IEND 结尾）", kind, ".png"
        return True, "", kind, ".png"

    if kind == "gif":
        if not _tail_endswith(data, b";"):
            return False, "GIF 不完整（缺少结尾分号）", kind, ".gif"
        return True, "", kind, ".gif"

    if kind == "webp":
        return True, "", kind, ".webp"
    if kind == "bmp":
        return True, "", kind, ".bmp"
    if kind == "tiff":
        return True, "", kind, ".tiff"
    if kind == "mp4":
        return True, "", kind, ".mp4"
    if kind == "mov":
        return True, "", kind, ".mov"
    if kind == "webm":
        return True, "", kind, ".webm"
    if kind == "mp3":
        ok, reason = _validate_mp3(data)
        return ok, reason, kind, ".mp3" if ok else None

    # unknown：如果期望/URL/Content-Type 表明应该是媒体，则不能放行
    lower_url = (url or "").split("?")[0].lower()
    url_ext = os.path.splitext(lower_url)[1]
    expected = (expected_ext or "").lower()
    content = (content_type or "").lower()
    media_hint = (
        expected in IMAGE_EXTENSIONS
        or expected in VIDEO_EXTENSIONS
        or expected in AUDIO_EXTENSIONS
        or url_ext in IMAGE_EXTENSIONS
        or url_ext in VIDEO_EXTENSIONS
        or url_ext in AUDIO_EXTENSIONS
        or content.startswith("image/")
        or content.startswith("video/")
        or content.startswith("audio/")
    )
    if media_hint:
        return False, "无法识别的媒体格式（可能是错误页或异常响应）", kind, None
    return True, "", kind, None


def check_content_length(header_value, actual_length: int) -> tuple[bool, str]:
    """比对响应头 Content-Length 与实际下载字节数；没有该头时放行。"""
    if header_value is None or header_value == "":
        return True, ""
    try:
        expected = int(str(header_value).strip())
    except (TypeError, ValueError):
        return True, ""
    if expected != actual_length:
        return False, f"Content-Length={expected}，实际下载={actual_length}"
    return True, ""


def validate_file(path: str) -> tuple[bool, str]:
    """轻量校验本地已存在的媒体文件（非空 + 头部/尾部检查）。

    只对能识别的格式做完整性检查；无法识别的格式只要非空就放行，
    避免把合法但少见的格式误判为损坏。
    """
    try:
        size = os.path.getsize(path)
    except OSError as e:
        return False, f"无法读取文件大小: {e}"
    if size <= 0:
        return False, "文件为空（0 字节）"

    try:
        with open(path, "rb") as f:
            head = f.read(64)
            if size > 64:
                f.seek(max(0, size - 1024))
                tail = f.read(1024)
            else:
                tail = head
    except OSError as e:
        return False, f"无法读取文件: {e}"

    kind = detect_kind(head)
    if kind == "html":
        return False, "内容是 HTML/XML 错误页"
    if kind == "jpeg":
        return (True, "") if _tail_endswith(tail, b"\xff\xd9") else (False, "JPEG 不完整（缺少 EOI 结尾）")
    if kind == "png":
        return (True, "") if _tail_endswith(tail, b"IEND\xaeB`\x82") else (False, "PNG 不完整（缺少 IEND 结尾）")
    if kind == "gif":
        # GIF 必须以分号结尾（随机 0x3B 字节不能作为完整性依据）
        if not tail.rstrip().endswith(b";"):
            return False, "GIF 不完整（缺少结尾分号）"
        return True, ""
    if kind in ("mp4", "mov"):
        if size < 64:
            return False, "视频文件过小（可能下载截断）"
        probes = head + tail
        if b"moov" in probes or b"mdat" in probes:
            return True, ""
        return False, "视频容器不完整（缺少 moov/mdat 标记）"
    if kind == "webm":
        if size < 64:
            return False, "视频文件过小（可能下载截断）"
        probes = head + tail
        # 完整 WebM 尾部有 Segment 结束标记；EBML 头只证明开头存在。
        if b"\x1f\x43\xb6\x75" in probes:
            return True, ""
        # 过小且无结束标记的 WebM 判定为损坏。
        return (True, "") if size >= 1024 else (False, "WebM 文件过小（可能下载截断）")
    if kind == "mp3":
        try:
            with open(path, "rb") as f:
                ok, reason = _validate_mp3(f.read())
            return ok, reason
        except OSError as e:
            return False, f"无法读取文件: {e}"
    # 未知格式：过小文件几乎必然是截断/垃圾，已知格式的完整性检查见上
    if size < 32:
        return False, "文件过小（可能下载截断）"
    return True, ""
