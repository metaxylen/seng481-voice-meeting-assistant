import os

import pytest

from app.config import Settings, get_settings


@pytest.fixture(autouse=True)
def _mock_models_and_fresh_settings(monkeypatch):
    monkeypatch.setenv("MOCK_MODELS", "1")
    # A developer's backend/.env (README: cp .env.example .env) must not change test results.
    monkeypatch.setitem(Settings.model_config, "env_file", None)
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


def pytest_collection_modifyitems(config, items):
    if os.environ.get("RUN_SLOW") == "1":
        return
    skip_slow = pytest.mark.skip(reason="slow test: set RUN_SLOW=1 to run")
    for item in items:
        if "slow" in item.keywords:
            item.add_marker(skip_slow)
