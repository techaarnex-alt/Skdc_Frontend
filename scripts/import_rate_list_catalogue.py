"""Import the generated catalogue to the authenticated local API.

Dry-run is the default. Use --apply only after a pathologist has approved the
review-gated reference intervals in output/rate-list-catalogue.json.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen


DEFAULT_INPUT = Path("output/rate-list-catalogue.json")
DEFAULT_BASE_URL = "http://localhost:5000/api/v1"


def request(url, token, method="GET", body=None):
    headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
    data = json.dumps(body).encode("utf-8") if body is not None else None
    with urlopen(Request(url, data=data, headers=headers, method=method), timeout=30) as response:
        return json.loads(response.read().decode("utf-8"))


def payload(record):
    parameters = [
        {
            **item,
            "order": index,
            "rate": 0,
            "optional": False,
            "defaultResult": "",
        }
        for index, item in enumerate(record["parameters"], start=1)
    ]
    return {
        "name": record["name"],
        "shortName": record["name"][:40],
        "code": record["code"],
        "category": record["category"],
        "testType": record["testType"],
        "unit": record["unit"],
        "inputType": record["inputType"],
        "defaultResult": "",
        "referenceRange": record["referenceRange"],
        "rate": record["rate"],
        "optional": False,
        "alertable": record["alertable"],
        "orderable": record["orderable"],
        "status": record["status"],
        "order": record["sourceSerial"],
        "note": "Imported from RATE LIST.pdf. Clinical reference interval requires local verification before activation.",
        "parameters": parameters,
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", type=Path, default=DEFAULT_INPUT)
    parser.add_argument("--base-url", default=DEFAULT_BASE_URL)
    parser.add_argument("--token", help="Authorized bearer token. Required with --apply.")
    parser.add_argument("--apply", action="store_true", help="Create records; otherwise print a dry-run summary.")
    parser.add_argument("--include-administrative", action="store_true")
    args = parser.parse_args()

    document = json.loads(args.input.read_text(encoding="utf-8"))
    records = document["catalogue"]
    if not args.include_administrative:
        records = [item for item in records if item["orderable"]]
    print(f"Prepared {len(records)} records ({sum(len(x['parameters']) for x in records)} parameters).")
    print("Every record remains in needs_review status; do not activate until locally validated.")
    if not args.apply:
        print("Dry run only. Re-run with --apply and an authorized --token after clinical approval.")
        return
    if not args.token:
        parser.error("--token is required with --apply")

    base = args.base_url.rstrip("/")
    try:
        existing_response = request(f"{base}/test-catalogue/categories/All/tests?limit=1500", args.token)
    except HTTPError as error:
        if error.code == 401:
            raise SystemExit("Authentication failed: provide an authorized bearer token.") from error
        raise
    existing = existing_response.get("data", existing_response)
    existing_names = {str(item.get("name", "")).strip().casefold() for item in existing if isinstance(item, dict)}

    created = skipped = 0
    for record in records:
        if record["name"].casefold() in existing_names:
            skipped += 1
            continue
        category = record["category"]
        endpoint = f"{base}/test-catalogue/categories/{category.replace(' ', '%20')}/tests"
        request(endpoint, args.token, method="POST", body=payload(record))
        created += 1
        existing_names.add(record["name"].casefold())
        print(f"Created {created}/{len(records)}: {record['name']}")
    print(f"Completed: {created} created, {skipped} already existed.")


if __name__ == "__main__":
    try:
        main()
    except HTTPError as error:
        detail = error.read().decode("utf-8", errors="replace")
        print(f"API error {error.code}: {detail}", file=sys.stderr)
        raise SystemExit(1)
