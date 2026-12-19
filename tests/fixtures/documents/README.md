# Document format fixtures

Examples accompanying the [specification](../../../internal_docs/document-specification.md).

- `valid/` is a complete knowledge base: no diagnostics are expected. The package and `pkm.typ` are added by the tests that compile it. Its `.pkm/manifest.json` is written by hand and shows what the engine should generate.
- `invalid/` contains one error per case. The first line gives the expected code: `// expect: PKM104`. In a subfolder, the files together form a base and each carries the diagnostic. Apart from these subfolders, each file is parsed on its own. Not all of these files can be compiled.

To check that the valid notes compile and that their references are resolved, from the repository root:

```sh
packages/pkm/tests/run.sh
```
