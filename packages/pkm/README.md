# `pkm`

Typst package that provides the document layer of Tessera: note declaration, anchors, links, citations and inclusions. It works without VSCode.

See the [package specification](../../docs/package-specification.md) for its configuration and behavior, and the [document format specification](../../docs/document-specification.md) for the syntax of notes.

## Local installation

Link this folder into Typst's local package directory. On macOS, from the repository root:

```sh
mkdir -p ~/Library/Application\ Support/typst/packages/local/pkm
ln -s "$PWD/packages/pkm" ~/Library/Application\ Support/typst/packages/local/pkm/0.1.0
```

On Linux, the directory is `~/.local/share/typst/packages`. `typst compile --package-path <directory>` selects another one.

## Tests

```sh
packages/pkm/tests/run.sh
```

The tests do not require the package to be installed. They compile the documents in `tests/base/` and the valid notes in `tests/fixtures/documents/`, and check the models in `templates/`. Tested with Typst 0.15.1.
