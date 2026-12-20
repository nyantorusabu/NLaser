#!/bin/sh
set -eu
umask 077
target="${1:?Path for project.json is required}"
tmp=$(mktemp "$target.XXXXXX")
trap 'rm -f "$tmp"' EXIT
token=$(curl -fsS --retry 2 --max-time 20 https://trampoline.turbowarp.org/api/projects/388537072 | jq -er '.project_token | select(type=="string" and length>0)')
# Pass the short-lived public project token via stdin, not process arguments.
printf '%s' "$token" |
  curl -fsS --retry 2 --max-time 45 --get --data-urlencode 'token@-' 'https://projects.scratch.mit.edu/388537072' -o "$tmp"
unset token
mv "$tmp" "$target"
