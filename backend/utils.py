"""Shared date, HTML sanitization, JSON serialization, and API guard utilities."""

from __future__ import annotations

import html as html_lib
import json
import re
from datetime import datetime, timedelta, timezone
from typing import Any, Callable, Dict, List, Optional, TypeVar
from zoneinfo import ZoneInfo

from bs4 import BeautifulSoup
from fastapi import HTTPException

try:
    WIB_TZ = ZoneInfo("Asia/Jakarta")
except Exception:
    WIB_TZ = timezone(timedelta(hours=7))

STRICT_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}\Z")
SAFE_URL_RE = re.compile(r"^(?:/media/|https?://)", re.IGNORECASE)
_SAFE_HTML_TAGS = {
    "p", "br", "b", "strong", "i", "em", "u", "s", "strike", "del",
    "h1", "h2", "h3", "h4", "ul", "ol", "li", "blockquote", "pre", "code",
    "figure", "figcaption", "img", "div", "span", "a", "hr",
}

T = TypeVar("T")


def wib_now() -> datetime:
    """Return timezone-aware current datetime in Asia/Jakarta (+07:00)."""
    return datetime.now(WIB_TZ)


def wib_today_str() -> str:
    """Return current YYYY-MM-DD date string in Asia/Jakarta."""
    return wib_now().strftime("%Y-%m-%d")


def wib_iso_week_str(dt: Optional[datetime] = None) -> str:
    """Return ISO week key 'YYYY-Www' in Asia/Jakarta (Monday-to-Sunday)."""
    ref = dt or wib_now()
    iso_year, iso_week, _ = ref.date().isocalendar()
    return f"{iso_year}-W{iso_week:02d}"


def validate_yyyy_mm_dd(date_str: Any, label: str = "Format tanggal") -> str:
    """Validate strict zero-padded YYYY-MM-DD calendar date."""
    s = str(date_str or "")
    if not STRICT_DATE_RE.match(s):
        raise ValueError(f"{label} harus berformat YYYY-MM-DD")
    try:
        datetime.strptime(s, "%Y-%m-%d")
    except ValueError as exc:
        raise ValueError(f"{label} tidak valid secara kalender") from exc
    return s


def validate_date(date: str) -> None:
    """Validate date query/path parameter or raise HTTP 400."""
    try:
        validate_yyyy_mm_dd(date, "Format tanggal")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


def parse_optional_bool(raw: Any) -> Optional[bool]:
    """Parse optional boolean field cleanly without bool('false') -> True pitfall."""
    if raw is None:
        return None
    if isinstance(raw, bool):
        return raw
    if isinstance(raw, (int, float)):
        return bool(raw)
    if isinstance(raw, str):
        low = raw.strip().lower()
        if low in ("true", "1", "yes"):
            return True
        if low in ("false", "0", "no"):
            return False
    raise HTTPException(status_code=400, detail="Nilai completed harus boolean (true/false)")


def _escape_like(value: str) -> str:
    """Escape SQLite LIKE wildcard characters using backslash escape."""
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def sanitize_journal_html(raw_html: str) -> str:
    """Remove executable tags, event handlers, and unsafe URLs from journal HTML."""
    if not raw_html:
        return ""
    soup = BeautifulSoup(raw_html, "html.parser")
    for bad in soup.find_all([
        "script", "style", "iframe", "object", "embed", "svg", "math",
        "form", "input", "button", "textarea", "select", "meta", "link", "base",
    ]):
        bad.decompose()

    for tag in list(soup.find_all(True)):
        if tag.name not in _SAFE_HTML_TAGS:
            tag.unwrap()
            continue
        cleaned_attrs: Dict[str, Any] = {}
        for attr, val in list(tag.attrs.items()):
            attr_low = attr.lower()
            if attr_low.startswith("on") or attr_low in ("srcdoc", "formaction"):
                continue
            if attr_low in ("href", "src"):
                sval = str(val or "").strip()
                if not SAFE_URL_RE.match(sval):
                    continue
                cleaned_attrs[attr_low] = sval
            elif attr_low in ("class", "alt", "title", "target", "rel", "contenteditable"):
                cleaned_attrs[attr_low] = val
        if tag.name == "a":
            cleaned_attrs["rel"] = "noopener noreferrer"
            cleaned_attrs["target"] = "_blank"
        tag.attrs = cleaned_attrs

    return str(soup)


def strip_html(html_str: str) -> str:
    """Strip HTML tags (including script/style) and decode entities into clean plain text."""
    if not html_str:
        return ""
    clean = re.sub(r"<(script|style)\b[^>]*>.*?</\1>", " ", html_str, flags=re.IGNORECASE | re.DOTALL)
    clean = re.sub(r"<[^>]+>", " ", clean)
    clean = html_lib.unescape(clean)
    clean = clean.replace("\xa0", " ")
    clean = re.sub(r"\s+", " ", clean).strip()
    return clean


def safe_json_list(raw: Any) -> List[Any]:
    """Decode JSON array safely, always returning a list."""
    if isinstance(raw, list):
        return raw
    try:
        parsed = json.loads(raw or "[]")
        return parsed if isinstance(parsed, list) else []
    except Exception:
        return []


def dump_val(val: Any) -> str:
    """Serialize dict or list to JSON string, or return string."""
    if val is None:
        return ""
    if isinstance(val, (dict, list)):
        return json.dumps(val, ensure_ascii=False)
    return str(val)


def load_val(val: Any) -> Any:
    """Deserialize JSON string if applicable, or return string."""
    if not val:
        return ""
    if isinstance(val, (dict, list)):
        return val
    s = str(val).strip()
    if (s.startswith("{") and s.endswith("}")) or (s.startswith("[") and s.endswith("]")):
        try:
            return json.loads(s)
        except Exception:
            return s
    return s


def apply_daily_id_state(day_done: List[str], item_id: str, completed: Optional[bool] = None) -> List[str]:
    """Add, remove, or toggle item_id inside a per-date list of completed IDs."""
    items = [str(x) for x in day_done]
    exists = item_id in items
    should_complete = (not exists) if completed is None else bool(completed)
    if should_complete and not exists:
        items.append(item_id)
    elif not should_complete and exists:
        items = [x for x in items if x != item_id]
    return items


def run_db_action(fn: Callable[..., T], *args: Any, **kwargs: Any) -> T:
    """Execute repository call, mapping ValueError to HTTP 400 and unexpected errors to 500."""
    try:
        return fn(*args, **kwargs)
    except HTTPException:
        raise
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve)) from ve
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
