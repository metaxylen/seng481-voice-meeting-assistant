"""T-49: the per-connection rate limit for rtc_* messages."""

from app.camera import RTC_PER_SECOND, RtcLimiter


class FakeClock:
    def __init__(self) -> None:
        self.now = 100.0

    def __call__(self) -> float:
        return self.now


def test_allows_up_to_the_limit_in_one_second():
    clock = FakeClock()
    limiter = RtcLimiter(limit=RTC_PER_SECOND, clock=clock)
    assert all(limiter.allow() for _ in range(RTC_PER_SECOND))


def test_refuses_the_next_one():
    clock = FakeClock()
    limiter = RtcLimiter(limit=3, clock=clock)
    assert [limiter.allow() for _ in range(5)] == [True, True, True, False, False]


def test_window_slides_after_a_second():
    clock = FakeClock()
    limiter = RtcLimiter(limit=2, clock=clock)
    assert limiter.allow() and limiter.allow()
    clock.now += 0.5
    assert not limiter.allow()
    clock.now += 0.5  # the first two are now one second old
    assert limiter.allow()
    assert limiter.allow()
    assert not limiter.allow()


def test_limit_is_per_limiter_not_global():
    clock = FakeClock()
    first = RtcLimiter(limit=1, clock=clock)
    second = RtcLimiter(limit=1, clock=clock)
    assert first.allow() and not first.allow()
    assert second.allow()


def test_default_limit_is_60_a_second():
    assert RTC_PER_SECOND == 60
