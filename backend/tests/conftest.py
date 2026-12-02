import os
from urllib.parse import urlsplit

import pytest


NETWORK_SMOKE_TESTS = {
    'test_greeting_tts.py',
    'test_iteration2_new.py',
    'test_iteration3_smoke.py',
    'test_iteration4_smoke.py',
    'test_iteration12_security.py',
    'test_iteration13_regression.py',
    'test_iteration14_judge_demo.py',
    'test_iteration17_regression.py',
    'test_staar_hub.py',
}


class DisabledNetworkSmokeModule(pytest.Module):
    def collect(self):
        pytest.skip('Historical HTTP smoke tests require STAAR_RUN_NETWORK_SMOKE_TESTS=1 and an isolated backend.', allow_module_level=True)


def pytest_pycollect_makemodule(module_path, parent):
    if module_path.name not in NETWORK_SMOKE_TESTS:
        return None
    if os.environ.get('STAAR_RUN_NETWORK_SMOKE_TESTS') != '1':
        return DisabledNetworkSmokeModule.from_parent(parent, path=module_path)

    target = os.environ.get('EXPO_PUBLIC_BACKEND_URL', '').rstrip('/')
    parsed = urlsplit(target)
    override = os.environ.get('EXPO_BACKEND_URL', target).rstrip('/')
    if not parsed.hostname or parsed.scheme not in {'http', 'https'} or override != target:
        raise pytest.UsageError('Set EXPO_PUBLIC_BACKEND_URL to an isolated smoke-test backend and clear any conflicting EXPO_BACKEND_URL.')
    return None
