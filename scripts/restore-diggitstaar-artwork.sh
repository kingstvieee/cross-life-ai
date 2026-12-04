#!/usr/bin/env bash
set -euo pipefail
umask 077
: "${STAAR_DIGGITSTAAR_ARTWORK_KEY:?Protected artwork credential not configured}"
: "${HOME:?}"
target="$HOME/.staar-internal-handoff/studio.jpeg"
mkdir -p "$(dirname "$target")"
tmp=$(mktemp "$(dirname "$target")/.studio.XXXXXX")
trap 'rm -f "$tmp"' EXIT
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -in "$1" -out "$tmp" -pass env:STAAR_DIGGITSTAAR_ARTWORK_KEY
test "$(wc -c < "$tmp" | tr -d ' ')" = 800886
printf '%s  %s\n' d40d9bf127137782cede02b4b2ce1d97d84653bec0519bf0e0b03828fb1aa503 "$tmp" | shasum -a 256 -c -
mv "$tmp" "$target"
