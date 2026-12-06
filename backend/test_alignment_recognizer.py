"""B255: the runtime mouth aligner defaults to Rhubarb's fast 'phonetic' recognizer and refuses unknown ones."""
import asyncio

import pytest
from fastapi import HTTPException

import guardian_alignment_routes as routes


def test_runtime_recognizer_defaults_to_phonetic(monkeypatch):
    seen = []

    async def fake_exec(*args, **kwargs):
        seen.append(args)
        class Proc:
            returncode = 0
            async def communicate(self):
                return (b'{"metadata":{"duration":1.0},"mouthCues":[]}' if 'rhubarb' in args[0] else b''), b''
            def kill(self): pass
            async def wait(self): return 0
        return Proc()

    monkeypatch.setenv('GUARDIAN_RHUBARB_BINARY', '/bin/true')
    monkeypatch.setenv('GUARDIAN_FFMPEG_BINARY', '/bin/true')
    monkeypatch.delenv('GUARDIAN_RHUBARB_RECOGNIZER', raising=False)
    monkeypatch.setattr(routes.asyncio, 'create_subprocess_exec', fake_exec)
    # /bin/true stands in for both binaries; mark the second call as Rhubarb's
    original = fake_exec
    async def tagged(*args, **kwargs):
        if '--recognizer' in args:
            args = ('rhubarb',) + args[1:]
        return await original(*args, **kwargs)
    monkeypatch.setattr(routes.asyncio, 'create_subprocess_exec', tagged)
    result = asyncio.run(routes.local_alignment(b'ID3 test audio'))
    rhubarb_call = next(a for a in seen if '--recognizer' in a)
    assert rhubarb_call[rhubarb_call.index('--recognizer') + 1] == 'phonetic'
    assert result['schema'] == 'staar-guardian-alignment-v1' and result['identityApproved'] is False


def test_unknown_recognizer_is_refused(monkeypatch):
    monkeypatch.setenv('GUARDIAN_RHUBARB_BINARY', '/bin/true')
    monkeypatch.setenv('GUARDIAN_FFMPEG_BINARY', '/bin/true')
    monkeypatch.setenv('GUARDIAN_RHUBARB_RECOGNIZER', 'cloud-service')
    with pytest.raises(HTTPException) as e:
        asyncio.run(routes.local_alignment(b'ID3 test audio'))
    assert e.value.status_code == 503
