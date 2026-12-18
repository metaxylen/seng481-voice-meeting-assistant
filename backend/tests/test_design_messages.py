"""docs/DESIGN.md must describe what the code sends and accepts (T-51)."""

import re
from pathlib import Path

from app import protocol
from app.protocol import ErrorCode

ROOT = Path(__file__).resolve().parents[2]
DESIGN = (ROOT / "docs" / "DESIGN.md").read_text(encoding="utf-8")


def _section(start: str, end: str) -> str:
    """The text of DESIGN.md from the heading `start` up to the heading `end`."""
    first = DESIGN.index(start)
    return DESIGN[first : DESIGN.index(end, first)]


SECTION_6 = _section("## 6. WebSocket message protocol", "## 7. HTTP endpoints")
SECTION_10 = _section("## 10. Configuration", "## 11. Errors the user sees")


def _message_types(source: str) -> set[str]:
    return set(re.findall(r'type: Literal\["([a-z_]+)"\]', source))


def _table_cells(text: str) -> str:
    """Only the backticked words in table rows (lines starting with `|`)."""
    return "\n".join(line for line in text.splitlines() if line.startswith("|"))


def test_every_message_type_is_documented() -> None:
    source = Path(protocol.__file__).read_text(encoding="utf-8")
    types = _message_types(source)
    assert {"join", "camera", "rtc_offer", "translation", "error"} <= types
    cells = _table_cells(SECTION_6)
    missing = sorted(t for t in types if f"`{t}`" not in cells)
    assert missing == [], f"message types missing from a DESIGN.md section 6 table: {missing}"


def test_every_error_code_is_documented() -> None:
    cells = _table_cells(SECTION_6)
    missing = sorted(c.value for c in ErrorCode if f"`{c.value}`" not in cells)
    assert missing == [], f"error codes missing from the DESIGN.md error table: {missing}"


def test_every_setting_in_the_env_example_is_documented() -> None:
    text = (ROOT / ".env.example").read_text(encoding="utf-8")
    names = set(re.findall(r"^#?\s*([A-Z][A-Z0-9_]+)=", text, flags=re.MULTILINE))
    assert "MOCK_MODELS" in names
    missing = sorted(n for n in names if f"`{n}`" not in SECTION_10)
    assert missing == [], f"names in .env.example missing from DESIGN.md section 10: {missing}"
