import asyncio
import os
import unittest
from unittest.mock import patch
import httpx
from fastapi import HTTPException
from companion_speech import synthesize, PROFILES

class CompanionSpeechTests(unittest.TestCase):
    def test_missing_key_never_dispatches(self):
        with patch.dict(os.environ, {'OPENAI_API_KEY': ''}):
            with self.assertRaises(HTTPException) as error:
                asyncio.run(synthesize('Hello', 'atlas'))
        self.assertEqual(error.exception.status_code, 503)

    def test_original_persona_delivery_and_binary_audio(self):
        captured = []
        def handle(request):
            import json
            captured.append(json.loads(request.content))
            return httpx.Response(200, headers={'content-type': 'audio/mpeg'}, content=b'ID3test')
        factory = lambda: httpx.AsyncClient(transport=httpx.MockTransport(handle))
        with patch.dict(os.environ, {'OPENAI_API_KEY': 'test-only'}):
            for persona in ['atlas', 'kaia']:
                self.assertEqual(asyncio.run(synthesize('Hello', persona, factory)), b'ID3test')
        self.assertNotEqual(captured[0]['voice'], captured[1]['voice'])
        self.assertIn('British', captured[0]['instructions'])
        self.assertIn('warm', captured[1]['instructions'])
        self.assertTrue(all(row['response_format'] == 'mp3' for row in captured))

    def test_invalid_or_failed_audio_is_not_returned(self):
        factory = lambda: httpx.AsyncClient(transport=httpx.MockTransport(lambda request: httpx.Response(200, json={'error':'not audio'})))
        with patch.dict(os.environ, {'OPENAI_API_KEY': 'test-only'}):
            with self.assertRaises(HTTPException) as error:
                asyncio.run(synthesize('Hello', 'atlas', factory))
        self.assertEqual(error.exception.status_code, 502)

    def test_unbounded_speech_and_unknown_persona_are_rejected(self):
        with patch.dict(os.environ, {'OPENAI_API_KEY': 'test-only'}):
            for text, persona in [('x' * 2001, 'atlas'), ('hello', 'unknown'), ('  ', 'kaia')]:
                with self.assertRaises(HTTPException) as error:
                    asyncio.run(synthesize(text, persona))
                self.assertEqual(error.exception.status_code, 422)

    def test_guardian_and_atlas_share_original_british_profile(self):
        self.assertEqual(PROFILES['guardian'], PROFILES['atlas'])
        self.assertEqual(PROFILES['atlas']['voice'], 'cedar')
        self.assertIn('British English', PROFILES['atlas']['instructions'])
        self.assertIn('do not imitate', PROFILES['atlas']['instructions'])
        captured = []
        def handle(request):
            import json
            captured.append(json.loads(request.content))
            return httpx.Response(200, headers={'content-type': 'audio/mpeg'}, content=b'ID3test')
        factory = lambda: httpx.AsyncClient(transport=httpx.MockTransport(handle))
        with patch.dict(os.environ, {'OPENAI_API_KEY': 'test-only'}):
            for persona in ['atlas', 'guardian']:
                asyncio.run(synthesize('Hello', persona, factory))
        self.assertEqual(captured[0], captured[1])

    def test_authenticated_guardian_endpoints_use_atlas_cache_namespace(self):
        import ast
        from pathlib import Path
        tree = ast.parse(Path(__file__).with_name('server.py').read_text(encoding='utf-8'))
        for name in ['guardian_speak', 'guardian_speak_line']:
            fn = next(node for node in tree.body if isinstance(node, ast.AsyncFunctionDef) and node.name == name)
            calls = [node for node in ast.walk(fn) if isinstance(node, ast.Call)
                     and isinstance(node.func, ast.Name) and node.func.id == '_tts_cached_line']
            self.assertEqual(len(calls), 1)
            args = {kw.arg: kw.value for kw in calls[0].keywords}
            self.assertEqual(ast.literal_eval(args['companion']), 'atlas')
            self.assertIn('private_user_id', args)
