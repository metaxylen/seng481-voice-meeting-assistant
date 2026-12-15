from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.rooms import RoomManager
from app.services import Services


class Recorder:
    def __init__(self, fail: bool = False) -> None:
        self.calls = 0
        self.fail = fail

    def warm_up(self) -> None:
        self.calls += 1
        if self.fail:
            raise RuntimeError("model missing")


def _app(settings: Settings, stt: Recorder, translator: Recorder):
    services = Services(
        settings=settings, rooms=RoomManager(), transcriber=stt, translator=translator
    )
    return create_app(settings, services)


def test_models_are_warmed_up_at_startup_with_real_models():
    stt, translator = Recorder(), Recorder()
    with TestClient(_app(Settings(mock_models=False), stt, translator)):
        pass
    assert (stt.calls, translator.calls) == (1, 1)


def test_no_warm_up_with_mock_models_or_when_switched_off():
    stt, translator = Recorder(), Recorder()
    with TestClient(_app(Settings(mock_models=True), stt, translator)):
        pass
    with TestClient(_app(Settings(mock_models=False, warm_up_models=False), stt, translator)):
        pass
    assert (stt.calls, translator.calls) == (0, 0)


def test_failed_warm_up_does_not_stop_the_server():
    stt, translator = Recorder(fail=True), Recorder()
    with TestClient(_app(Settings(mock_models=False), stt, translator)) as client:
        assert client.get("/health").status_code == 200
    assert translator.calls == 1  # the second model is still warmed
