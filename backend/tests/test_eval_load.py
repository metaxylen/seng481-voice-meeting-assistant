from eval.run_load import language_plan, verdict


def good_result() -> dict:
    return {
        "captions": {
            "missing": 0,
            "duplicates": 0,
            "wrong_language": 0,
            "spread_ms_max": 12.0,
            "stage_got_all": True,
        },
        "audience": {"final_total": 80, "min_gap_ms": 500.0},
        "reactions": {"sent": 100, "received_by_stage": 100, "noisy_phone_40_taps_accepted": 5},
        "errors": [],
    }


def test_language_plan_matches_the_stage_counter_example():
    plan = language_plan(80)
    assert [plan.count(c) for c in ("tr", "en", "de")] == [52, 23, 5]
    assert len(language_plan(7)) == 7


def test_verdict_passes_a_clean_run():
    assert verdict(good_result(), 80) == []


def test_verdict_names_each_failure():
    bad = good_result()
    bad["captions"]["missing"] = 1
    bad["captions"]["spread_ms_max"] = 1500.0
    bad["audience"]["final_total"] = 79
    bad["audience"]["min_gap_ms"] = 100.0
    bad["reactions"]["received_by_stage"] = 90
    bad["reactions"]["noisy_phone_40_taps_accepted"] = 40
    bad["errors"] = ["connection: boom"]
    failed = verdict(bad, 80)
    assert len(failed) == 7
    assert any(f.startswith("errors: 1") for f in failed)
