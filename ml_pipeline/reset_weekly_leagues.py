#!/usr/bin/env python3
"""
KAIZEN v4.0 Weekly League Reset Automation
Promotes top 30% in each league tier, demotes bottom 20% (or 0 XP users above Bronze),
and resets weekly_xp = 0 across public.profiles.
"""

from __future__ import annotations

import argparse
import json
import math
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
ENV_LOCAL_PATH = ROOT / ".env.local"

TIERS = ["Bronze", "Silver", "Gold", "Platinum", "Diamond"]
TIER_INDEX = {t.lower(): i for i, t in enumerate(TIERS)}


def load_env_local() -> dict[str, str]:
    env: dict[str, str] = {}
    if not ENV_LOCAL_PATH.exists():
        return env
    for line in ENV_LOCAL_PATH.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        env[k.strip()] = v.strip().strip('"').strip("'")
    return env


def compute_league_transitions(
    profiles: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    by_tier: dict[str, list[dict[str, Any]]] = {t: [] for t in TIERS}
    for row in profiles:
        raw_tier = str(row.get("league") or "Bronze").strip().lower()
        tier_name = TIERS[TIER_INDEX.get(raw_tier, 0)]
        by_tier[tier_name].append(row)

    updates: list[dict[str, Any]] = []
    for tier_idx, tier_name in enumerate(TIERS):
        members = sorted(
            by_tier[tier_name],
            key=lambda r: (int(r.get("weekly_xp") or 0), int(r.get("streak") or 0)),
            reverse=True,
        )
        n = len(members)
        if n == 0:
            continue

        promo_count = max(1, math.ceil(n * 0.30)) if n >= 2 else 1
        demo_count = max(1, math.floor(n * 0.20)) if n >= 5 else 0

        for idx, member in enumerate(members):
            xp = int(member.get("weekly_xp") or 0)
            next_tier_idx = tier_idx

            if idx < promo_count and xp > 0 and tier_idx < len(TIERS) - 1:
                next_tier_idx = tier_idx + 1
            elif tier_idx > 0 and (
                xp == 0 or (demo_count > 0 and idx >= n - demo_count)
            ):
                next_tier_idx = tier_idx - 1

            updates.append(
                {
                    "user_id": member["user_id"],
                    "prev_league": tier_name,
                    "next_league": TIERS[next_tier_idx],
                    "prev_xp": xp,
                    "next_xp": 0,
                    "action": (
                        "promoted"
                        if next_tier_idx > tier_idx
                        else "demoted"
                        if next_tier_idx < tier_idx
                        else "stayed"
                    ),
                }
            )
    return updates


def run_reset(apply_changes: bool) -> dict[str, Any]:
    env = load_env_local()
    sb_url = os.environ.get("NEXT_PUBLIC_SUPABASE_URL") or env.get("NEXT_PUBLIC_SUPABASE_URL")
    service_key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or env.get("SUPABASE_SERVICE_ROLE_KEY")

    if not sb_url or not service_key:
        return {
            "mode": "apply" if apply_changes else "dry-run",
            "connected": False,
            "reason": "SUPABASE_SERVICE_ROLE_KEY not configured; skipping remote reset.",
        }

    headers = {
        "apikey": service_key,
        "Authorization": f"Bearer {service_key}",
        "Accept": "application/json",
    }
    fetch_url = f"{sb_url.rstrip('/')}/rest/v1/profiles?select=user_id,league,weekly_xp,streak&limit=5000"
    req = urllib.request.Request(fetch_url, headers=headers, method="GET")
    with urllib.request.urlopen(req, timeout=20) as resp:
        profiles = json.loads(resp.read().decode("utf-8"))

    transitions = compute_league_transitions(profiles if isinstance(profiles, list) else [])

    patched = 0
    errors = 0
    if apply_changes:
        patch_headers = {
            **headers,
            "Content-Type": "application/json",
            "Prefer": "return=minimal",
        }
        for u in transitions:
            endpoint = f"{sb_url.rstrip('/')}/rest/v1/profiles?user_id=eq.{u['user_id']}"
            payload = json.dumps(
                {"league": u["next_league"], "weekly_xp": 0}
            ).encode("utf-8")
            p_req = urllib.request.Request(
                endpoint, data=payload, headers=patch_headers, method="PATCH"
            )
            try:
                with urllib.request.urlopen(p_req, timeout=10):
                    patched += 1
            except urllib.error.URLError:
                errors += 1

    summary = {
        "mode": "apply" if apply_changes else "dry-run",
        "connected": True,
        "total_profiles": len(transitions),
        "promoted": sum(1 for t in transitions if t["action"] == "promoted"),
        "demoted": sum(1 for t in transitions if t["action"] == "demoted"),
        "stayed": sum(1 for t in transitions if t["action"] == "stayed"),
        "patched": patched,
        "errors": errors,
    }
    if errors > 0:
        raise RuntimeError(f"Failed updating {errors} profile rows during weekly league reset")
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description="KAIZEN Weekly League Reset")
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--dry-run", action="store_true")
    group.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    result = run_reset(apply_changes=bool(args.apply))
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        sys.exit(1)
