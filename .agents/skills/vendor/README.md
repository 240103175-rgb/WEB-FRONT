# Vendored open-source skills

Markdown only (`SKILL.md` + its `sections/`, `references/`), copied verbatim at a pinned commit.
No binaries or scripts were vendored. Where a gstack skill calls `~/.claude/skills/gstack/bin/*`,
it runs in the **degraded mode** that the skill itself documents (safe defaults, no telemetry).
Full install for the deterministic auditors: `git clone https://github.com/garrytan/gstack ~/.claude/skills/gstack && cd ~/.claude/skills/gstack && ./setup`.

| Folder | Source | Commit | License |
| --- | --- | --- | --- |
| `gstack-*` (10) | https://github.com/garrytan/gstack | `05aef1c7c07b400caf02f6774b9a7d10e7fd8ba3` | MIT ([LICENSE.gstack](LICENSE.gstack)) |
| `anthropic-*` (3) | https://github.com/anthropics/skills | `c82f95bc9d46711013adb11f692bcd915f559ce0` | Apache-2.0 (`LICENSE.txt` in each folder) |

Not vendored (license): `grafana/xk6-subcommand-agent` is AGPL-3.0. It is installed as a k6 extension
on the load-generator machine instead (see `load-testing/README.md`).

To load them in Claude Code: copy or symlink a folder into `.claude/skills/`.
To refresh: re-run the fetch with a new commit SHA and update this table.
