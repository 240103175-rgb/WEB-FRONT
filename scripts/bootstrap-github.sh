#!/usr/bin/env bash
# Creates labels and initial issues in a GitHub repo. Needs: gh (authenticated), python3.
# Usage: scripts/bootstrap-github.sh owner/repo
set -euo pipefail
REPO="${1:?usage: $0 owner/repo}"
cd "$(dirname "$0")/.."

python3 - "$REPO" <<'PY'
import json, re, subprocess, sys
repo = sys.argv[1]
def gh(*args, data=None):
    return subprocess.run(["gh", "api", *args], input=data, text=True, capture_output=True)

# labels
for line in open(".github/labels.yml"):
    m = re.search(r'name:\s*([\w-]+),\s*color:\s*"(\w+)",\s*description:\s*"([^"]*)"', line)
    if not m: continue
    name, color, desc = m.groups()
    r = gh(f"repos/{repo}/labels", "-f", f"name={name}", "-f", f"color={color}", "-f", f"description={desc}")
    if r.returncode != 0:
        gh("-X", "PATCH", f"repos/{repo}/labels/{name}", "-f", f"color={color}", "-f", f"description={desc}")
    print("label", name)

# issues (skip if a same-titled issue exists)
existing = json.loads(gh(f"repos/{repo}/issues?state=all&per_page=100").stdout or "[]")
titles = {i["title"] for i in existing}
for it in json.load(open(".github/initial-issues.json")):
    if it["title"] in titles: print("skip", it["title"]); continue
    payload = json.dumps({"title": it["title"], "body": it["body"], "labels": it["labels"]})
    r = gh(f"repos/{repo}/issues", "--input", "-", data=payload)
    print("issue", json.loads(r.stdout).get("number") if r.returncode == 0 else r.stderr.strip(), it["title"])
PY
