#!/usr/bin/env python3
"""Create or update the Cloud Monitoring traffic alerts for Firebase Hosting.

Idempotent: reuses the email notification channel and updates existing policies (matched by displayName).
Uses the Monitoring REST API with the gcloud login token, so no gcloud alpha/beta components are needed.

Usage:  npm run alerts:setup               (emails the account you're logged into gcloud with)
        ALERT_EMAIL=me@example.com npm run alerts:setup
        python3 scripts/setup-alerts.py --delete <policy display name>   (remove one policy)
"""
from __future__ import annotations

import glob
import json
import os
import subprocess
import sys
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PROJECT = json.load(open(os.path.join(ROOT, ".firebaserc")))["projects"]["default"]
API = f"https://monitoring.googleapis.com/v3/projects/{PROJECT}"
CHANNEL_NAME = "Strength 5x5 owner (email)"


def gcloud(*args: str) -> str:
    return subprocess.run(["gcloud", *args], check=True, capture_output=True, text=True).stdout.strip()


TOKEN = gcloud("auth", "print-access-token")


def call(method: str, url: str, body: dict | None = None) -> dict:
    req = urllib.request.Request(url, method=method, data=json.dumps(body).encode() if body is not None else None)
    req.add_header("Authorization", f"Bearer {TOKEN}")
    req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req) as r:
            return json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        sys.exit(f"{method} {url} failed: {e.code} {e.read().decode()}")


def list_all(url: str, key: str) -> list[dict]:
    items, token = [], ""
    while True:
        d = call("GET", f"{url}?pageSize=100" + (f"&pageToken={token}" if token else ""))
        items += d.get(key, [])
        token = d.get("nextPageToken", "")
        if not token:
            return items


def ensure_channel(email: str) -> str:
    for ch in list_all(f"{API}/notificationChannels", "notificationChannels"):
        if ch.get("type") == "email" and ch.get("labels", {}).get("email_address") == email:
            print(f"✓ email channel exists: {email}")
            return ch["name"]
    ch = call("POST", f"{API}/notificationChannels", {"type": "email", "displayName": CHANNEL_NAME, "labels": {"email_address": email}})
    print(f"+ created email channel: {email}")
    return ch["name"]


def main() -> None:
    existing = {p["displayName"]: p for p in list_all(f"{API}/alertPolicies", "alertPolicies")}

    if len(sys.argv) == 3 and sys.argv[1] == "--delete":
        p = existing.get(sys.argv[2])
        if not p:
            sys.exit(f"no policy named {sys.argv[2]!r}")
        call("DELETE", f"https://monitoring.googleapis.com/v3/{p['name']}")
        print(f"- deleted policy: {sys.argv[2]}")
        return

    files = sys.argv[1:] or sorted(glob.glob(os.path.join(ROOT, "monitoring", "*.json")))
    email = os.environ.get("ALERT_EMAIL") or gcloud("config", "get-value", "account")
    channel = ensure_channel(email)
    for path in files:
        policy = json.load(open(path))
        policy["notificationChannels"] = [channel]
        name = policy["displayName"]
        if name in existing:
            call("PATCH", f"https://monitoring.googleapis.com/v3/{existing[name]['name']}", policy)
            print(f"✓ updated policy: {name}")
        else:
            call("POST", f"{API}/alertPolicies", policy)
            print(f"+ created policy: {name}")


if __name__ == "__main__":
    main()
