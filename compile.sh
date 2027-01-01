#!/bin/zsh
set -eu
cd "${0:A:h}"
mkdir -p .build
args=()
headers="$(xcode-select -p)/usr/include/swift"
if [[ -f "$headers/module.modulemap" && -f "$headers/bridging.modulemap" ]]; then
  touch .build/empty
  echo "{\"version\":0,\"roots\":[{\"type\":\"file\",\"name\":\"$headers/module.modulemap\",\"external-contents\":\"$PWD/.build/empty\"}]}" > .build/overlay.json
  args+=(-vfsoverlay "$PWD/.build/overlay.json" -Xcc -ivfsoverlay -Xcc "$PWD/.build/overlay.json")
fi
sources=(native/*.swift -o .build/Piano)
if [[ "${1:-}" == "--latency" ]]; then
  sources=(-parse-as-library -O native/LivePiano.swift test/latency.swift -o .build/latency)
fi
swiftc -module-cache-path .build/Modules "${args[@]}" -target arm64-apple-macosx14.0 -swift-version 5 "${sources[@]}"
