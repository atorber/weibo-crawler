# -*- coding: utf-8 -*-
"""Process-local capabilities for opening downloaded voice directories."""

import ipaddress
import os
import secrets
import subprocess
import sys
from urllib.parse import urlsplit

from itsdangerous import BadData, URLSafeSerializer


_signer = URLSafeSerializer(secrets.token_bytes(32), salt="chat-voice-directory-v1")


def issue_directory_token(path):
    """Only issue capabilities for directories that already exist; never create one."""
    try:
        if not isinstance(path, str) or not path.strip():
            return ""
        original = os.path.abspath(path)
        resolved = os.path.realpath(original)
        if not os.path.isdir(resolved):
            return ""
        return _signer.dumps({"path": original, "realpath": resolved})
    except (OSError, ValueError, TypeError):
        return ""


def resolve_directory_token(token):
    """Validate a server-issued capability and reject changed symlink targets."""
    if not isinstance(token, str) or not token or len(token) > 16384:
        raise ValueError("请提供服务所在电脑签发的有效目录令牌 directory_token")
    try:
        data = _signer.loads(token)
        original, resolved = data["path"], data["realpath"]
        if (
            not isinstance(original, str)
            or not isinstance(resolved, str)
            or not os.path.isabs(original)
            or not os.path.isabs(resolved)
            or os.path.normcase(os.path.realpath(original)) != os.path.normcase(resolved)
            or os.path.normcase(os.path.realpath(resolved)) != os.path.normcase(resolved)
        ):
            raise ValueError("服务所在电脑的目录目标已改变，请重新获取目录令牌")
    except (BadData, KeyError, TypeError, OSError) as exc:
        raise ValueError("服务所在电脑的目录令牌无效，请重新获取") from exc
    if not os.path.isdir(resolved):
        raise FileNotFoundError("服务所在电脑的语音目录不存在，请先下载语音")
    return resolved


def directory_info(path):
    path = os.path.abspath(path)
    token = issue_directory_token(path)
    return {"path": path, "exists": bool(token), "directory_token": token}


def add_download_directory_token(result):
    """A successful on-disk item must belong to the returned output directory."""
    result.pop("directory_token", None)
    directory = result.get("output_dir")
    if not isinstance(directory, str) or not directory.strip():
        return
    try:
        resolved = os.path.realpath(directory)
        for item in result.get("items") or []:
            if not isinstance(item, dict) or item.get("status") not in ("downloaded", "skipped"):
                continue
            path = item.get("path")
            if (
                isinstance(path, str)
                and path
                and os.path.isfile(path)
                and os.path.commonpath([resolved, os.path.realpath(path)]) == resolved
            ):
                token = issue_directory_token(directory)
                if token:
                    result["directory_token"] = token
                return
    except (OSError, ValueError, TypeError):
        return


def _origin_tuple(value):
    parsed = urlsplit(value)
    if (parsed.scheme not in ("http", "https") or not parsed.hostname
            or parsed.username is not None or parsed.password is not None
            or parsed.path not in ("", "/") or parsed.query or parsed.fragment):
        raise ValueError("invalid origin")
    port = parsed.port
    if port is None:
        port = 443 if parsed.scheme == "https" else 80
    return parsed.scheme, parsed.hostname.lower(), port


def is_local_directory_request(remote_addr, origin, host_url):
    try:
        address = ipaddress.ip_address(remote_addr or "")
        mapped = getattr(address, "ipv4_mapped", None)
        if not (address.is_loopback or (mapped is not None and mapped.is_loopback)):
            return False
        return origin is None or _origin_tuple(origin) == _origin_tuple(host_url)
    except (ValueError, TypeError):
        return False


def open_directory(path):
    """Ask the server computer desktop to open a verified directory, without a shell."""
    if sys.platform == "win32":
        os.startfile(path)
        return
    if sys.platform == "darwin":
        command = ["open", path]
    else:
        if not (os.environ.get("DISPLAY") or os.environ.get("WAYLAND_DISPLAY")):
            raise RuntimeError("服务所在电脑没有可用的桌面会话，请在该电脑手动打开目录")
        command = ["xdg-open", path]
    subprocess.run(command, check=True, timeout=10, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
