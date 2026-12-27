#!/usr/bin/env python3
"""Safe release promotion / canary / yank helper for updates/<model>.json manifests."""
import argparse
import glob
import json
import os
import re
import sys

SHA256_RE = re.compile(r"^[0-9a-f]{64}$")
SIG_URL_RE = re.compile(r"^https://(github\.com|objects\.githubusercontent\.com|raw\.githubusercontent\.com|release-assets\.githubusercontent\.com)/[^\s]+\.sig$")


def main():
    p = argparse.ArgumentParser(description="Promote, stage rollout %, or yank a MAXNET build per router model.")
    p.add_argument("--build", type=int, required=True, help="Numeric build number (e.g. 70)")
    p.add_argument("--models", default="all", help="Comma-separated models (e.g. jidu6911,jidu6801) or 'all'")
    p.add_argument("--updates-dir", default="updates", help="Directory containing model JSON manifests")
    p.add_argument("--rollout", type=int, default=100, help="Staged rollout percentage (1..100)")
    p.add_argument("--yank", action="store_true", help="Immediately block/yank this build from all routers")
    args = p.parse_args()

    files = sorted(glob.glob(os.path.join(args.updates_dir, "jidu*.json")))
    targets = None if args.models.strip().lower() == "all" else {m.strip().lower() for m in args.models.split(",") if m.strip()}

    for path in files:
        model = os.path.splitext(os.path.basename(path))[0].lower()
        if targets is not None and model not in targets:
            continue
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
        changed = False
        for item in data.get("versions", []):
            if int(item.get("build", 0)) == args.build:
                if args.yank:
                    item["yanked"] = True
                    item["push_update"] = False
                    item["tested"] = False
                else:
                    sha = str(item.get("sha256", "")).strip().lower()
                    if not SHA256_RE.match(sha):
                        print(f"[!] Refusing to promote {model}.json build {args.build}: invalid or missing SHA-256", file=sys.stderr)
                        sys.exit(1)
                    sig_url = str(item.get("sig_url", "")).strip()
                    if not SIG_URL_RE.match(sig_url):
                        print(f"[!] Refusing to promote {model}.json build {args.build}: missing or invalid HTTPS .sig URL (sig_url)", file=sys.stderr)
                        sys.exit(1)
                    item["yanked"] = False
                    item["push_update"] = True
                    item["tested"] = True
                    item["beta"] = False
                    item["channel"] = "stable"
                    item["rollout_pct"] = max(1, min(100, args.rollout))
                changed = True
                break
        if changed:
            tmp_path = f"{path}.tmp.{os.getpid()}"
            try:
                with open(tmp_path, "w", encoding="utf-8") as f:
                    json.dump(data, f, indent=2)
                    f.flush()
                    os.fsync(f.fileno())
                os.replace(tmp_path, path)
            except Exception:
                try:
                    if os.path.exists(tmp_path):
                        os.unlink(tmp_path)
                except OSError:
                    pass
                raise
            state = "YANKED" if args.yank else f"PUSHED (rollout={args.rollout}%)"
            print(f"[+] {model}.json build {args.build} -> {state}")
        else:
            print(f"[-] {model}.json build {args.build} not found")


if __name__ == "__main__":
    main()
