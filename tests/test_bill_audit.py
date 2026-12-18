import datetime as dt
import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from bill_audit_helper import audit_backup, days_until_due, parse_expiry


def test_static_files_present_and_linked():
    index_html = (ROOT / "index.html").read_text(encoding="utf-8")
    assert 'href="styles.css"' in index_html
    assert 'src="app.js"' in index_html
    assert (ROOT / "styles.css").exists()
    assert (ROOT / "app.js").exists()
    assert (ROOT / "LICENSE").exists()
    assert (ROOT / "README.md").exists()


def test_license_copyright():
    license_text = (ROOT / "LICENSE").read_text(encoding="utf-8")
    assert "Copyright (c) 2026 Asdale Dynamics, LLC" in license_text


def test_parse_expiry_states():
    today = dt.date(2026, 12, 18)
    assert parse_expiry("11/26", today=today)["status"] == "expired"
    assert parse_expiry("01/27", today=today)["status"] == "expiring"
    assert parse_expiry("11/28", today=today)["status"] == "ok"
    assert parse_expiry("bad", today=today)["status"] == "unknown"


def test_days_until_due_buffer():
    today = dt.date(2026, 12, 18)
    assert days_until_due(20, today=today) == 2
    assert days_until_due(18, today=today) == 0
    assert days_until_due(15, today=today) == -3


def test_audit_backup_flags_manual_and_autopay_risk():
    today = dt.date(2026, 12, 18)
    data = json.loads((ROOT / "sample-backup.json").read_text(encoding="utf-8"))
    report = audit_backup(data, today=today)

    assert report["total_bills"] == 2
    assert report["total_cards"] == 2
    assert len(report["expiring_cards"]) == 1
    assert report["expiring_cards"][0]["name"] == "Main Checking Debit"
    assert len(report["manual_due_soon"]) == 1
    assert report["manual_due_soon"][0]["name"] == "Water & Sewer"
    assert len(report["autopay_at_risk"]) == 1
    assert report["autopay_at_risk"][0]["name"] == "Electric Utility"


def test_audit_backup_rejects_invalid_schema():
    with pytest.raises(ValueError):
        audit_backup({"bills": []})
