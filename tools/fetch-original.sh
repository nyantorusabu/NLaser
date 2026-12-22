#!/bin/sh
set -eu
script="$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)"
exec node "$script/fetch-original-pinned.mjs" "${1:?Fresh destination required}"
