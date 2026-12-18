# ADHD Bill & Autopay Audit

A calm, local-first web app for tracking **autopay vs. manual bills**, **due-date buffer days**, and **card-expiry alerts**—without spreadsheet overwhelm.

Built by **Asdale Dynamics, LLC**.

## Why This Exists

People with ADHD (and anyone with low-energy life-admin days) rarely miss bills because they don't care. They miss them because:
- It's hard to remember which bills are on **autopay** and which are **manual**.
- Calendar reminders don't give you **buffer days** before a manual due date.
- When a debit or credit card expires, **autopay silently fails**—often leading to late fees.

This tool keeps everything on one high-contrast, low-clutter screen. No accounts, no bank logins, no subscriptions. Your data stays in your browser (`localStorage`) with one-click JSON export and import.

## Features

- **At-a-Glance Action Bar**: Instantly see how many bills need action right now, how many cards are expiring soon, and how many bills are safely on autopay.
- **Autopay vs. Manual Badges**: Clear visual distinction so you never wonder "did I need to pay that?"
- **Due-Date Buffer Days**: Set a custom buffer (default: 5 days) on manual bills to get an early "Pay Soon" nudge before the due date.
- **Card-Expiry Cross-Referencing**: Add your payment cards (nickname, last 4 digits, expiration `MM/YY`). Any autopay bill linked to an expired or soon-to-expire card is automatically flagged.
- **One-Tap "Mark Paid" & Cycle Reset**: Satisfying one-click check-off for manual bills, plus a quick "New Month / Reset Paid" button.
- **100% Local-First**: Stored in `localStorage` with JSON export/import and a Python CLI helper for offline backups.

## Usage

### Option 1: Open directly in your browser
```bash
# Simply open index.html in any modern browser, or serve it locally:
python3 bill_audit_helper.py serve --port 8080
```
Then visit `http://localhost:8080`.

### Option 2: Audit a JSON backup from the command line
```bash
python3 bill_audit_helper.py audit sample-backup.json
```

### Run the automated tests
```bash
pytest
```

## License

MIT License — Copyright (c) 2026 Asdale Dynamics, LLC. See [LICENSE](LICENSE).
