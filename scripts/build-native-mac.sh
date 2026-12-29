#!/bin/bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
src="$root/native/DesktopWatch.swift"
out="$root/native/DesktopWatch"
if ! command -v swiftc >/dev/null 2>&1; then
  echo "swiftc not found. Install Xcode Command Line Tools: xcode-select --install" >&2
  exit 1
fi
swiftc -O -framework Cocoa -o "$out" "$src"
chmod +x "$out"
echo "Built $out"
