"""Tests for the read-only following timeline and long-text helpers."""

from __future__ import annotations

import json
import os
import sys
import types
import unittest
from unittest import mock
from urllib.parse import quote

sys.path.insert(
    0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
)

from tests import _support  # noqa: E402

_support.bootstrap()

from util.publish.weibo_publisher import WeiboPublisher  # noqa: E402

service = _support.import_service_isolated()


class _FakeCookieJar:
    def __init__(self):
        self._items = {}

    def set(self, name, value, **kwargs):
        self._items[name] = value

    def clear(self):
        self._items.clear()

    def __iter__(self):
        return iter(
            types.SimpleNamespace(name=k, value=v) for k, v in self._items.items()
        )


class _FakeResponse:
    def __init__(self, payload, status_code=200, text=''):
        self._payload = payload
        self.status_code = status_code
        self.text = text

    def json(self):
        if isinstance(self._payload, Exception):
            raise self._payload
        return self._payload


class _FakeSession:
    def __init__(self, get_handlers=None):
        self.headers = {}
        self.cookies = _FakeCookieJar()
        self.get_handlers = get_handlers or {}
        self.calls = []

    def get(self, url, **kwargs):
        self.calls.append(('GET', url, kwargs))
        for key, fn in self.get_handlers.items():
            if key in url:
                return fn(url, self, **kwargs)
        return _FakeResponse({'ok': 1, 'data': {}})

    def post(self, url, **kwargs):
        self.calls.append(('POST', url, kwargs))
        return _FakeResponse({'ok': 1, 'data': {}})


def _auth_get_handlers(uid='10001', screen_name='测试账号', xsrf='xsrf_fresh'):
    def _cfg(url, sess, **kwargs):
        sess.cookies.set('XSRF-TOKEN', xsrf, domain='.weibo.com', path='/')
        return _FakeResponse({'ok': 1, 'data': {}})

    def _detail(url, sess, **kwargs):
        return _FakeResponse(
            {'ok': 1, 'data': {'verified_url': 'https://verified.weibo.com/?uid=' + uid}}
        )

    def _info(url, sess, **kwargs):
        return _FakeResponse({'ok': 1, 'data': {'user': {'screen_name': screen_name}}})

    return {
        '/ajax/statuses/config': _cfg,
        '/ajax/profile/detail': _detail,
        '/ajax/profile/info': _info,
    }


def _author(uid='2001', name='关注作者', verified=False):
    return {
        'idstr': uid,
        'screen_name': name,
        'profile_image_url': '//tvax3.sinaimg.cn/crop.0.0.100/avatar_' + uid + '.jpg',
        'verified': verified,
    }


def _post(mid, **overrides):
    post = {
        'idstr': mid,
        'mblogid': 'M' + mid,
        'created_at': 'Wed Dec 17 10:00:00 +0800 2025',
        'text_raw': '正文 ' + mid,
        'isLongText': False,
        'user': _author(),
        'pic_ids': [],
        'pic_infos': {},
        'reposts_count': 1,
        'comments_count': 2,
        'attitudes_count': 3,
    }
    post.update(overrides)
    return post


def _publisher(handlers=None, cookie='SUB=abc'):
    merged = _auth_get_handlers()
    merged.update(handlers or {})
    sess = _FakeSession(get_handlers=merged)
    pub = WeiboPublisher(cookie=cookie, session=sess, auto_refresh=False)
    return pub, sess


def _handler(payload, captured):
    def _fn(url, sess, **kwargs):
        captured['url'] = url
        captured['params'] = kwargs.get('params')
        return _FakeResponse(payload)

    return _fn


class FollowingTimelineTest(unittest.TestCase):
    def test_first_page_filters_ads_and_duplicates(self):
        captured = {}
        payload = {
            'ok': 1,
            'total_number': 2000,
            'max_id_str': '9001',
            'statuses': [
                _post('1', isAd=True),
                _post('2'),
                _post('2'),
                _post('3'),
            ],
        }
        pub, _ = _publisher(
            {'/ajax/feed/friendstimeline': _handler(payload, captured)}
        )
        res = pub.list_following_posts()

        self.assertTrue(res['ok'])
        self.assertEqual([i['mid'] for i in res['items']], ['2', '3'])
        self.assertEqual(res['next_max_id'], '9001')
        self.assertTrue(res['has_more'])
        self.assertEqual(res['total_number'], 2000)
        self.assertTrue(captured['url'].endswith('/ajax/feed/friendstimeline'))
        self.assertEqual(
            captured['params'],
            {'list_id': '', 'refresh': 4, 'since_id': 0, 'max_id': 0, 'count': 20},
        )

    def test_next_page_uses_cursor_and_stops_on_repeated_cursor(self):
        captured = {}
        payload = {'ok': 1, 'statuses': [_post('4')], 'max_id': 9001}
        pub, _ = _publisher(
            {'/ajax/feed/friendstimeline': _handler(payload, captured)}
        )
        res = pub.list_following_posts(max_id='9001')

        self.assertTrue(res['ok'])
        self.assertEqual(captured['params']['refresh'], 0)
        self.assertEqual(captured['params']['max_id'], 9001)
        self.assertFalse(res['has_more'])
        self.assertEqual(res['next_max_id'], '')

    def test_has_more_false_without_usable_cursor(self):
        for payload in (
            {'ok': 1, 'statuses': [_post('5')], 'max_id_str': 'not-a-number'},
            {'ok': 1, 'statuses': [], 'max_id_str': '77'},
        ):
            pub, _ = _publisher(
                {'/ajax/feed/friendstimeline': _handler(payload, {})}
            )
            res = pub.list_following_posts()
            self.assertTrue(res['ok'])
            self.assertFalse(res['has_more'])
            self.assertEqual(res['next_max_id'], '')

    def test_invalid_cursor_is_rejected_without_request(self):
        pub, sess = _publisher()
        for bad in ('abc', '12a', '１２３', '-1', '1.5'):
            res = pub.list_following_posts(max_id=bad)
            self.assertFalse(res['ok'])
            self.assertEqual(res['msg'], 'max_id 必须是数字游标')
            self.assertEqual(res['items'], [])
            self.assertFalse(res['has_more'])
        self.assertFalse(any('friendstimeline' in c[1] for c in sess.calls))

    def test_count_is_clamped(self):
        captured = {}
        payload = {'ok': 1, 'statuses': [], 'max_id_str': ''}
        pub, _ = _publisher(
            {'/ajax/feed/friendstimeline': _handler(payload, captured)}
        )
        pub.list_following_posts(count=500)
        self.assertEqual(captured['params']['count'], 100)
        pub.list_following_posts(count=0)
        self.assertEqual(captured['params']['count'], 1)
        pub.list_following_posts(count='x')
        self.assertEqual(captured['params']['count'], 20)

    def test_upstream_failure_and_bad_json(self):
        pub, _ = _publisher(
            {'/ajax/feed/friendstimeline': _handler({'ok': 0, 'msg': '登录失效'}, {})}
        )
        res = pub.list_following_posts()
        self.assertFalse(res['ok'])
        self.assertIn('登录失效', res['msg'])
        self.assertEqual(res['items'], [])
        self.assertFalse(res['has_more'])

        pub2, _ = _publisher(
            {'/ajax/feed/friendstimeline': _handler(ValueError('bad json'), {})}
        )
        res2 = pub2.list_following_posts()
        self.assertFalse(res2['ok'])
        self.assertIn('加载关注微博失败', res2['msg'])

    def test_requires_login(self):
        sess = _FakeSession(get_handlers=_auth_get_handlers())
        pub = WeiboPublisher(cookie='', session=sess, auto_refresh=False)
        res = pub.list_following_posts()
        self.assertFalse(res['ok'])
        self.assertEqual(res['items'], [])
        self.assertFalse(any('friendstimeline' in c[1] for c in sess.calls))

    def test_normalization_keeps_media_but_not_video_stream(self):
        page_info = {
            'media_info': {
                'media_type': 'video',
                'h5_url': 'https://video.weibo.com/show?fid=1034:1',
                'duration': '12.7',
                'stream_url': 'http://f.video.weibocdn.com/secret.mp4',
                'mp4_hd_url': 'http://f.video.weibocdn.com/hd.mp4',
                'big_pic_info': {
                    'pic_big': {'url': 'https://wx3.sinaimg.cn/cover_big.jpg'}
                },
            }
        }
        retweet = _post(
            '20',
            text_raw='被转发正文',
            pic_ids=['r1'],
            pic_infos={
                'r1': {'bmiddle': {'url': 'https://wx2.sinaimg.cn/bmiddle/r1.jpg'}}
            },
            user=_author('3001', '原作者', True),
        )
        post = _post(
            '10',
            text_raw='<a href=' + chr(34) + 'x' + chr(34) + '>带链接</a>',
            isLongText=True,
            pic_ids=['p1', 'p2', 'p1'],
            pic_infos={
                'p1': {
                    'bmiddle': {'url': 'https://wx1.sinaimg.cn/bmiddle/p1.jpg'},
                    'large': {'url': 'https://wx1.sinaimg.cn/large/p1.jpg'},
                }
            },
            page_info=page_info,
            retweeted_status=retweet,
            user=_author('2002', '作者B', True),
        )
        payload = {'ok': 1, 'statuses': [post], 'max_id_str': ''}
        pub, _ = _publisher(
            {'/ajax/feed/friendstimeline': _handler(payload, {})}
        )
        item = pub.list_following_posts()['items'][0]

        self.assertEqual(item['mid'], '10')
        self.assertTrue(item['is_long_text'])
        self.assertEqual(item['url'], 'https://weibo.com/2002/M10')
        self.assertEqual(
            item['author']['avatar'],
            'https://tvax3.sinaimg.cn/crop.0.0.100/avatar_2002.jpg',
        )
        self.assertTrue(item['author']['verified'])
        self.assertEqual([p['pid'] for p in item['pics']], ['p1', 'p2'])
        self.assertEqual(
            item['pics'][0]['url'], 'https://wx1.sinaimg.cn/bmiddle/p1.jpg'
        )
        self.assertEqual(
            item['pics'][0]['large_url'], 'https://wx1.sinaimg.cn/large/p1.jpg'
        )
        self.assertEqual(
            item['pics'][1]['url'], 'https://wx1.sinaimg.cn/bmiddle/p2.jpg'
        )
        self.assertEqual(
            item['video'],
            {
                'cover': 'https://wx3.sinaimg.cn/cover_big.jpg',
                'url': 'https://video.weibo.com/show?fid=1034:1',
                'duration': 12,
            },
        )
        self.assertEqual(item['retweeted']['mid'], '20')
        self.assertEqual(item['retweeted']['url'], 'https://weibo.com/3001/M20')
        self.assertEqual(item['retweeted']['author']['screen_name'], '原作者')
        self.assertEqual(
            item['retweeted']['pics'][0]['url'],
            'https://wx2.sinaimg.cn/bmiddle/r1.jpg',
        )
        self.assertIsNone(item['retweeted']['video'])
        dumped = json.dumps(item, ensure_ascii=False)
        self.assertNotIn('secret.mp4', dumped)
        self.assertNotIn('mp4_hd_url', dumped)
        self.assertNotIn('stream_url', dumped)

    def test_non_video_page_info_is_ignored(self):
        for page_info in (
            {},
            {'media_info': {'media_type': 'gif', 'h5_url': 'https://video.weibo.com/x'}},
            {'media_info': {}},
        ):
            payload = {
                'ok': 1,
                'statuses': [_post('30', page_info=page_info)],
                'max_id_str': '',
            }
            pub, _ = _publisher(
                {'/ajax/feed/friendstimeline': _handler(payload, {})}
            )
            res = pub.list_following_posts()
            self.assertIsNone(res['items'][0]['video'])

    def test_video_link_is_normalized_or_dropped(self):
        payload = {
            'ok': 1,
            'statuses': [
                _post(
                    '40',
                    page_info={
                        'media_info': {
                            'media_type': 'video',
                            'h5_url': '//video.weibo.com/show?fid=2',
                            'big_pic_info': {
                                'pic_middle': {'url': '//wx3.sinaimg.cn/mid.jpg'}
                            },
                        }
                    },
                ),
                _post(
                    '41',
                    page_info={
                        'media_info': {
                            'media_type': 'video',
                            'h5_url': 'javascript:alert(1)',
                            'big_pic_info': {
                                'pic_small': {'url': 'https://wx3.sinaimg.cn/small.jpg'}
                            },
                        }
                    },
                ),
            ],
            'max_id_str': '',
        }
        pub, _ = _publisher(
            {'/ajax/feed/friendstimeline': _handler(payload, {})}
        )
        items = pub.list_following_posts()['items']
        self.assertEqual(
            items[0]['video']['url'], 'https://video.weibo.com/show?fid=2'
        )
        self.assertEqual(items[0]['video']['cover'], 'https://wx3.sinaimg.cn/mid.jpg')
        self.assertEqual(items[1]['video']['url'], '')
        self.assertEqual(
            items[1]['video']['cover'], 'https://wx3.sinaimg.cn/small.jpg'
        )


class LongTextTest(unittest.TestCase):
    def test_prefers_raw_plain_text(self):
        captured = {}
        payload = {
            'ok': 1,
            'data': {
                'longTextContent_raw': '第一行\n第二行',
                'longTextContent': '<p>html</p>',
            },
        }
        pub, _ = _publisher(
            {'/ajax/statuses/longtext': _handler(payload, captured)}
        )
        res = pub.get_long_text('5377001')

        self.assertTrue(res['ok'])
        self.assertEqual(res['mid'], '5377001')
        self.assertEqual(res['text'], '第一行\n第二行')
        self.assertTrue(captured['url'].endswith('/ajax/statuses/longtext'))
        self.assertEqual(captured['params'], {'id': '5377001'})

    def test_falls_back_to_html_content(self):
        payload = {'ok': 1, 'data': {'longTextContent': '<p>html</p>'}}
        pub, _ = _publisher({'/ajax/statuses/longtext': _handler(payload, {})})
        res = pub.get_long_text('5377002')
        self.assertTrue(res['ok'])
        self.assertEqual(res['text'], '<p>html</p>')

    def test_rejects_invalid_mid_without_request(self):
        pub, sess = _publisher()
        for bad in ('', '12a', '１２３', '1e3', '12.0', None):
            res = pub.get_long_text(bad)
            self.assertFalse(res['ok'])
            self.assertEqual(res['msg'], '微博 mid 格式无效')
            self.assertEqual(res['text'], '')
        self.assertFalse(any('longtext' in c[1] for c in sess.calls))

    def test_upstream_failures(self):
        cases = [
            ({'ok': 0, 'msg': '权限不足'}, '权限不足'),
            ({'ok': 1, 'data': {}}, '未能获取微博全文'),
            ({'ok': 1, 'data': {'longTextContent_raw': ''}}, '未能获取微博全文'),
            ({'ok': 1}, '未能获取微博全文'),
        ]
        for payload, expected in cases:
            pub, _ = _publisher(
                {'/ajax/statuses/longtext': _handler(payload, {})}
            )
            res = pub.get_long_text('5377003')
            self.assertFalse(res['ok'])
            self.assertEqual(res['msg'], expected)
            self.assertEqual(res['text'], '')


@unittest.skipIf(service is None, 'Flask / service 不可用')
class PublishFollowingRouteTest(unittest.TestCase):
    def setUp(self):
        self.client = service.app.test_client()
        self.history = [{'mid': 'h1', 'content': 'local'}]
        history_patcher = mock.patch.object(
            service, '_load_publish_history', return_value=self.history
        )
        history_patcher.start()
        self.addCleanup(history_patcher.stop)
        self.publisher = mock.MagicMock()
        cls_patcher = mock.patch.object(
            service, 'WeiboPublisher', return_value=self.publisher
        )
        self.publisher_cls = cls_patcher.start()
        self.addCleanup(cls_patcher.stop)

    def test_following_success_returns_cursor(self):
        items = [{'mid': '1', 'text_raw': 'a'}]
        self.publisher.list_following_posts.return_value = {
            'ok': True,
            'uid': '10001',
            'screen_name': '账号',
            'items': items,
            'next_max_id': '9001',
            'has_more': True,
            'msg': 'ok',
        }
        resp = self.client.get('/api/publish/posts?source=following')
        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()['data']
        self.assertEqual(data['source'], 'following')
        self.assertEqual(data['items'], items)
        self.assertEqual(data['next_max_id'], '9001')
        self.assertTrue(data['has_more'])
        self.assertEqual(data['uid'], '10001')
        self.assertIsNone(data['remote_error'])
        self.publisher.list_following_posts.assert_called_once_with(
            max_id='', count=20
        )

    def test_following_passes_cursor(self):
        self.publisher.list_following_posts.return_value = {
            'ok': True,
            'items': [],
            'next_max_id': '',
            'has_more': False,
        }
        resp = self.client.get('/api/publish/posts?source=following&max_id=9001')
        self.assertEqual(resp.status_code, 200)
        self.publisher.list_following_posts.assert_called_once_with(
            max_id='9001', count=20
        )

    def test_following_rejects_invalid_cursor(self):
        for bad in ('abc', '12a', '１２３', '-1', '1.5'):
            resp = self.client.get(
                '/api/publish/posts?source=following&max_id=' + quote(bad)
            )
            self.assertEqual(resp.status_code, 400)
            body = resp.get_json()
            self.assertFalse(body['success'])
            self.assertEqual(body['message'], 'max_id 必须是数字游标')
            self.assertEqual(body['data']['items'], [])
        self.publisher.list_following_posts.assert_not_called()

    def test_following_failure_does_not_fall_back_to_history(self):
        self.publisher.list_following_posts.return_value = {
            'ok': False,
            'items': [],
            'next_max_id': '',
            'has_more': False,
            'msg': '加载关注微博失败: boom',
        }
        resp = self.client.get('/api/publish/posts?source=following')
        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()['data']
        self.assertEqual(data['items'], [])
        self.assertEqual(data['remote_error'], '加载关注微博失败: boom')
        self.assertFalse(data['has_more'])
        self.assertEqual(data['next_max_id'], '')
        self.assertEqual(data['history'], self.history)

    def test_local_and_remote_sources_are_unchanged(self):
        resp = self.client.get('/api/publish/posts?source=local')
        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()['data']
        self.assertEqual(data['items'], self.history)
        self.publisher_cls.assert_not_called()

        self.publisher.list_my_posts.return_value = {
            'ok': True,
            'uid': 'u',
            'screen_name': 'n',
            'items': [{'mid': '9'}],
        }
        resp = self.client.get('/api/publish/posts?source=remote&page=2')
        data = resp.get_json()['data']
        self.assertEqual(data['items'], [{'mid': '9'}])
        self.assertEqual(data['page'], 2)
        self.publisher.list_my_posts.assert_called_once_with(page=2)

        self.publisher.list_my_posts.return_value = {'ok': False, 'msg': '远端失败'}
        resp = self.client.get('/api/publish/posts?source=remote')
        data = resp.get_json()['data']
        self.assertEqual(data['items'], self.history)
        self.assertEqual(data['remote_error'], '远端失败')

    def test_longtext_success_and_errors(self):
        self.publisher.get_long_text.return_value = {
            'ok': True,
            'mid': '5377',
            'text': '全文',
            'msg': 'ok',
        }
        resp = self.client.get('/api/publish/longtext?mid=5377')
        self.assertEqual(resp.status_code, 200)
        body = resp.get_json()
        self.assertTrue(body['success'])
        self.assertEqual(body['data'], {'mid': '5377', 'text': '全文'})
        self.publisher.get_long_text.assert_called_once_with('5377')

        for bad in ('', '12a', '１２３', '1e3'):
            resp = self.client.get('/api/publish/longtext?mid=' + quote(bad))
            self.assertEqual(resp.status_code, 400)
            body = resp.get_json()
            self.assertFalse(body['success'])
            self.assertEqual(body['message'], '微博 mid 格式无效')
        self.publisher.get_long_text.assert_called_once_with('5377')

        self.publisher.get_long_text.return_value = {
            'ok': False,
            'mid': '5377',
            'text': '',
            'msg': '获取微博全文失败: boom',
        }
        resp = self.client.get('/api/publish/longtext?mid=5377')
        self.assertEqual(resp.status_code, 502)
        body = resp.get_json()
        self.assertFalse(body['success'])
        self.assertEqual(body['message'], '获取微博全文失败: boom')


class FollowingUsersTest(unittest.TestCase):
    def test_first_page_normalizes_users_and_cursor(self):
        captured = {}
        payload = {
            "ok": 1,
            "users": [
                {
                    "id": 123,
                    "idstr": "123",
                    "screen_name": "关注用户甲",
                    "profile_image_url": "//tvax3.sinaimg.cn/crop.0.0.100/avatar_123.jpg",
                    "verified": True,
                    "follow_me": True,
                },
                {"idstr": "123", "screen_name": "重复用户"},
                {"idstr": "456", "screen_name": "关注用户乙", "avatar_large": "https://tvax4.sinaimg.cn/avatar_456.jpg"},
                {"screen_name": "没有 UID"},
            ],
            "total_number": 342,
            "next_cursor": 20,
            "previous_cursor": 0,
            "has_filtered_attentions": True,
        }
        pub, sess = _publisher(
            {"/ajax/friendships/friends": _handler(payload, captured)}
        )
        res = pub.list_following_users()

        self.assertTrue(res["ok"])
        self.assertEqual([i["uid"] for i in res["items"]], ["123", "456"])
        self.assertEqual(res["items"][0]["screen_name"], "关注用户甲")
        self.assertEqual(
            res["items"][0]["avatar"],
            "https://tvax3.sinaimg.cn/crop.0.0.100/avatar_123.jpg",
        )
        self.assertEqual(res["items"][0]["url"], "https://weibo.com/u/123")
        self.assertTrue(res["items"][0]["verified"])
        self.assertTrue(res["items"][0]["follow_me"])
        self.assertEqual(res["items"][1]["avatar"], "https://tvax4.sinaimg.cn/avatar_456.jpg")
        self.assertFalse(res["items"][1]["verified"])
        self.assertFalse(res["items"][1]["follow_me"])
        self.assertEqual(res["page"], 1)
        self.assertTrue(res["has_more"])
        self.assertEqual(res["total_number"], 342)
        self.assertTrue(res["filtered"])
        self.assertEqual(captured["url"], "https://weibo.com/ajax/friendships/friends")
        self.assertEqual(captured["params"], {"uid": "10001", "page": 1})
        self.assertTrue(any("/ajax/friendships/friends" in t["path"] for t in pub.trace))
        self.assertNotIn("follow_me", res["items"][0]["screen_name"])

    def test_last_page_and_repeated_cursor_stop_paging(self):
        captured = {}
        payload = {
            "ok": 1,
            "users": [{"idstr": "999", "screen_name": "最后一位"}],
            "total_number": 342,
            "next_cursor": 0,
            "previous_cursor": 340,
            "has_filtered_attentions": True,
        }
        pub, _ = _publisher(
            {"/ajax/friendships/friends": _handler(payload, captured)}
        )
        res = pub.list_following_users(page=18)
        self.assertTrue(res["ok"])
        self.assertFalse(res["has_more"])
        self.assertEqual(res["page"], 18)
        self.assertEqual(captured["params"], {"uid": "10001", "page": 18})

        repeated = {**payload, "next_cursor": 20, "previous_cursor": 20}
        pub2, _ = _publisher(
            {"/ajax/friendships/friends": _handler(repeated, {})}
        )
        self.assertFalse(pub2.list_following_users(page=1)["has_more"])

    def test_page_number_is_coerced_and_empty_list_is_not_more(self):
        captured = {}
        payload = {"ok": 1, "users": [], "total_number": 0, "next_cursor": 0}
        pub, _ = _publisher(
            {"/ajax/friendships/friends": _handler(payload, captured)}
        )
        for raw, expected in ((0, 1), (-5, 1), ("bad", 1), ("3", 3)):
            with self.subTest(raw=raw):
                res = pub.list_following_users(page=raw)
                self.assertTrue(res["ok"])
                self.assertEqual(res["page"], expected)
                self.assertFalse(res["has_more"])
                self.assertEqual(res["items"], [])

    def test_upstream_errors_bad_json_and_login_failure(self):
        for payload, message in (
            ({"ok": 0, "msg": "登录失效"}, "登录失效"),
            ({"ok": 1, "message": "列表不可用"}, "列表不可用"),
        ):
            with self.subTest(payload=payload):
                pub, _ = _publisher(
                    {"/ajax/friendships/friends": _handler(payload, {})}
                )
                res = pub.list_following_users()
                self.assertFalse(res["ok"])
                self.assertEqual(res["items"], [])
                self.assertFalse(res["has_more"])
                self.assertIn(message, res["msg"])

        pub2, _ = _publisher(
            {"/ajax/friendships/friends": _handler(ValueError("bad json"), {})}
        )
        res2 = pub2.list_following_users()
        self.assertFalse(res2["ok"])
        self.assertIn("加载关注用户失败", res2["msg"])

        sess = _FakeSession(get_handlers=_auth_get_handlers())
        pub3 = WeiboPublisher(cookie="", session=sess, auto_refresh=False)
        res3 = pub3.list_following_users()
        self.assertFalse(res3["ok"])
        self.assertEqual(res3["items"], [])
        self.assertFalse(any("friendships/friends" in c[1] for c in sess.calls))

        pub4, sess4 = _publisher(
            {"/ajax/friendships/friends": lambda url, sess, **kw: (_ for _ in ()).throw(OSError("socket"))}
        )
        # OSError is not a RequestException; keep the response contract measurable.
        with self.assertRaises(OSError):
            pub4.list_following_users()

    def test_request_exception_is_reported(self):
        from requests.exceptions import RequestException

        def _fail(url, sess, **kwargs):
            raise RequestException("boom")

        pub, _ = _publisher({"/ajax/friendships/friends": _fail})
        res = pub.list_following_users()
        self.assertFalse(res["ok"])
        self.assertIn("加载关注用户失败", res["msg"])
        self.assertEqual(res["items"], [])


class FollowingUsersRouteTest(unittest.TestCase):
    def setUp(self):
        self.client = service.app.test_client()
        self.publisher = mock.MagicMock()
        cls_patcher = mock.patch.object(service, "WeiboPublisher", return_value=self.publisher)
        cls_patcher.start()
        self.addCleanup(cls_patcher.stop)

    def test_route_returns_users_and_paging_metadata(self):
        items = [{"uid": "123", "screen_name": "甲", "avatar": "", "verified": False, "follow_me": True, "url": ""}]
        self.publisher.list_following_users.return_value = {
            "ok": True,
            "items": items,
            "page": 1,
            "has_more": True,
            "total_number": 342,
            "filtered": True,
            "msg": "获取关注用户成功",
        }
        resp = self.client.get("/api/publish/following-users")
        self.assertEqual(resp.status_code, 200)
        body = resp.get_json()
        self.assertEqual(body["code"], 200)
        self.assertTrue(body["success"])
        self.assertEqual(body["message"], "获取关注用户成功")
        self.assertEqual(body["data"]["items"], items)
        self.assertEqual(body["data"]["page"], 1)
        self.assertTrue(body["data"]["has_more"])
        self.assertEqual(body["data"]["total_number"], 342)
        self.assertTrue(body["data"]["filtered"])
        self.publisher.list_following_users.assert_called_once_with(page=1)

        self.publisher.list_following_users.reset_mock()
        self.publisher.list_following_users.return_value = {
            "ok": True, "items": [], "page": 2, "has_more": False,
            "total_number": 342, "filtered": False, "msg": "获取关注用户成功",
        }
        resp = self.client.get("/api/publish/following-users?page=2")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.get_json()["data"]["page"], 2)
        self.publisher.list_following_users.assert_called_once_with(page=2)

    def test_route_rejects_invalid_page(self):
        for bad in ("0", "abc", "-1", "1.5", "１２３", "+1", " "):
            with self.subTest(page=bad):
                resp = self.client.get("/api/publish/following-users?page=" + quote(bad))
                self.assertEqual(resp.status_code, 400)
                body = resp.get_json()
                self.assertEqual(body["code"], 400)
                self.assertFalse(body["success"])
                self.assertEqual(body["message"], "page 必须是正整数")
                self.assertEqual(body["data"]["items"], [])
        self.publisher.list_following_users.assert_not_called()

    def test_route_returns_502_on_upstream_failure(self):
        self.publisher.list_following_users.return_value = {
            "ok": False,
            "items": [],
            "page": 3,
            "has_more": False,
            "total_number": 0,
            "filtered": False,
            "msg": "加载关注用户失败: boom",
        }
        resp = self.client.get("/api/publish/following-users?page=3")
        self.assertEqual(resp.status_code, 502)
        body = resp.get_json()
        self.assertEqual(body["code"], 502)
        self.assertFalse(body["success"])
        self.assertEqual(body["message"], "加载关注用户失败: boom")
        self.assertEqual(body["data"]["items"], [])
        self.assertFalse(body["data"]["has_more"])
        self.assertEqual(body["data"]["page"], 3)
        self.publisher.list_following_users.assert_called_once_with(page=3)


if __name__ == '__main__':
    unittest.main()
