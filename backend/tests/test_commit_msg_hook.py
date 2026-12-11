"""Tests for .githooks/commit-msg (the commit message rule of AGENTS.md section 3)."""

import shutil
import subprocess
from pathlib import Path

import pytest

HOOK = Path(__file__).resolve().parents[2] / ".githooks" / "commit-msg"
SH = shutil.which("sh")

pytestmark = pytest.mark.skipif(SH is None, reason="sh is not on PATH")

BODY = "Explains what changed and why."


def run_hook(tmp_path, message):
    msg_file = tmp_path / "COMMIT_EDITMSG"
    msg_file.write_text(message, newline="")
    return subprocess.run(
        [SH, str(HOOK), str(msg_file)], check=False, capture_output=True, text=True
    )


def assert_accepted(tmp_path, message):
    result = run_hook(tmp_path, message)
    assert result.returncode == 0, result.stderr


def assert_rejected(tmp_path, message, reason):
    result = run_hook(tmp_path, message)
    assert result.returncode == 1
    assert reason in result.stderr
    assert "A correct message looks like this" in result.stderr


def test_hook_file_exists():
    assert HOOK.is_file()


@pytest.mark.parametrize(
    "message",
    [
        "Merge branch 'main' into task/T-07-protocol-models\n",
        'Revert "T-07: add ErrorCode enum"\n',
        "claim T-05 T-06 T-08: Alparslan\n",
        "claim T-19: Alparslan\n",
        "done T-18: Alparslan\n",
        "done T-05 T-06: Alparslan\n",
    ],
)
def test_one_line_forms_are_accepted(tmp_path, message):
    assert_accepted(tmp_path, message)


@pytest.mark.parametrize(
    "subject",
    [
        "T-07: add ErrorCode enum to the protocol models",
        "T-18: Summary backend and end_meeting handling (#8)",
        "docs: explain the commit message rule",
        "fix: stop the room from leaking sockets",
        "chore: pin ruff in requirements-dev",
        "ci: add a commit message check",
        "test: cover the empty room case",
    ],
)
def test_subject_with_body_is_accepted(tmp_path, subject):
    assert_accepted(tmp_path, f"{subject}\n\n{BODY}\n")


def test_multi_line_body_and_trailer_are_accepted(tmp_path):
    message = f"T-07: add ErrorCode enum\n\n{BODY}\nSecond line.\n\nCo-Authored-By: X <x@y.z>\n"
    assert_accepted(tmp_path, message)


def test_windows_line_endings_are_accepted(tmp_path):
    assert_accepted(tmp_path, f"T-07: add ErrorCode enum\r\n\r\n{BODY}\r\n")


def test_subject_of_exactly_72_chars_is_accepted(tmp_path):
    subject = "T-07: " + "a" * 66
    assert len(subject) == 72
    assert_accepted(tmp_path, f"{subject}\n\n{BODY}\n")


def test_pr_suffix_does_not_count_towards_the_limit(tmp_path):
    subject = "T-07: " + "a" * 66 + " (#123)"
    assert_accepted(tmp_path, f"{subject}\n\n{BODY}\n")


def test_missing_body_is_rejected(tmp_path):
    assert_rejected(tmp_path, "T-07: add ErrorCode enum\n", "no body")


def test_blank_line_only_after_subject_is_rejected_as_no_body(tmp_path):
    assert_rejected(tmp_path, "T-07: add ErrorCode enum\n\n\n   \n", "no body")


@pytest.mark.parametrize(
    "summary",
    ["wip", "update", "updates", "fix", "fixes", "changes", "change", "final", "stuff", "misc", "test", "WIP", "Update.", "stuff!!"],
)
def test_empty_word_summary_is_rejected(tmp_path, summary):
    assert_rejected(tmp_path, f"T-07: {summary}\n\n{BODY}\n", "says nothing")


def test_empty_word_summary_with_type_prefix_is_rejected(tmp_path):
    assert_rejected(tmp_path, f"docs: update\n\n{BODY}\n", "says nothing")


@pytest.mark.parametrize(
    "subject",
    ["add ErrorCode enum", "update", "T07: add ErrorCode enum", "T-07 add ErrorCode enum", "feat: add enum"],
)
def test_missing_task_id_is_rejected(tmp_path, subject):
    assert_rejected(tmp_path, f"{subject}\n\n{BODY}\n", "task ID")


def test_subject_of_73_chars_is_rejected(tmp_path):
    subject = "T-07: " + "a" * 67
    assert len(subject) == 73
    assert_rejected(tmp_path, f"{subject}\n\n{BODY}\n", "73 characters")


def test_missing_blank_line_two_is_rejected(tmp_path):
    assert_rejected(tmp_path, f"T-07: add ErrorCode enum\n{BODY}\n", "line 2 must be blank")


def test_comment_lines_are_ignored(tmp_path):
    message = (
        "# Please enter the commit message\n"
        f"T-07: add ErrorCode enum\n\n{BODY}\n"
        "# Changes to be committed:\n#\tnew file: x\n"
    )
    assert_accepted(tmp_path, message)


def test_comment_lines_do_not_count_as_body(tmp_path):
    message = "T-07: add ErrorCode enum\n\n# only a comment\n"
    assert_rejected(tmp_path, message, "no body")


def test_empty_message_is_rejected(tmp_path):
    assert_rejected(tmp_path, "# nothing but comments\n\n", "empty")
