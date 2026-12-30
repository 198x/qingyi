#!/bin/bash
set -euo pipefail
umask 077
if [[ "$(uname -s)" != Darwin ]]; then
  echo '仅支持 macOS 26 及以上系统。' >&2
  exit 1
fi
os="$(sw_vers -productVersion)"
if (( ${os%%.*} < 26 )); then
  echo '需要 macOS 26 或更新版本。' >&2
  exit 1
fi
if [[ ! "${1:-}" =~ ^[a-p]{32}$ ]]; then
  echo '请将轻译 Apple 面板显示的 32 位扩展 ID 作为参数。' >&2
  exit 1
fi
src="$(cd "$(dirname "$0")" && pwd)/TranslateHost.swift"
app="$HOME/Library/Application Support/Qingyi"
registry="$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts"
binary="$app/TranslateHost"
manifest="$registry/org.qingyi.translate.json"
mkdir -p "$app" "$registry"
xcrun --sdk macosx swiftc -parse-as-library -O -target "$(uname -m)-apple-macosx26.0" \
  -framework Translation "$src" -o "$binary"
"$binary" --manifest "$binary" "$1" > "$manifest.tmp"
plutil -lint "$manifest.tmp" >/dev/null
mv -f "$manifest.tmp" "$manifest"
echo '已注册当前用户的 Chrome 翻译组件。正在本机测试…'
"$binary" --test
