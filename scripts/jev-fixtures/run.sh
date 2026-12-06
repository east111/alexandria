#!/usr/bin/env bash
# Exercise each exact model pin in a disposable copy of the two decision crates.
set -euo pipefail
umask 077
if [[ $# -lt 2 ]]; then
  echo 'usage: run.sh MODEL test | MODEL preview | MODEL {record-approved-synthetic|replay} FIXTURE' >&2
  exit 2
fi
model=$1
action=$2
shift 2
case "$model" in jev-1.13.0|jev-1.14.0) ;; *) exit 2 ;; esac
dir=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$dir/../.." && pwd)
corpus="$dir/english-jd-smoke"
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
cp -R "$repo/crates/alexandria-decisions" "$repo/crates/alexandria-learning-contracts" "$stage/"
cp "$repo/Cargo.lock" "$stage/"
cat > "$stage/Cargo.toml" <<'TOML'
[workspace]
resolver = "2"
members = ["alexandria-decisions", "alexandria-learning-contracts"]
TOML
lib="$stage/alexandria-decisions/src/lib.rs"
pin='pub const MODEL: &str = "jev-1.13.0";'
grep -Fxq "$pin" "$lib"
sed "/^pub const MODEL:/s/jev-1[.]13[.]0/$model/" "$lib" > "$lib.tmp"
mv "$lib.tmp" "$lib"
cp "$dir/fixtures.rs" "$stage/alexandria-decisions/examples/fixtures.rs"
args=(--manifest-path "$stage/Cargo.toml" -p alexandria-decisions)
if [[ $action == test && $# == 0 ]]; then
  cargo test "${args[@]}" --all-targets
  cargo clippy "${args[@]}" --all-targets -- -D warnings
  exit
fi
status=0
cargo run --quiet "${args[@]}" --example fixtures -- "$stage" "$action" "$corpus" "$@" || status=$?
if [[ $action == replay && -f "$stage/examples.jsonl" ]]; then
  cargo run --quiet "${args[@]}" --example evaluate -- \
    "$stage/manifest.json" "$corpus/taxonomy.json" "$stage/examples.jsonl"
fi
exit "$status"
