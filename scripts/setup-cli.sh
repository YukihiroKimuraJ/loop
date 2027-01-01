#!/bin/bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
if [[ "$(uname -sm)" != "Darwin arm64" ]]; then
  echo "このセットアップは Apple Silicon Mac 用です。" >&2
  exit 1
fi
mkdir -p .local/bin
temp="$(mktemp -d "$PWD/.local/setup.XXXXXXXX")"
trap 'rm -rf "$temp"' EXIT
download(){
  curl --proto '=https' --proto-redir '=https' --max-time 180 -fsSL "$1" -o "$temp/$2"
  (cd "$temp" && echo "$3  $2" | shasum -a 256 -c - && tar -xzf "$2")
}
download 'https://storage.googleapis.com/antigravity-public/antigravity-cli/1.6.6-5246849309868032/darwin-arm/cli_mac_arm64.tar.gz' agy.tar.gz 1fd3af21a26eea3b43843e65047cc7be3d8fe6b4abb937ee561184bcb1745c8a
codesign --verify --strict "$temp/antigravity"
mv -f "$temp/antigravity" .local/bin/agy
echo "Antigravity CLI を .local/bin に配置しました。"
