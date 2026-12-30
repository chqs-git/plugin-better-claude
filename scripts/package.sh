#!/bin/sh
# Packs the plugin the way `modulo plugin install` expects it, into target/package/.
set -eu
cd "$(dirname "$0")/.."
name=better-claude-helper
silicon=aarch64-apple-darwin
intel=x86_64-apple-darwin
files=target/package/files

rustup target add "$silicon" "$intel"
cargo build --release --locked --target "$silicon" --target "$intel"
rm -rf target/package
mkdir -p "$files/target/release"
lipo -create "target/$silicon/release/$name" "target/$intel/release/$name" -output "$files/target/release/$name"
cp -R plugin.json LICENSE src "$files/"

cd target/package
# Without this, the Mac's tar adds a `._` file for every file with attributes.
COPYFILE_DISABLE=1 tar -czf plugin.tar.gz -C files .
shasum -a 256 plugin.tar.gz > plugin.tar.gz.sha256
cat plugin.tar.gz.sha256
