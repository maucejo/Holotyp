# `pkm` package specification

Package version: **0.1.2**. Manifest version: **1**. Status: **accepted**.

This document defines the behavior of the `pkm` Typst package and the manifest it reads. It is intended for developers of the package and of the engine that generates the manifest. The syntax of the calls is defined in the [document format specification](document-specification.md), which takes precedence.

## 1. Configuration

The package is used through `/pkm.typ`, at the root of the knowledge base:

```typst
#import "/packages/pkm/lib.typ": setup

#let (
  note, anchor, note-link, note-ref, resource-link, citation, transclude, embed, note-info,
  note-list,
  theme, appendix,
  due, priority, done,
  info-box, tip-box, warning-box, important-box, proof-box, question-box,
) = setup(
  manifest: if sys.inputs.at("pkm-manifest", default: "on") != "off" { json("/.pkm/manifest.json") },
  load: path => include path,
  base-url: sys.inputs.at("pkm-base-url", default: ""),
  note-url: sys.inputs.at("pkm-note-url", default: "vscode://aucejom.holotyp/note/"),
)
```

| Argument of `setup` | Role |
|---|---|
| `manifest` | Content of the manifest, or `none` |
| `load` | Loads a file of the base. It must be written in `/pkm.typ`, so that the package also works when it is imported as `@local/pkm`, where `/` refers to the package root |
| `base-url` | Prefix added to relative destinations in external links |
| `note-url` | Prefix of the links to notes without a `destination`, followed by the note's identifier. Default: `none`, no link |
| `link-color` | Color of links. Default: blue. `none` keeps that of the text |
| `fonts` | Fonts of the base, see [§ 9](#9-presentation). Default: those of Typst |
| `lang` | Language of the documents that use `theme`. Default: `none`, that of the document |
| `author` | Author of the notes that do not declare one, displayed by `theme`: a name, a list of names or `none` |
| `toc` | Outline displayed by `theme` in every note: `true`, `false` (default) or a number of levels |
| `types` | Types of notes to add or change, see [§ 9](#9-presentation) |
| `note-header` | Function that receives a note's metadata and displays its header. Default: `auto`, the title, or the full header with `theme`. `none` displays nothing |
| `theme` | Design applied by `#show: theme`, see [§ 9](#9-presentation). Default: `auto`, that of the package |

**Missing manifest.** Typst cannot recover from a missing file. When the manifest has not been generated, compile with `--input pkm-manifest=off`: references and inclusions are then displayed as unresolved. A manifest of an unsupported version is treated as missing.

**Installation.** The *Holotyp: Initialize Knowledge Base* command copies the package into `packages/pkm/`, along with `pkm.typ` and the templates. The base is thus self-contained: it compiles with Typst alone, on any computer, with the version of the package it was written with. Existing files are never modified by this command.

**Update.** When a base contains an older version of the package than the extension, Holotyp offers to update it; *Holotyp: Update pkm Package* does it at any time. Nothing is updated without the user's agreement. The update:

1. copies the current package and `pkm.typ` to `.pkm/backup/pkm-<version>/`, which Git ignores;
2. replaces the content of `packages/pkm/`, including any local change made there;
3. adds to `pkm.typ` the functions and parameters it lacks, without changing the rest. If its structure is not the expected one, it is left as is and Holotyp says so.

Notes and templates are not modified. A package that is a symbolic link is not updated. The version in `packages/pkm/typst.toml` must be increased with every change to the package, since it is what triggers the update. Versions restarted at 0.1.0 with the first release: `numbering = "release"`, under `[tool.holotyp]` in the same file, tells released packages from those made before. A package above 0.1.0 without it is always outdated.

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
      "created": "2026-12-01",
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
  "citations": ["key"],
  "lists": { "tag=kernels&sort=title": ["8d0f6a52-1b3c-4f7e-a2d4-6e5f4c3b2a19"] }
}
```

| Field | Required | Content |
|---|---|---|
| `version` | Yes | Manifest version |
| `notes` | Yes | Notes by UUID. A duplicated identifier (PKM405) is left out |
| `notes.*.path` | Yes | Path relative to the root, without a leading `/` |
| `notes.*.title` | Yes | Title of the note |
| `notes.*.type`, `status`, `tags`, `aliases` | No | Declared metadata |
| `notes.*.created`, `modified` | No | Declared dates, written `YYYY-MM-DD` |
| `notes.*.destination` | No | Where the rendered note can be read: URL, or path relative to the root |
| `notes.*.anchors` | No | Sections, with their heading as plain text, and fragments |
| `notes.*.includes` | No | UUIDs of the notes that are the direct targets of `transclude` and `embed`. A fragment `uid` is replaced by its note |
| `fragments` | No | Notes and anchors of fragments that have a `uid` |
| `citations` | No | Available bibliography keys. If absent, keys are not checked |
| `lists` | No | UUIDs of the notes of each `note-list` of the base, in order, by key: see [§ 6](#6-information-about-a-note) |

## 3. Declarations

- `note` displays the header and records the metadata. It does not validate anything: validation belongs to the engine, so that an invalid declaration does not prevent compilation.
- `anchor` displays nothing except the content of the fragment.

Both produce labeled `metadata` elements (`<pkm-note>`, `<pkm-anchor>`), as do inclusions (`<pkm-inclusion>`). These labels are internal to the package.

## 4. Links

The destination is chosen in this order:

1. the target's location in the current document, if it is there, for instance because it has been included;
2. the `destination` in the manifest, prefixed with `base-url` if it is relative, and followed by `#anchor` where applicable;
3. `note-url`, followed by the identifier and by `#anchor` where applicable;
4. none: the text is displayed without a link.

With the `pkm.typ` provided, the third case gives `vscode://aucejom.holotyp/note/<uuid>#anchor`, which the extension opens in the editor. This address contains no path and works from the preview and from an exported PDF, on a computer where the base is open in VSCode. To share a document without these links, compile it with `--input pkm-note-url=`. An editor derived from VSCode may need another scheme, to be set in `pkm.typ`.

Links are displayed in `link-color`, including in documents that do not use `theme`.

`note-ref` displays the note's title, followed by the section heading or, for a fragment, its anchor.

`resource-link` prefixes the resource path, from the root, with `base-url`. A relative path is resolved from the folder of the note it is written in: the main note, found in the manifest, or the note being included, which `transclude` and `embed` record in a state. Without manifest or declaration, it is kept as written. `base-url` therefore designates the root of the base as seen from the compiled document: a URL, or a relative path such as `../`.

`citation` calls the native `cite`, with `supplement` if it is given: `#citation("key", supplement: [p. 12])`. The document must contain a `bibliography`; otherwise, the key is displayed as a marker, followed by the supplement. Some numeric styles, including `elsevier-with-titles`, that of `theme`, leave out the supplement: such a citation then uses the style `ieee`, which has the same brackets and numbers, unless the document sets a style for `cite`.

## 5. Inclusions

`transclude` and `embed` load the source file, then extract the target from its top-level content.

- **Whole note**: everything except the declaration, its header and the bibliography.
- **Section**: from its heading to the next top-level heading of the same or a higher level, except a top-level bibliography. Headings inside fragments or inclusions do not end it.
- **Fragment**: its content.

Top-level `#set` rules and `#show` rules with a selector from the source are dropped; local styles are kept. `#show: theme`, with or without options, and `#show: appendix` have no effect on included content. Any other top-level `#show: function` rule transforms the content before it can be extracted: it cannot be removed, and may make anchors impossible to find.

`transclude` accepts `offset`, which is added to the level of included headings. `embed` displays the content in a block, without numbering its headings or adding them to the outline, and links to its source.

**Circular inclusions.** Typst aborts on a circular inclusion. The package therefore uses `includes` to refuse to load any note that belongs to a cycle, and displays a marker instead. A cycle that is not yet in the manifest still causes a Typst error.

## 6. Information about a note

`#note-info("<uuid>", fields: ("type", "status", "tags"))` displays the title and the requested manifest fields. Empty fields are omitted.

`#note-list(project: .., tag: .., type: .., status: .., sort: "title", limit: none, fields: ())` displays the notes that match every filter as a list of links. The filters are described in the [document format](document-specification.md#5-references). `limit` keeps the first notes, and `fields` adds manifest fields after each title. The main note of the document is left out.

The package does not search the notes: the engine computes each list and writes it in `lists`. Its key is made of the filters given, in the order `project`, `tag`, `type`, `status`, then of `sort`: `project=<uuid>&status=draft,stable&sort=title`. In values, `%`, `&` and `,` are written `%25`, `%26` and `%2C`. The engine and the package build it the same way (`listKey` in `src/resolution/note-list.ts`, `list-key` in `src/manifest.typ`): change both together. A list absent from the manifest is displayed as a marker.

## 7. Unresolved targets

An unknown note or anchor, a circular inclusion, an unavailable citation and a list that is not computed are displayed as a red framed marker. They never abort compilation.

## 8. Templates

The repository's `templates/` folder provides two models, to be copied into the `templates/` folder of a knowledge base, where they can be freely adapted:

- `note.typ`: a note, with the presentation of the base;
- `composite.typ`: a composite document, with an outline.

A template is an ordinary Typst file, without any special syntax. When a note is created, the engine completes its `note(...)` declaration:

| Argument | Value written by the engine |
|---|---|
| `id` | New UUID |
| `title` | Title entered by the user |
| `created` | Current date |
| `type` | Type chosen by the user, if it differs from the template's |

An argument present in the template is replaced, and a missing one is inserted. The templates provided keep an empty `title` to show where it goes, and omit `id` and `created`. Everything else is copied unchanged.

A template can therefore be compiled and previewed as is. It is not a valid note until it has been completed, but files in `templates/` are not parsed as notes.

## 9. Presentation

`#show: theme`, placed right after the declaration, applies the presentation of the base to a note or a composite document. The templates provided contain it. It uses the metadata of the note:

- a header with the title, the author, the creation and modification dates, the status if it is not `stable`, and the tags;
- the type of the note at the top of each page, and a color that depends on it;
- an abstract and an outline, if there are any.

It also numbers headings, equations and pages, justifies the text, and displays list items that start with `[ ]` or `[x]` with a checkbox. In an equation with several lines, each line has a number: (1a), (1b).

Equations are numbered by [`equate`](https://typst.app/universe/package/equate), the only online dependency. Typst downloads it the first time a document uses `theme`, then keeps it: the base compiles offline afterwards. Documents without `theme` do not need it.

**Options** are given for a document with `#show: theme.with(..)`:

| Option | Role |
|---|---|
| `abstract` | Any content. Default: the note's `description`. `none` hides it |
| `toc` | `true` for an outline with two levels, or the number of levels. Default: the value given to `setup`. An outline without headings is not displayed |
| `numbering` | Numbering of headings. Default: `"1.1."` |
| `page` | Arguments of `set page`, such as `(margin: 2cm)` |
| `author` | Replaces that of the note and of the base |
| `fonts` | Replaces, usage by usage, the fonts given to `setup`: a usage left out keeps that of the base. Validated as in `setup` |
| `lang`, `types`, `note-header` | Replace the values given to `setup` |

A composite document can add its own rules after `theme`, except `#set page`: as the header is already displayed, it would start a new page. Use the `page` option instead.

**Design of the base.** `theme: f` in `setup` replaces the design of the package with a function `f(note, body)`, written in a file of the base and imported by `/pkm.typ`. Any other value than `auto` or a function is an error. `#show: theme` and `theme.with(..)` then call `f`, inside `context`, after the fonts and the language of the document, or else of the base, have been applied. `note` is a dictionary:

| Field | Content |
|---|---|
| `meta` | Metadata of the note, `(:)` without a declaration. `title` is a string or content |
| `type` | `name` (`none` without a valid type), `label`, `primary` and `secondary` of the type |
| `author` | Array of names: `theme.with(author: ..)`, else the note's, else the base's |
| `abstract` | `theme.with(abstract: ..)` if given, else the note's `description`, or `none` |
| `toc` | Number of levels of the outline, or `none` |
| `html` | Whether the document is exported to HTML |
| `options` | Settings of the base (`lang`, `default-author`, `toc`, `types`, `note-header`, `fonts`) and every option of `theme.with(..)`, including unknown ones. `fonts` contains the fonts of the base completed or replaced by those of the document |

`default-theme(note, body)`, exported by `lib.typ`, applies the design of the package with the options of `note`: a design can add its own rules, then call it. Inclusions ignore a design of the base as they ignore that of the package; boxes and task details do not depend on it.

**Labels.** `<nonum-sec>` on a heading and `<nonum-eq>` on an equation remove its number. To reference a line of an equation, write its label in the line: `#<name>`.

**Appendices.** `#show: appendix` numbers the headings that follow with letters, and their equations and figures `A.1`, `A.2`...

**Boxes.** `info-box`, `tip-box`, `warning-box`, `important-box`, `proof-box` and `question-box` take a content and, optionally, a `title`. They also work without `theme`.

**Types.** Standard types have a color and a name, as do `research`, `technical`, `method`, `teaching` and `collaboration`. Others use a neutral gray. Each type has its own hue; on white and on the backgrounds of tags and of the abstract, both colors of a type have a contrast of at least 5:1 (WCAG AA requires 4.5:1). `types` adds or changes some, where `label` and `color` are optional; the secondary color is then `color.lighten(12%)`:

```typst
types: (recipe: (label: "Recipe", color: rgb("#5c6300"))),
```

**Tasks.** `due`, `priority` and `done` display a [detail of a task](document-specification.md#71-tasks) as a label, with the date in the format of the language. An invalid value is displayed as written. They also work without `theme`.

**Languages.** The words displayed by the package are translated into English, French, German, Spanish, Italian, Portuguese, Chinese and Russian, according to the language of the text: one JSON file per language in `src/i18n/`, with the same keys. English is used for other languages.

References in the abstract are indexed like the others. The abstract is not part of an inclusion.

In HTML export, only the content, the title, the abstract and the outline are kept.

Fonts are chosen in `/pkm.typ`, so that documents look the same inside and outside VSCode. `theme.with(fonts: ..)` changes them for one document:

```typst
fonts: (
  body: "Lato",
  raw: ("Fira Code", "DejaVu Sans Mono"),
  math: "Lete Sans Math",
),
```

Each usage, `body`, `raw` or `math`, accepts a font name or a list, by order of preference, and can be omitted. Typst falls back to its own fonts if none is available. The title displayed by `note` uses the same fonts, even without `theme`.

`theme` and `appendix` keep the content they receive in their marker, so that an inclusion uses the content without its presentation.
