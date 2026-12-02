#!/usr/bin/env bash
# Build the browser verifier (crates/alexandria-verify-wasm) and pack the
# archive attached to app releases:
#
#   target/verify-wasm/alexandria-verify-wasm-<version>.tar.gz
#   target/verify-wasm/alexandria-verify-wasm-<version>.tar.gz.sha256
#
#   scripts/build-verify-wasm.sh [version]
#   scripts/build-verify-wasm.sh --wasm-bindgen-version
#
# The second form prints the wasm-bindgen version Cargo.lock pins, which the
# CLI must match, and builds nothing; the release job installs that version.
#
# <version> defaults to src-tauri/tauri.conf.json's; a release passes its tag
# without the leading v. The archive holds one directory,
# alexandria-verify-wasm-<version>/, with the module
# (alexandria_verify_wasm_bg.wasm), its JavaScript glue and typings
# (alexandria_verify_wasm.js, .d.ts), trust.json (the attestation trust
# inputs, generated from the network profile) and the licence files.
#
# Needs: the wasm32-unknown-unknown Rust target; a clang with the wasm32
# backend (ring's C code); llvm-ar, found as $LLVM_AR, llvm-ar on PATH, the
# newest llvm-ar-<n> on PATH, or Homebrew's llvm; the wasm-bindgen CLI at the
# version Cargo.lock pins.
#
# The packing is deterministic: entries sorted, mtime fixed at
# $SOURCE_DATE_EPOCH (default: HEAD's commit time), owner and group 0, gzip
# without a name or time. The same toolchain on the same commit gives the
# same archive.
set -euo pipefail

cd "$(dirname "$0")/.."
root=$PWD

die() {
  echo "build-verify-wasm: $*" >&2
  exit 1
}

locked_bindgen=$(awk '$0 == "name = \"wasm-bindgen\"" { getline; gsub(/version = |"/, ""); print; exit }' Cargo.lock)
[ -n "$locked_bindgen" ] || die "Cargo.lock pins no wasm-bindgen"
if [ "${1:-}" = --wasm-bindgen-version ]; then
  echo "$locked_bindgen"
  exit 0
fi

version=${1:-$(sed -n 's/^  "version": "\(.*\)",$/\1/p' src-tauri/tauri.conf.json | head -n 1)}
[[ "$version" =~ ^[0-9A-Za-z][0-9A-Za-z.+-]*$ ]] || die "not a version: '$version'"
name="alexandria-verify-wasm-$version"

# ── Toolchain ────────────────────────────────────────────────────────────
# A wasm object archive needs a symbol index only llvm-ar writes. With the
# system ar the build succeeds but ring's C functions stay imports from
# `env` and the module will not load.
llvm_ar=${LLVM_AR:-}
if [ -z "$llvm_ar" ]; then
  llvm_ar=$(command -v llvm-ar || true)
fi
if [ -z "$llvm_ar" ]; then
  newest=$(compgen -c llvm-ar- | grep -E '^llvm-ar-[0-9]+$' | sort -t- -k3 -n | tail -n 1 || true)
  [ -n "$newest" ] && llvm_ar=$(command -v "$newest")
fi
if [ -z "$llvm_ar" ] && command -v brew >/dev/null; then
  for formula in llvm $(brew list --formula 2>/dev/null | grep -E '^llvm@[0-9]+$' | sort -t@ -k2 -rn); do
    candidate="$(brew --prefix "$formula" 2>/dev/null)/bin/llvm-ar"
    if [ -x "$candidate" ]; then
      llvm_ar=$candidate
      break
    fi
  done
fi
[ -n "$llvm_ar" ] && [ -x "$llvm_ar" ] || die "llvm-ar not found; set LLVM_AR"

command -v wasm-bindgen >/dev/null ||
  die "wasm-bindgen CLI not found; cargo install wasm-bindgen-cli --version $locked_bindgen --locked"
cli_bindgen=$(wasm-bindgen --version | awk '{ print $2 }')
[ "$cli_bindgen" = "$locked_bindgen" ] ||
  die "wasm-bindgen CLI is $cli_bindgen, Cargo.lock pins $locked_bindgen; cargo install wasm-bindgen-cli --version $locked_bindgen --locked"

epoch=${SOURCE_DATE_EPOCH:-$(git log -1 --format=%ct)}
[[ "$epoch" =~ ^[0-9]+$ ]] || die "not a Unix time: '$epoch'"

# ── Build ────────────────────────────────────────────────────────────────
export AR_wasm32_unknown_unknown=$llvm_ar
# Keep build-machine paths out of the module's panic locations.
export CARGO_TARGET_WASM32_UNKNOWN_UNKNOWN_RUSTFLAGS="--remap-path-prefix=$root=/alexandria --remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=/cargo"
cargo build --locked -p alexandria-verify-wasm --lib \
  --target wasm32-unknown-unknown --profile wasm-release --features attestation

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
stage="$work/$name"
mkdir "$stage"

target_dir=${CARGO_TARGET_DIR:-$root/target}
wasm-bindgen --target web --out-dir "$stage" \
  "$target_dir/wasm32-unknown-unknown/wasm-release/alexandria_verify_wasm.wasm"
# Only a bundler reads the module's own typings.
rm -f "$stage/alexandria_verify_wasm_bg.wasm.d.ts"
if grep -Eq "from [\"']env[\"']" "$stage/alexandria_verify_wasm.js"; then
  die "the module imports from env: ring's C code was not linked (llvm-ar: $llvm_ar). A ring built with another archiver is not rebuilt when it changes: cargo clean -p ring --target wasm32-unknown-unknown --profile wasm-release"
fi

cargo run --locked -q -p alexandria-verify-wasm --bin trust-json >"$stage/trust.json"
cp crates/alexandria-verify-wasm/LICENSE-MIT crates/alexandria-verify-wasm/LICENSE-APACHE "$stage/"

# ── Pack ─────────────────────────────────────────────────────────────────
if stamp=$(date -u -d "@$epoch" +%Y%m%d%H%M.%S 2>/dev/null); then :; else
  stamp=$(date -u -r "$epoch" +%Y%m%d%H%M.%S)
fi
chmod 0755 "$stage"
chmod 0644 "$stage"/*
TZ=UTC touch -t "$stamp" "$stage" "$stage"/*

entries=$(cd "$work" && { echo "$name"; find "$name" -type f; } | LC_ALL=C sort)
mkdir -p target/verify-wasm
archive="target/verify-wasm/$name.tar.gz"
if tar --version 2>/dev/null | grep -q 'GNU tar'; then
  pack=(tar --format=ustar --no-recursion --owner=0 --group=0 --numeric-owner -cf - -C "$work" -T -)
else
  pack=(tar --format ustar -n --uid 0 --gid 0 --uname '' --gname '' -cf - -C "$work" -T -)
fi
echo "$entries" | COPYFILE_DISABLE=1 "${pack[@]}" | gzip -n -9 >"$archive"

if command -v sha256sum >/dev/null; then
  (cd target/verify-wasm && sha256sum "$name.tar.gz" >"$name.tar.gz.sha256")
else
  (cd target/verify-wasm && shasum -a 256 "$name.tar.gz" >"$name.tar.gz.sha256")
fi

echo "$archive ($(wc -c <"$archive" | tr -d ' ') bytes)"
while IFS= read -r entry; do echo "  $entry"; done <<<"$entries"
cat "target/verify-wasm/$name.tar.gz.sha256"
