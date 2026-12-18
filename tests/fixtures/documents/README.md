# Document format fixtures

Examples accompanying the [specification](../../../docs/document-specification.md).

- `valid/` is a complete knowledge base: no diagnostics are expected. Its `pkm.typ` is a **temporary stub** of the package, which displays markers without resolving references. It will be replaced in step 2.
- `invalid/` contains one error per case. The first line gives the expected code: `// expect: PKM104`. In a subfolder, the files together form a base and each carries the diagnostic. Apart from these subfolders, each file is parsed on its own. Not all of these files can be compiled.

To check that the valid notes compile, from the repository root:

```sh
for f in tests/fixtures/documents/valid/*/*.typ; do
  typst compile --root tests/fixtures/documents/valid "$f" /dev/null --format pdf || echo "FAILED: $f"
done
```
