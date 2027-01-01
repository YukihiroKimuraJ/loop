#!/bin/sh
# Save only quota numbers. With --quiet, leave the caller's display untouched.
set -eu
umask 077
dir="$HOME/Library/Application Support/Loop"
mkdir -p "$dir"
tmp=$(mktemp "$dir/.limits.XXXXXXXX")
trap 'rm -f "$tmp"' EXIT
jq -ce '
  def quota:
    select(type == "object") |
    select(.used_percentage | type == "number" and . >= 0 and . <= 100) |
    {used_percentage, resets_at: (.resets_at | if type == "number" then . else null end)};
  .rate_limits | select(type == "object") |
  {five_hour, seven_day} | with_entries(.value |= quota) |
  with_entries(select(.value != null)) | select(length > 0) | {rate_limits: .}
' >"$tmp" 2>/dev/null || exit 0
mv -f "$tmp" "$dir/claude-limits.json"
if [ "${1:-}" != "--quiet" ]; then
  jq -r '.rate_limits | [("5h", "7d") as $name |
    (if $name == "5h" then .five_hour else .seven_day end) |
    select(. != null) | "\($name) \(.used_percentage)%"] | join(" · ")' "$dir/claude-limits.json"
fi
