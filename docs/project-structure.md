# Project Structure

Status: live
Updated: 2026-12-02

## Top Level

The [Cargo workspace](../Cargo.toml) lists the Rust app, CLI and shared crates.
For build instructions, see [Building](building.md). For decisions that span
components, start with the [architecture guide](architecture.md) and [ADRs](adr/README.md).

## Rust Backend (`src-tauri/`)

To trace a frontend call, find its registration in [lib.rs](../src-tauri/src/lib.rs),
then open its domain in the [command module list](../src-tauri/src/commands/mod.rs).
When changing a response shape, update the [Rust domain types](../src-tauri/src/domain/)
and their [TypeScript counterparts](../src/types/index.ts) together.
The [backend conventions](../src-tauri/src/AGENTS.md) cover profile lifecycle,
network configuration and bundled data.

## Vue Frontend (`src/`)

Start with the [router](../src/router/index.ts) to find the page for a URL.
Pages use [composables](../src/composables/) for shared state and call the
backend through [useLocalApi](../src/composables/useLocalApi.ts).
See the [frontend conventions](../src/AGENTS.md) for profile state, settings
and shared controls.

## Developer CLI (`cli/`)

Start with the [CLI guide](../cli/README.md) for usage. Follow a command from
[argument parsing and dispatch](../cli/src/main.rs) to its
[implementation](../cli/src/commands/).
