# `pkm` package specification

Package version: **0.1.0**. Manifest version: **1**. Status: **accepted**.

This document defines the behavior of the `pkm` Typst package and the manifest it reads. It is intended for developers of the package and of the engine that generates the manifest. The syntax of the calls is defined in the [document format specification](document-specification.md), which takes precedence.

## 1. Configuration

The package is used through `/pkm.typ`, at the root of the knowledge base:

```typst
#import "/packages/pkm/lib.typ": setup

#let (
  note, anchor, note-link, note-ref, resource-link, citation, transclude, embed, note-info,
) = setup(
  manifest: if sys.inputs.at("pkm-manifest", default: "on") != "off" { json("/.pkm/manifest.json") },
  load: path => include path,
  base-url: sys.inputs.at("pkm-base-url", default: ""),
)
```

| Argument of `setup` | Role |
|---|---|
| `manifest` | Content of the manifest, or `none` |
| `load` | Loads a file of the base. It must be written in `/pkm.typ`, so that the package also works when it is imported as `@local/pkm`, where `/` refers to the package root |
| `base-url` | Prefix added to relative destinations in external links |
| `note-header` | Function that receives a note's metadata and displays its header. Default: the title. `none` displays nothing |

**Missing manifest.** Typst cannot recover from a missing file. When the manifest has not been generated, compile with `--input pkm-manifest=off`: references and inclusions are then displayed as unresolved. A manifest of an unsupported version is treated as missing.

**Installation.** The *Tessera: Initialize Knowledge Base* command copies the package into `packages/pkm/`, along with `pkm.typ` and the templates. The base is thus self-contained: it compiles with Typst alone, on any computer, with the version of the package it was written with. Existing files are never modified, and an existing package is never completed or updated.

## 2. Manifest

The engine writes `.pkm/manifest.json`. It is derived data and can be regenerated at any time.

```json
{
  "version": 1,
  "notes": {
    "8d0f6a52-1b3c-4f7e-a2d4-6e5f4c3b2a19": {
      "path": "notes/complex-gaussian-processes.typ",
      "title": "Proper Complex Gaussian Processes",
      "type": "concept",
      "status": "stable",
      "tags": ["gaussian processes"],
      "aliases": ["PCGP"],
      "destination": "notes/complex-gaussian-processes.pdf",
      "anchors": {
        "covariance": { "kind": "section", "title": "Covariance and pseudo-covariance" },
        "main-result": { "kind": "fragment" }
      },
      "includes": []
    }
  },
  "fragments": {
    "e1a2b3c4-d5e6-4f70-8a9b-a0b1c2d3e4f5": {
      "note": "8d0f6a52-1b3c-4f7e-a2d4-6e5f4c3b2a19",
      "anchor": "main-result"
    }
  },
  "citations": ["key"]
}
```

| Field | Required | Content |
|---|---|---|
| `version` | Yes | Manifest version |
| `notes` | Yes | Notes by UUID. A duplicated identifier (PKM405) is left out |
| `notes.*.path` | Yes | Path relative to the root, without a leading `/` |
| `notes.*.title` | Yes | Title of the note |
| `notes.*.type`, `status`, `tags`, `aliases` | No | Declared metadata |
| `notes.*.destination` | No | Where the rendered note can be read: URL, or path relative to the root |
| `notes.*.anchors` | No | Sections, with their heading as plain text, and fragments |
| `notes.*.includes` | No | UUIDs of the notes that are the direct targets of `transclude` and `embed`. A fragment `uid` is replaced by its note |
| `fragments` | No | Notes and anchors of fragments that have a `uid` |
| `citations` | No | Available bibliography keys. If absent, keys are not checked |

## 3. Declarations

- `note` displays the header and records the metadata. It does not validate anything: validation belongs to the engine, so that an invalid declaration does not prevent compilation.
- `anchor` displays nothing except the content of the fragment.

Both produce labeled `metadata` elements (`<pkm-note>`, `<pkm-anchor>`), as do inclusions (`<pkm-inclusion>`). These labels are internal to the package.

## 4. Links

The destination is chosen in this order:

1. the target's location in the current document, if it is there, for instance because it has been included;
2. the `destination` in the manifest, prefixed with `base-url` if it is relative, and followed by `#anchor` where applicable;
3. none: the text is displayed without a link.

`note-ref` displays the note's title, followed by the section heading or, for a fragment, its anchor.

`resource-link` prefixes the resource path with `base-url`. `base-url` therefore designates the root of the base as seen from the compiled document: a URL, or a relative path such as `../`.

`citation` calls the native `cite`. The document must contain a `bibliography`; otherwise, the key is displayed as a marker.

## 5. Inclusions

`transclude` and `embed` load the source file, then extract the target from its top-level content.

- **Whole note**: everything except the declaration, its header and the bibliography.
- **Section**: from its heading to the next top-level heading of the same or a higher level. Headings inside fragments or inclusions do not end it.
- **Fragment**: its content.

Top-level `#set` rules and `#show` rules with a selector from the source are dropped; local styles are kept. A top-level `#show: function` rule transforms the content before it can be extracted: it cannot be removed, and may make anchors impossible to find.

`transclude` accepts `offset`, which is added to the level of included headings. `embed` displays the content in a block, without numbering its headings or adding them to the outline, and links to its source.

**Circular inclusions.** Typst aborts on a circular inclusion. The package therefore uses `includes` to refuse to load any note that belongs to a cycle, and displays a marker instead. A cycle that is not yet in the manifest still causes a Typst error.

## 6. Information about a note

`#note-info("<uuid>", fields: ("type", "status", "tags"))` displays the title and the requested manifest fields. Empty fields are omitted.

## 7. Unresolved targets

An unknown note or anchor, a circular inclusion and an unavailable citation are displayed as a red framed marker. They never abort compilation.

## 8. Templates

The repository's `templates/` folder provides two models, to be copied into the `templates/` folder of a knowledge base, where they can be freely adapted:

- `note.typ`: a note, without any presentation rule;
- `composite.typ`: a composite document, with numbering, an outline and its presentation rules.

A template is an ordinary Typst file, without any special syntax. When a note is created, the engine completes its `note(...)` declaration:

| Argument | Value written by the engine |
|---|---|
| `id` | New UUID |
| `title` | Title entered by the user |
| `created` | Current date |
| `type` | Type chosen by the user, if it differs from the template's |

An argument present in the template is replaced, and a missing one is inserted. The templates provided keep an empty `title` to show where it goes, and omit `id` and `created`. Everything else is copied unchanged.

A template can therefore be compiled and previewed as is. It is not a valid note until it has been completed, but files in `templates/` are not parsed as notes.
