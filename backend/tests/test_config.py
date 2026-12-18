import os
import pathlib
import shutil
import subprocess
import sys
import textwrap

from app.config import Settings, get_settings

ENV_NAMES = [
    "BACKEND_HOST", "BACKEND_PORT", "ALLOWED_ORIGINS", "SUPPORTED_LANGUAGES", "MAX_PARTICIPANTS",
    "MAX_AUDIO_BYTES", "MAX_UTTERANCE_SECONDS", "ROOM_TTL_MINUTES", "MODEL_CONCURRENCY",
    "MOCK_MODELS", "WHISPER_BACKEND", "WHISPER_MODEL", "WHISPER_DEVICE", "WHISPER_COMPUTE_TYPE",
    "TRANSLATOR_BACKEND", "NLLB_MODEL", "NLLB_DEVICE", "SUMMARY_BACKEND", "GEMINI_API_KEY",
    "GEMINI_MODEL", "TTS_BACKEND", "ELEVENLABS_API_KEY", "ELEVENLABS_VOICE_ID",
    "ELEVENLABS_MODEL_ID",
]


def clean_settings(monkeypatch) -> Settings:
    for name in ENV_NAMES:
        monkeypatch.delenv(name, raising=False)
    return Settings(_env_file=None)


def test_defaults_match_design(monkeypatch):
    s = clean_settings(monkeypatch)
    assert s.max_participants == 6
    assert s.whisper_model == "small"
    assert s.nllb_model == "facebook/nllb-200-distilled-600M"
    assert s.supported_language_codes == ["tr", "en", "de", "es", "fr"]
    assert s.tts_backend == "off"


def test_env_override(monkeypatch):
    monkeypatch.setenv("MAX_PARTICIPANTS", "3")
    assert Settings(_env_file=None).max_participants == 3


def test_allowed_origins_list_splits_commas(monkeypatch):
    monkeypatch.setenv("ALLOWED_ORIGINS", "http://a,http://b")
    assert Settings(_env_file=None).allowed_origins_list == ["http://a", "http://b"]


def test_slow_tests_are_skipped_without_flag(tmp_path):
    backend = pathlib.Path(__file__).resolve().parent.parent
    shutil.copy(backend / "tests" / "conftest.py", tmp_path / "conftest.py")
    (tmp_path / "test_slow_sample.py").write_text(
        textwrap.dedent(
            """
            import pytest

            @pytest.mark.slow
            def test_needs_models():
                raise AssertionError("must be skipped")
            """
        )
    )
    env = {k: v for k, v in os.environ.items() if k != "RUN_SLOW"}
    env["PYTHONPATH"] = str(backend)
    result = subprocess.run(
        [sys.executable, "-m", "pytest", "-q", "-rs", "-p", "no:cacheprovider"],
        check=False,
        cwd=tmp_path,
        env=env,
        capture_output=True,
        text=True,
    )
    assert "1 skipped" in result.stdout, result.stdout + result.stderr


def test_tests_ignore_the_local_env_file(tmp_path, monkeypatch):
    # backend/.env is what the README tells everyone to create; it must not change test results.
    (tmp_path / ".env").write_text("ALLOWED_ORIGINS=http://from-dotenv.test\n")
    monkeypatch.chdir(tmp_path)
    monkeypatch.delenv("ALLOWED_ORIGINS", raising=False)
    assert get_settings().allowed_origins == "http://localhost:3000"
