"""Weibo Direct Message & Group Chat (pcweibochat / api.weibo.com/webim) client."""

from util.chat.weibo_chat import (
    DEFAULT_CHUNK_KB,
    MAX_CHAT_IMAGE_BYTES,
    WEBIM_BASE_URL,
    WEBIM_REFERER,
    WEBIM_SOURCE,
    WeiboChatClient,
    is_group_id,
)
from util.chat.weibo_voice import (
    MAX_VOICE_BYTES,
    VOICE_TEXT_MARKER,
    download_voice_file,
    normalize_voice_url,
    voice_metadata,
    voice_url_for_id,
)

__all__ = [
    "DEFAULT_CHUNK_KB",
    "MAX_CHAT_IMAGE_BYTES",
    "MAX_VOICE_BYTES",
    "VOICE_TEXT_MARKER",
    "WEBIM_BASE_URL",
    "WEBIM_REFERER",
    "WEBIM_SOURCE",
    "WeiboChatClient",
    "download_voice_file",
    "is_group_id",
    "normalize_voice_url",
    "voice_metadata",
    "voice_url_for_id",
]
