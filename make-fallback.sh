#!/usr/bin/env bash
# Regenerates the fallback screenshots (fallback/<lang>/NN-<page>.png): the overview and every
# scene, default controls, already played. Uses headless Chrome, Chromium or Edge.
# Works on Linux, macOS and Git Bash on Windows.
#   ./make-fallback.sh
#   ./make-fallback.sh --theme dark --width 1920
#   ./make-fallback.sh --only gsi,streams
#   BROWSER=/path/to/chrome ./make-fallback.sh

set -euo pipefail

theme=light
width=1366
height=1500
only=""

usage() { sed -n '2,8p' "$0" | sed 's/^# \{0,1\}//'; exit "${1:-0}"; }

while [ $# -gt 0 ]; do
  case "$1" in
    --theme) theme="$2"; shift 2 ;;
    --width) width="$2"; shift 2 ;;
    --height) height="$2"; shift 2 ;;
    --only) only="$2"; shift 2 ;;
    -h|--help) usage 0 ;;
    *) echo "Unknown option: $1" >&2; usage 1 ;;
  esac
done
case "$theme" in light|dark) ;; *) echo "--theme must be light or dark" >&2; exit 1 ;; esac

here="$(cd "$(dirname "$0")" && pwd)"

find_browser() {
  if [ -n "${BROWSER:-}" ]; then echo "$BROWSER"; return; fi
  local c
  for c in google-chrome google-chrome-stable chromium chromium-browser microsoft-edge microsoft-edge-stable msedge; do
    if command -v "$c" >/dev/null 2>&1; then command -v "$c"; return; fi
  done
  for c in \
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" \
    "/Applications/Chromium.app/Contents/MacOS/Chromium" \
    "/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" \
    "/c/Program Files/Microsoft/Edge/Application/msedge.exe" \
    "/c/Program Files/Google/Chrome/Application/chrome.exe"; do
    if [ -x "$c" ]; then echo "$c"; return; fi
  done
  return 1
}
browser="$(find_browser)" || { echo "No Chrome, Chromium or Edge found (set BROWSER=...)." >&2; exit 1; }

# A Windows browser needs Windows paths; elsewhere, paths are used as they are.
if command -v cygpath >/dev/null 2>&1; then
  native() { cygpath -w "$1"; }
  page="file:///$(cygpath -m "$here/index.html")"
  tmp="$(cygpath -u "${TEMP:-/tmp}")"
else
  native() { printf '%s' "$1"; }
  page="file://$here/index.html"
  tmp="${TMPDIR:-/tmp}"
fi
profiles="$tmp/ddb-visually-headless"
# Browsers may still be closing their profiles when the loop ends: retry, then give up quietly.
cleanup() {
  local n
  for n in 1 2 3 4 5; do
    rm -rf "$profiles" 2>/dev/null && return 0
    sleep 1
  done
  return 0
}
trap cleanup EXIT

# On Windows, msedge.exe/chrome.exe return at once and write the screenshot a few seconds later:
# wait until the file exists and its size has stopped changing.
wait_for() {
  local f="$1" last=-1 size tries=0
  while [ "$tries" -lt 150 ]; do
    if [ -s "$f" ]; then
      size="$(wc -c <"$f")"
      [ "$size" = "$last" ] && return 0
      last="$size"
    fi
    sleep 0.2
    tries=$((tries + 1))
  done
  return 1
}

pages=(overview keys design consistency units modes burst lsi gsi scan parallel dax streams)
failed=0

for lang in en fr; do
  out="$here/fallback/$lang"
  mkdir -p "$out"
  for i in "${!pages[@]}"; do
    p="${pages[$i]}"
    if [ -n "$only" ] && [[ ",$only," != *",$p,"* ]]; then continue; fi
    name="$(printf '%02d-%s.png' "$i" "$p")"
    rm -f "$out/$name"
    # One profile per shot, so a browser still closing never swallows the next command line.
    # The browser logs harmless errors to stderr; they are discarded.
    "$browser" --headless=new --disable-gpu --hide-scrollbars \
      "--user-data-dir=$(native "$profiles/$lang-$p")" \
      "--window-size=$width,$height" --virtual-time-budget=3000 \
      "--screenshot=$(native "$out/$name")" \
      "$page?run=1&theme=$theme&lang=$lang#$p" >/dev/null 2>&1 || true
    if wait_for "$out/$name"; then
      echo "fallback/$lang/$name"
    else
      echo "fallback/$lang/$name — FAILED (no screenshot after 30 s)" >&2
      failed=$((failed + 1))
    fi
  done
done

[ "$failed" -eq 0 ] || { echo "$failed screenshot(s) failed." >&2; exit 1; }
