# `typst-parser`

WebAssembly bridge between [`typst-syntax`](https://crates.io/crates/typst-syntax), Typst's official parser (Apache-2.0), and the Tessera engine.

The compiled module is committed as `src/parser/typst-parser.wasm`: Rust is only needed to modify this crate or to update Typst. After a change, from the repository root:

```sh
rustup target add wasm32-unknown-unknown
npm run build:parser
npm test
```

To support a new version of Typst, update the version pinned in `Cargo.toml`, then run `cargo update` in this folder before building.
