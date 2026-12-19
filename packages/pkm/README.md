# `pkm`

Typst package that provides the document layer of Holotyp: note declaration, anchors, links, citations and inclusions. It works without VSCode.

See the [package specification](../../internal_docs/package-specification.md) for its configuration and behavior, and the [document format specification](../../internal_docs/document-specification.md) for the syntax of notes.

## Installation

The *Holotyp: Initialize Knowledge Base* command copies the package into a knowledge base. To do it by hand, copy `lib.typ`, `typst.toml` and `src/` into `packages/pkm/`, and [`base/pkm.typ`](../../base/pkm.typ) to the root of the base.

## Tests

```sh
packages/pkm/tests/run.sh
```

The tests do not require the package to be installed. They compile the documents in `tests/base/` and the valid notes in `tests/fixtures/documents/`, and check the models in `templates/`. Tested with Typst 0.15.1.
