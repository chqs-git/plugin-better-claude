#!/bin/sh
# Builds the helper and makes modulo use this folder as its better-claude plugin.
set -eu
cd "$(dirname "$0")/.."
plugin="$HOME/.modulo/plugins/better-claude"

if [ -e "$plugin" ] && [ ! -L "$plugin" ]; then
    echo "$plugin is a real folder, not a link. Move it away first." >&2
    exit 1
fi
cargo build --release --locked
mkdir -p "$(dirname "$plugin")"
ln -sfn "$PWD" "$plugin"
echo "$plugin -> $PWD"
echo "New chats use this build. Chats already running keep their old helper."
