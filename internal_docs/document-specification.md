# Document format specification

Schema version: **1**. Status: **accepted**.

This document defines what a Holotyp note is: its declaration, anchors, references and inclusions. It is intended for developers of the `pkm` Typst package and of the parser. The overall architecture is described in [architecture.md](architecture.md).

"Must" expresses a requirement, "should" a recommendation. `PKMxxx` codes refer to the [diagnostics](#9-diagnostics).

## 1. Example

```typst
#import "/pkm.typ": *

#note(
  schema-version: 1,
  id: "3f2b8c1e-7a4d-4e9b-9c55-1d2e3f4a5b6c",
  title: "Complex kernels",
  type: "concept",
  status: "draft",
  created: datetime(year: 2026, month: 12, day: 18),
  tags: ("gaussian processes", "kernels"),
)

#anchor("definition")
= Definition

A complex kernel generalizes the real covariance.
See also #note-ref("8d0f6a52-1b3c-4f7e-a2d4-6e5f4c3b2a19", anchor: "covariance").

#anchor("positivity-condition")[
  The Gram matrix must be Hermitian and positive semidefinite.
]
```

## 2. Files

- A note is a UTF-8 encoded `.typ` file. A file contains at most one note.
- The file name and location are free: they are not part of the note's identity.
- A note should import `/pkm.typ`, the configuration file located at the root of the knowledge base. This file loads the package and provides its API in a single place.
- Paths starting with `/` are relative to the root of the base. Outside VSCode, documents are therefore compiled with `typst compile --root <base>`. Other paths are relative to the folder of the file, as in Typst.
- `pkm.typ`, `packages/`, `templates/` and `.pkm/` are not parsed as notes.
- A `.typ` file without a `note` declaration is not a note. It is reported for information (PKM101) and is not indexed.

`/pkm.typ` also gives the package access to the files of the base. The package can thus be used either from a folder of the base or as an installed Typst package, inside which `/` refers to the package root.

## 3. Note declaration

### 3.1. Position and form

- The declaration is a `#note(...)` call at the top level of the file.
- Only comments, whitespace and `#import` statements may precede it (PKM103).
- It is unique within the file (PKM102).
- All its arguments are named. Positional arguments and the `..` operator are forbidden (PKM104).

### 3.2. Static values

Values are literals that can be read without evaluating the document:

```ebnf
value        = string | integer | float | boolean | "none"
             | date | array | dictionary ;
boolean      = "true" | "false" ;
date         = "datetime" "(" "year:" integer "," "month:" integer ","
               "day:" integer [ "," ] ")" ;
array        = "(" ")"
             | "(" value "," [ value { "," value } [ "," ] ] ")" ;
dictionary   = "(" ":" ")"
             | "(" pair { "," pair } [ "," ] ")" ;
pair         = ( identifier | string ) ":" value ;
```

Whitespace, line breaks and comments are allowed between elements. Strings follow Typst's escaping rules, and a number may be preceded by `-`. The arguments of `datetime` may appear in any order.

Any other expression is rejected (PKM104): variable, concatenation, function call, conditional or content block `[...]`.

**Exception: the title.** `title` also accepts a content block, `[...]`, which the package displays as it is written. The engine does not evaluate it: it reads its plain text by the same rules as a section heading ([§ 8](#8-extraction-rules)), without markup, with the source of equations. The value of a variable or of a function without a content block is therefore absent from it. This text must not be empty (PKM106); it is the title in the index, the manifest and the interface. References in the title are not indexed.

> **Pitfall.** In Typst, `("a")` is a string and `("a",)` is an array. A single-element array requires a trailing comma. The PKM105 diagnostic should suggest this fix.

### 3.3. Properties

| Property | Type | Required | Constraints |
|---|---|---|---|
| `schema-version` | integer | Yes | `1` for this version |
| `id` | string | Yes | UUID, see [§ 4.1](#41-notes) |
| `title` | string or content block | Yes | Must contain text, see [§ 3.2](#32-static-values) |
| `type` | string | Yes | See [§ 3.4](#34-document-types) |
| `status` | string | Yes | `draft`, `stable` or `archived` |
| `created` | date | Yes | Valid date |
| `modified` | date | No | Editorial date, never updated automatically. A command sets it to the current day |
| `author` | string or array of strings | No | Non-empty strings. By default, the author given in `/pkm.typ` |
| `tags` | array of strings | No | Non-empty strings |
| `aliases` | array of strings | No | Non-empty strings |
| `description` | string | No | |
| `projects` | array of strings | No | UUIDs of notes of type `project` |
| `relations` | dictionary | No | See [§ 3.5](#35-relations) |
| `extra` | dictionary | No | Custom properties |

- A missing optional property is equivalent to an empty array or dictionary, or to the absence of a value. `none` is only allowed inside `extra`.
- Tags are compared case-insensitively. The index preserves their original form.
- Custom properties go in `extra`, for example `extra: (doi: "10.1000/182", read: true)`. This way they cannot conflict with future standard properties, and a typo in a standard name remains detectable (PKM107).
- The actual last modification date, the word count and the backlinks are computed by the index. They do not appear in the note.

### 3.4. Document types

| Type | Usage | Usual location |
|---|---|---|
| `concept` | Permanent knowledge | `notes/` |
| `literature` | Reading note | `notes/` |
| `capture` | Idea to be processed | `inbox/` |
| `daily` | Daily note | `daily/` |
| `project` | Project page | `projects/` |
| `composite` | Report, article, synthesis | `publications/` |

The list is extensible: any string matching `[a-z][a-z0-9-]*` is accepted. Only two types have an effect in this format: `project`, as a target of `projects`, and `composite`, for presentation ([§ 7](#7-content-and-presentation)).

### 3.5. Relations

`relations` declares semantic relations towards other notes. Each key is a type of relation, and its value an array of note UUIDs:

```typst
relations: (
  supports: ("3f2b8c1e-7a4d-4e9b-9c55-1d2e3f4a5b6c",),
  derived-from: ("b7c1d9e4-52af-4c36-8e0b-90a1b2c3d4e5",),
),
```

The note that contains the declaration is the subject: it *supports* the first note and is *derived from* the second one. A relation is declared once, on one side; the index gives the relations received by a note.

| Type | Meaning |
|---|---|
| `supports` | Gives arguments or results in favor of the target |
| `contradicts` | Gives arguments or results against the target |
| `derived-from` | Follows from the target, or was written from it |
| `extends` | Completes or generalizes the target |
| `example-of` | Illustrates the target |

The list is extensible: any type matching `[a-z][a-z0-9-]*` is accepted. The target must be another note, not a fragment (PKM408).

## 4. Identifiers and anchors

### 4.1. Notes

- The identifier is a UUID in canonical form: lowercase, with hyphens (PKM106).
- Holotyp generates version 4 UUIDs. Other versions are accepted when reading.
- It is unique within the base and never changes, even if the note is renamed or moved.
- If two files have the same identifier, usually after a copy, both are reported (PKM405). References to this identifier remain unresolved until the problem is fixed: neither file is chosen arbitrarily.

### 4.2. Anchors

The `anchor` function has two forms:

```typst
#anchor("covariance")
== Covariance and pseudo-covariance

#anchor("main-result")[
  Fragment content.
]
```

- **Section**: without content, the anchor identifies the heading that immediately follows it. Only whitespace and comments may separate them. The section extends to the next heading of the same or a higher level, or to the end of the file. It includes its subsections.
- **Fragment**: with a content block, the anchor delimits that block.

Common rules:

- The identifier is a string literal matching `[a-z0-9][a-z0-9-]*` (PKM301).
- It is unique within the note, across both sections and fragments (PKM302).
- It must not be recomputed when the heading changes.
- The anchor is placed at the top level of the file, not inside a block, a list or another fragment (PKM303).
- Headings use the `=` syntax. A heading produced by `#heading(...)` is not recognized.
- A fragment may carry an optional global identifier: `#anchor("result", uid: "<uuid>")[...]`. It follows the rules of § 4.1 and preserves the fragment's identity if it is moved or extracted into a note.

A section without an anchor is indexed with its heading, but cannot be referenced.

Native labels (`<covariance>`) can still be used in a note, but Holotyp does not interpret them. If two notes included in the same document define the same label, a `@label` reference becomes ambiguous for Typst: a note-specific prefix avoids this conflict.

## 5. References

| Function | Form | Role |
|---|---|---|
| `note-link` | `#note-link("<uuid>", anchor: "a")[text]` | Link whose text is chosen by the author |
| `note-ref` | `#note-ref("<uuid>", anchor: "a")` | Reference whose text is generated from the target |
| `resource-link` | `#resource-link("/resources/x.pdf")[text]` | Link to a file in the base |
| `citation` | `#citation("key")`, `#citation("key", supplement: [p. 12])` | Citation of a BibTeX or Hayagriva entry. `supplement`, a content or a string, locates the cited passage; its text without markup is indexed, unless it is computed |
| `note-list` | `#note-list(project: "<uuid>", tag: "a", type: ("b", "c"), status: "draft", sort: "title")` | List of the notes that match every filter |

- `anchor` is optional. Without it, the reference targets the whole note.
- The text of `note-link` and `resource-link` is optional. It defaults to the target's title and to the file name, respectively.
- `note-link` and `note-ref` also accept the `uid` of a fragment instead of a note's UUID, in which case `anchor` is not used.
- Aliases are used for search and completion. They are not valid targets.
- A resource is a file of the base, given by a path from the root (`/x`) or from the folder of the note (`x`, `../x`), as Typst resolves it. Literal paths of the native `image`, `bibliography` (a string or an array), `read`, `json`, `yaml`, `csv`, `toml`, `xml` and `cbor` are also indexed as resource references; other arguments, such as bytes, are ignored. URLs are not resources. A path that leaves the base, or a missing file, is reported (PKM404).
- Native `@key` citations work in Typst but are not indexed: nothing statically distinguishes them from a reference to a label.

- `note-list` takes static arguments (PKM403), all optional: `project`, `tag`, `type` and `status` accept a string or an array of strings, of which one is enough. `sort` is `"title"` (default), `"created"` or `"modified"`, the most recent first; a note without `modified` uses `created`. Tags ignore case. A list with an invalid filter (PKM410) is not computed. The notes listed are computed: they are neither references nor dependencies.

A reference is a documentary link. It does not express any semantic relation ([§ 3.5](#35-relations)).

## 6. Inclusions

| Function | Form | Role |
|---|---|---|
| `transclude` | `#transclude("<uuid>", anchor: "a")` | Inserts the content into the structure of the host document |
| `embed` | `#embed("<uuid>", anchor: "a")` | Presents the content as a framed element attributed to its source |

- The target follows the same rules as that of `note-ref`: whole note, section or fragment.
- Both functions create a dependency from the host document to the target note.
- Circular inclusions are forbidden, including indirect ones (PKM406). Cycles are assessed **between notes**, not between sections: to extract a section, Typst evaluates the entire source file. A note therefore cannot include one of its own sections either.
- The native `#include` can still be used to split a document into files, but it does not create a dependency in the index.

## 7. Content and presentation

- A note should not contain any top-level `#set` or `#show` rule (PKM501). Such rules would not apply reliably when the note is included, and presentation belongs to the host document.
- `#show: theme`, `#show: theme.with(..)` and `#show: appendix` are allowed at the top level: the package removes their presentation from included content.
- Rules placed inside a block are allowed, since their scope is limited.
- A document of type `composite` may freely define its presentation, after the `note` declaration.

### 7.1. Tasks

A list item (`-`) whose text starts with `[ ]` or `[x]`, followed by a space, is a task, wherever it appears in the note. A task can contain others.

```typst
- [ ] Send the article #due("2027-01-15") #priority("high")
- [x] Compare the kernels #done("2026-12-18")
```

| Function | Value | Meaning |
|---|---|---|
| `due` | Date `"YYYY-MM-DD"` | Date by which the task must be done |
| `priority` | `"high"`, `"normal"` or `"low"` | `"normal"` is the default |
| `done` | Date `"YYYY-MM-DD"` | Date on which the task was done. Ignored if it is not checked |

- These functions are optional, take a string literal (PKM601) and are placed directly in the text of the task (PKM602), before any nested list.
- The projects of a task are those of its note.
- Tasks of an `archived` note are not listed.

## 8. Extraction rules

The parser extracts the following calls, recognized by name: `note`, `anchor`, `note-link`, `note-ref`, `resource-link`, `citation`, `note-list`, `transclude`, `embed`, `due`, `priority`, `done`, as well as the native functions that read a file: `image`, `bibliography`, `read`, `json`, `yaml`, `csv`, `toml`, `xml`, `cbor`. Only the redefinition of the names of the package and of `image` is reported (PKM502).

1. The content of comments, strings and `raw` blocks is ignored.
2. Except for `note` and `anchor`, a call is extracted wherever it appears: text, list, equation, block or conditional branch. Extraction is syntactic; it does not indicate whether the call will be evaluated.
3. Identifiers, anchors, paths and keys are string literals. Otherwise, the call is not indexed and a warning is issued (PKM403).
4. Named arguments unknown to the parser are ignored for all functions except `note`. This allows the package to add presentation options.
5. The parser does not follow imports, renamings or user-defined functions. Redefining or renaming one of these names is reported (PKM502).

If an error occurs, extraction continues as far as possible. If `id` is valid, the note is indexed with its valid properties; otherwise, it is not indexed. In all cases, it remains editable and compilable.

For its part, the package must not abort compilation when a reference is unresolved. It then displays a visible marker in place of the link or content. The same applies without a manifest, provided that compilation is started with the [corresponding option](package-specification.md#1-configuration).

## 9. Diagnostics

| Code | Severity | Cause |
|---|---|---|
| PKM001 | Error | Invalid Typst syntax |
| PKM101 | Information | No `note` declaration in the file |
| PKM102 | Error | Multiple `note` declarations |
| PKM103 | Error | Misplaced `note` declaration |
| PKM104 | Error | Non-static or unnamed argument in `note` |
| PKM105 | Error | Incorrect value type |
| PKM106 | Error | Invalid value: UUID, date, status, type or empty string |
| PKM107 | Warning | Unknown property |
| PKM108 | Warning | `schema-version` newer than the supported version |
| PKM201 | Error | Missing required property |
| PKM301 | Error | Invalid anchor identifier |
| PKM302 | Error | Duplicate anchor in the note |
| PKM303 | Error | Anchor misplaced or not followed by a heading |
| PKM401 | Error | Target note not found or malformed identifier |
| PKM402 | Error | Anchor not found in the target note |
| PKM403 | Warning | Dynamic reference, not indexed |
| PKM404 | Warning | Resource or bibliography key not found, or resource path outside the base |
| PKM405 | Error | Duplicate global identifier in the base |
| PKM406 | Error | Circular inclusion |
| PKM407 | Warning | An item of `projects`, or a project of `note-list`, does not refer to a `project` note |
| PKM408 | Warning | A relation does not refer to another note |
| PKM409 | Warning | A bibliography key already used by a different entry, or twice in a file |
| PKM410 | Warning | Invalid filter in `note-list` |
| PKM501 | Warning | Global `#set` or `#show` rule outside a `composite` document |
| PKM502 | Warning | API name redefined or renamed |
| PKM601 | Error | Invalid detail of a task: date or priority |
| PKM602 | Warning | Detail of a task outside the text of a task |

Codes PKM401, 402 and 404 to 408 require the index of the base. The others can be determined from the file alone. A published code is never reassigned.

## 10. Schema evolution

- `schema-version` is incremented for every incompatible change: property removed or renamed, new required property, type or meaning changed. Adding an optional property does not change it.
- Holotyp reads earlier versions. Files are only migrated at the user's request.
- When faced with a newer version, Holotyp reads the properties it recognizes and does not rewrite the declaration (PKM108).

## 11. Out of scope for version 1

- **`note-info`.** This display function belongs to the [package specification](package-specification.md#6-information-about-a-note): it produces no data to extract.
- **Manifest format.** It belongs to the [package specification](package-specification.md#2-manifest).

## 12. Example notes

[tests/fixtures/documents](../tests/fixtures/documents/README.md) contains valid and invalid notes, intended to serve as test fixtures for the parser.
