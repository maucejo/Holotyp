#!/usr/bin/env bash
# Rebuilds src/parser/typst-parser.wasm. Requires Rust and its WebAssembly target:
#   rustup target add wasm32-unknown-unknown
set -euo pipefail
cd "$(dirname "$0")"
cargo build --release --locked --target wasm32-unknown-unknown
cp "${CARGO_TARGET_DIR:-target}/wasm32-unknown-unknown/release/typst_parser.wasm" ../../src/parser/typst-parser.wasm
