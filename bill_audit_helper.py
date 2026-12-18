#!/usr/bin/env python3
"""Python test, build, and CLI audit helper for ADHD Bill & Autopay Audit."""

from __future__ import annotations

import argparse
import calendar
import datetime as dt
import functools
import http.server
import json
import re
import socketserver
from pathlib import Path
from typing import Any


def parse_expiry(expiry_str: str, today: dt.date | None = None) -> dict[str, Any]:
    """Evaluate MM/YY card expiry against today's date."""
    today = today or dt.date.today()
    match = re.fullmatch(r"(\d{2})/(\d{2})", (expiry_str or "").strip())
    if not match:
        return {"status": "unknown", "days_left": None}

    month = int(match.group(1))
    year = 2000 + int(match.group(2))
    if month < 1 or month > 12:
        return {"status": "unknown", "days_left": None}

    last_day = calendar.monthrange(year, month)[1]
    expiry_date = dt.date(year, month, last_day)
    days_left = (expiry_date - today).days

    if days_left < 0:
        return {"status": "expired", "days_left": days_left}
    if days_left <= 60:
        return {"status": "expiring", "days_left": days_left}
    return {"status": "ok", "days_left": days_left}


def days_until_due(due_day: int, today: dt.date | None = None) -> int:
    """Calculate days until next due date, rolling to next month if >5 days past."""
    today = today or dt.date.today()
    days_in_month = calendar.monthrange(today.year, today.month)[1]
    target = dt.date(today.year, today.month, min(max(1, due_day), days_in_month))
    diff = (target - today).days
    if diff < -5:
        next_month = today.month + 1
        next_year = today.year
        if next_month > 12:
            next_month = 1
            next_year += 1
        next_days = calendar.monthrange(next_year, next_month)[1]
        target = dt.date(next_year, next_month, min(max(1, due_day), next_days))
        diff = (target - today).days
    return diff


def audit_backup(data: dict[str, Any], today: dt.date | None = None) -> dict[str, Any]:
    """Audit a JSON backup dict and return actionable alerts."""
    if not isinstance(data, dict) or not isinstance(data.get("bills"), list) or not isinstance(data.get("cards"), list):
        raise ValueError("Backup JSON must contain 'bills' and 'cards' lists.")

    today = today or dt.date.today()
    cards_by_id = {c["id"]: c for c in data["cards"] if isinstance(c, dict) and "id" in c}

    expiring_cards = []
    for card in data["cards"]:
        exp = parse_expiry(card.get("expiry", ""), today=today)
        if exp["status"] in ("expired", "expiring"):
            expiring_cards.append({"id": card.get("id"), "name": card.get("name"), **exp})

    manual_due_soon = []
    autopay_at_risk = []

    for bill in data["bills"]:
        mode = bill.get("mode", "manual")
        due_day = int(bill.get("dueDay", 1))
        buffer_days = int(bill.get("bufferDays", 5))
        days_left = days_until_due(due_day, today=today)
        card = cards_by_id.get(bill.get("cardId", ""))
        card_exp = parse_expiry(card.get("expiry", ""), today=today) if card else None

        if mode == "manual" and not bill.get("paidThisCycle", False):
            if days_left <= buffer_days:
                manual_due_soon.append({"name": bill.get("name"), "days_left": days_left})
        elif mode == "autopay" and card_exp and card_exp["status"] in ("expired", "expiring"):
            autopay_at_risk.append({"name": bill.get("name"), "card": card.get("name"), "card_status": card_exp["status"]})

    return {
        "total_bills": len(data["bills"]),
        "total_cards": len(data["cards"]),
        "expiring_cards": expiring_cards,
        "manual_due_soon": manual_due_soon,
        "autopay_at_risk": autopay_at_risk,
    }


def serve(directory: Path, port: int) -> None:
    """Serve the static webapp locally."""
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(directory))
    with socketserver.TCPServer(("127.0.0.1", port), handler) as httpd:
        print(f"Serving {directory} at http://127.0.0.1:{port}")
        httpd.serve_forever()


def main() -> int:
    parser = argparse.ArgumentParser(description="ADHD Bill & Autopay Audit helper")
    sub = parser.add_subparsers(dest="command", required=True)

    serve_p = sub.add_parser("serve", help="Serve the static webapp locally")
    serve_p.add_argument("--port", type=int, default=8080)

    audit_p = sub.add_parser("audit", help="Audit a JSON backup file")
    audit_p.add_argument("file", type=Path)

    args = parser.parse_args()
    if args.command == "serve":
        serve(Path(__file__).resolve().parent, args.port)
        return 0
    if args.command == "audit":
        data = json.loads(args.file.read_text(encoding="utf-8"))
        report = audit_backup(data)
        print(json.dumps(report, indent=2))
        return 0
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
