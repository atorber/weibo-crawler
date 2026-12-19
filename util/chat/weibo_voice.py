# -*- coding: utf-8 -*-
"""微博 WebIM 私信语音的识别与下载。

WebIM 历史里的语音消息以文本标记 + 附件 ID 表示，音频本体位于
``https://api.weibo.com/amrdata/<fid>``，需要登录 Cookie。这里不依赖浏览器：
调用方只需传入已解析的 Cookie；下载器只访问该固定源并校验真实 MP3 内容。
"""

from __future__ import annotations

import os
import re
import tempfile
import time
from urllib.parse import urlsplit

import requests
from requests.exceptions import RequestException

from util.media.media_check import check_content_length, validate_bytes, validate_file

VOICE_SOURCE = "209678993"
VOICE_TEXT_MARKER = "分享语音"
VOICE_API_HOST = "api.weibo.com"
VOICE_API_ORIGIN = "https://api.weibo.com"
VOICE_REFERER = "https://api.weibo.com/chat"
MAX_VOICE_BYTES = 32 * 1024 * 1024
VOICE_CHUNK_BYTES = 64 * 1024
VOICE_TIMEOUT_SECONDS = 30
VOICE_USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

_VOICE_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,128}$")
_VOICE_PATH_RE = re.compile(r"^/amrdata/([A-Za-z0-9_-]{1,128})/?$")


def is_valid_voice_id(voice_id: str) -> bool:
    """语音 ID 只允许直链路径中的安全字符，禁止路径穿越/查询注入。"""
    return isinstance(voice_id, str) and _VOICE_ID_RE.fullmatch(voice_id) is not None


def voice_url_for_id(voice_id: str) -> str:
    """构造 WebIM 语音的标准下载地址；非法 ID 抛 ValueError。"""
    if not is_valid_voice_id(str(voice_id or "").strip()):
        raise ValueError("非法微博语音 ID")
    return f"{VOICE_API_ORIGIN}/amrdata/{str(voice_id).strip()}?source={VOICE_SOURCE}"


def normalize_voice_url(url: str | None) -> str:
    """只接受 api.weibo.com 的 /amrdata/<fid> 地址并返回规范 HTTPS 地址。

    相对路径 ``/amrdata/...`` 及协议相对地址也兼容；其他域名（包括带相似域名
    的混淆地址或 URL 内嵌用户信息/端口）一律返回空字符串，绝不携带 Cookie 访问。
    """
    if not isinstance(url, str):
        return ""
    raw = url.strip()
    if not raw or any(ch in raw for ch in "\r\n\x00"):
        return ""
    if raw.startswith("/amrdata/"):
        raw = VOICE_API_ORIGIN + raw
    elif raw.startswith("//api.weibo.com/"):
        raw = "https:" + raw
    try:
        parts = urlsplit(raw)
        if parts.scheme.lower() not in ("http", "https"):
            return ""
        if parts.username is not None or parts.password is not None:
            return ""
        if parts.port is not None:
            return ""
        if (parts.hostname or "").lower() != VOICE_API_HOST:
            return ""
    except ValueError:
        return ""
    matched = _VOICE_PATH_RE.fullmatch(parts.path or "")
    if not matched:
        return ""
    return voice_url_for_id(matched.group(1))


def _iter_strings(value, depth=0):
    if depth > 8:
        return
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for item in value.values():
            yield from _iter_strings(item, depth + 1)
    elif isinstance(value, (list, tuple)):
        for item in value:
            yield from _iter_strings(item, depth + 1)


def _plain_fids(value):
    if isinstance(value, (str, int)):
        items = [value]
    elif isinstance(value, (list, tuple)):
        items = value
    else:
        return []
    result = []
    for item in items:
        if isinstance(item, bool) or not isinstance(item, (str, int)):
            continue
        text = str(item).strip()
        if is_valid_voice_id(text):
            result.append(text)
    return result


def voice_metadata(raw: dict | None, fallback_fids=None) -> dict:
    """从原始 WebIM 消息提取语音标记、附件 ID 与可下载地址。

    公开 WebIM 实现表明语音消息文本为精确的“分享语音”、附件 ID 在 att_ids，
    下载地址为固定 /amrdata/<fid> 模板。为兼容不同返回形状，也接受 fids、
    标准化后的 fids 以及原始字段里完整的 /amrdata 地址；不猜测 media_type 数值。
    """
    msg = raw if isinstance(raw, dict) else {}
    texts = []
    for key in ("text", "content", "ext_text"):
        val = msg.get(key)
        if isinstance(val, str):
            texts.append(val.strip())
    marked = any(text == VOICE_TEXT_MARKER for text in texts)

    ids = []
    if marked:
        candidates = _plain_fids(msg.get("att_ids"))
        if not candidates:
            candidates = _plain_fids(msg.get("fids"))
        if not candidates:
            candidates = _plain_fids(fallback_fids)
        for fid in candidates:
            if fid not in ids:
                ids.append(fid)

    explicit_urls = []
    for value in _iter_strings(msg):
        if len(value) > 2048 or "amrdata" not in value.lower():
            continue
        normalized = normalize_voice_url(value)
        if normalized and normalized not in explicit_urls:
            explicit_urls.append(normalized)
            fid = normalized.split("/amrdata/", 1)[1].split("?", 1)[0]
            if fid not in ids:
                ids.append(fid)

    urls = []
    if marked:
        for fid in ids:
            try:
                url = voice_url_for_id(fid)
            except ValueError:
                continue
            if url not in urls:
                urls.append(url)
    for url in explicit_urls:
        if url not in urls:
            urls.append(url)
    return {
        "is_voice": bool(marked or explicit_urls),
        "voice_ids": ids,
        "voice_urls": urls,
    }


def _header_value(headers: dict | None, name: str) -> str:
    wanted = name.lower()
    for key, value in (headers or {}).items():
        if str(key).lower() == wanted:
            return str(value)
    return ""


def _safe_error(exc: Exception, cookie: str) -> str:
    message = str(exc) or exc.__class__.__name__
    if cookie:
        message = message.replace(cookie, "***")
    return message[:240]


def _write_atomic(directory: str, destination: str, payload: bytes) -> None:
    fd, temp_path = tempfile.mkstemp(prefix=".weibo-voice-", suffix=".part", dir=directory)
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(payload)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temp_path, destination)
    except BaseException:
        try:
            if os.path.exists(temp_path):
                os.remove(temp_path)
        except OSError:
            pass
        raise


def download_voice_file(
    voice_id: str,
    output_dir: str,
    cookie: str,
    *,
    session_factory=None,
    sleep_func=None,
    max_try: int = 3,
    timeout: float = VOICE_TIMEOUT_SECONDS,
    max_bytes: int = MAX_VOICE_BYTES,
) -> dict:
    """下载一个语音到 ``output_dir/<voice_id>.mp3``。

    返回不抛网络异常的结果字典；状态为 downloaded / skipped / failed。下载请求只
    直连 api.weibo.com、不跟随重定向，Cookie 仅放在本请求的 Cookie 请求头里；
    响应必须通过 Content-Length、大小上限与 MP3 完整帧校验后才原子落盘。
    """
    fid = str(voice_id or "").strip()
    result = {
        "voice_id": fid,
        "status": "failed",
        "path": "",
        "size": 0,
        "attempts": 0,
        "error": "",
    }
    if not is_valid_voice_id(fid):
        result["error"] = "非法微博语音 ID"
        return result
    cookie_text = str(cookie or "").strip()
    if not cookie_text or any(ch in cookie_text for ch in "\r\n"):
        result["error"] = "未配置可用于语音下载的有效微博 Cookie"
        return result
    try:
        directory = os.path.abspath(os.fspath(output_dir))
        os.makedirs(directory, exist_ok=True)
    except (OSError, TypeError, ValueError) as exc:
        result["error"] = f"创建语音保存目录失败: {_safe_error(exc, cookie_text)}"
        return result
    destination = os.path.join(directory, f"{fid}.mp3")
    if os.path.isfile(destination):
        valid, _reason = validate_file(destination)
        if valid:
            result["status"] = "skipped"
            result["path"] = destination
            result["size"] = os.path.getsize(destination)
            result["error"] = ""
            return result
    try:
        url = voice_url_for_id(fid)
    except ValueError as exc:
        result["error"] = str(exc)
        return result

    request_headers = {
        "Accept": "*/*",
        "Accept-Encoding": "identity",
        "Accept-Language": "zh-CN,zh;q=0.9",
        "Referer": VOICE_REFERER,
        "User-Agent": VOICE_USER_AGENT,
        "Cookie": cookie_text,
        "Connection": "close",
    }
    factory = session_factory or requests.Session
    sleeper = sleep_func or time.sleep
    tries = max(1, int(max_try))
    last_error = ""
    attempts = 0
    for attempt in range(1, tries + 1):
        attempts = attempt
        session = None
        response = None
        retryable = False
        try:
            session = factory()
            response = session.get(
                url,
                headers=request_headers,
                timeout=(5, max(1.0, float(timeout))),
                stream=True,
                allow_redirects=False,
            )
            status = int(getattr(response, "status_code", 0))
            if status != 200:
                last_error = f"语音下载失败 (HTTP {status})"
                retryable = status in (408, 425, 429, 500, 502, 503, 504)
            else:
                data = bytearray()
                too_large = False
                for chunk in response.iter_content(chunk_size=VOICE_CHUNK_BYTES):
                    if not chunk:
                        continue
                    if isinstance(chunk, str):
                        chunk = chunk.encode("utf-8")
                    data.extend(chunk)
                    if len(data) > max_bytes:
                        last_error = f"语音响应超过大小上限 ({max_bytes} 字节)"
                        too_large = True
                        break
                if too_large:
                    retryable = False
                else:
                    payload = bytes(data)
                    headers = getattr(response, "headers", {}) or {}
                    length_ok, length_reason = check_content_length(
                        _header_value(headers, "Content-Length"), len(payload)
                    )
                    content_type = _header_value(headers, "Content-Type")
                    valid, reason, _kind, _ext = validate_bytes(
                        payload, url, content_type, ".mp3"
                    )
                    if not length_ok:
                        last_error = f"语音下载不完整: {length_reason}"
                        retryable = True
                    elif not valid:
                        last_error = f"语音内容校验失败: {reason}"
                        retryable = False
                    else:
                        _write_atomic(directory, destination, payload)
                        result["status"] = "downloaded"
                        result["path"] = destination
                        result["size"] = len(payload)
                        result["attempts"] = attempt
                        result["error"] = ""
                        return result
        except (RequestException, OSError) as exc:
            last_error = f"语音下载网络错误: {_safe_error(exc, cookie_text)}"
            retryable = True
        except Exception as exc:
            last_error = f"语音下载失败: {_safe_error(exc, cookie_text)}"
            retryable = False
        finally:
            if response is not None:
                close_response = getattr(response, "close", None)
                if callable(close_response):
                    try:
                        close_response()
                    except Exception:
                        pass
            if session is not None:
                close_session = getattr(session, "close", None)
                if callable(close_session):
                    try:
                        close_session()
                    except Exception:
                        pass
        if retryable and attempt < tries:
            try:
                sleeper(min(2.0, 0.5 * attempt))
            except Exception:
                pass
            continue
        break
    result["attempts"] = attempts
    result["error"] = last_error or "语音下载失败"
    return result
