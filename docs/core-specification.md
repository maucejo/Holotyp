# PKM Core specification

Index schema version: **1**. Status: **accepted**.

This document defines the engine: domain model, parser, index, resolution and services. It is intended for its developers. The notes themselves are defined in the [document format specification](document-specification.md), and the manifest in the [package specification](package-specification.md#2-manifest).

Scope: step 3 of the [roadmap](architecture.md#14-roadmap). Semantic relations, tasks and composite document export are added in their respective steps.

## 1. Structure

The engine is a TypeScript library that runs in Node.js. It does not import `vscode` and does not need the Typst compiler. It has no native dependency: inside VSCode, it runs in the Node.js version that VSCode provides.

| Folder | Content | May depend on |
|---|---|---|
| `src/domain/` | Entities, diagnostics, interfaces (§ 2) | Nothing |
| `src/parser/` | Source text to syntax tree (§ 3.1) | `domain` |
| `src/extraction/` | Syntax tree to `ParsedFile` (§ 3.2) | `domain`, `parser` |
| `src/bibliography/` | BibTeX keys | Nothing |
| `src/resolution/` | Resolution and manifest (§ 5 and 6) | `domain` |
| `src/graph/` | Graphs (§ 7) | `domain`, `resolution` |
| `src/search/` | Search terms and completion (§ 7) | `domain` |
| `src/validation/` | Diagnostics that require the index (§ 6) | `domain`, `resolution`, `graph` |
| `src/indexing/` | Index updates (§ 5) | `domain`, `resolution`, `bibliography` |
| `src/storage/` | SQLite and file system implementations | `domain` |
| `src/application/` | Services and engine assembly (§ 8) | All of the above |

Only the engine assembly chooses concrete implementations. Everything else receives interfaces.

## 2. Domain

### 2.1. Parsed file

The parser produces a `ParsedFile`, from which the index is entirely built:

```ts
interface Range { start: number; end: number }   // UTF-16 offsets, end excluded

interface ParsedFile {
  note?: NoteMetadata;         // absent if there is no declaration or `id` is invalid
  declaration?: Declaration;   // ranges of the call and its arguments, even if invalid
  sections: Section[];         // in document order
  fragments: Fragment[];
  references: Reference[];
  text: string;                // searchable text
  diagnostics: Diagnostic[];
}

interface NoteMetadata {
  schemaVersion?: number; id: string; title?: string; type?: string; status?: string;
  created?: string; modified?: string;           // YYYY-MM-DD
  tags: string[]; aliases: string[]; description?: string; projects: string[];
  extra: Record<string, Value>;
}

interface Declaration {
  range: Range; body: Range;                     // `body`: between the parentheses
  args: { name: string; range: Range; value: Range }[];
}

interface Section { anchor?: string; title: string; level: number; range: Range }
interface Fragment { anchor: string; uid?: string; uidRange?: Range; range: Range }

type Reference =
  | { kind: "link" | "ref" | "transclude" | "embed"; id: string; anchor?: string; range: Range }
  | { kind: "resource"; path: string; range: Range }
  | { kind: "citation"; key: string; range: Range };

interface Diagnostic {
  code: string; severity: "error" | "warning" | "information"; message: string; range: Range;
}
```

Diagnostic messages are in English. The code is the stable part, on which tests and translations rely.

### 2.2. Interfaces

| Interface | Role |
|---|---|
| `SyntaxParser` | `parse(source): SyntaxTree`, in `src/parser/`. Implemented by `typst-syntax` |
| `NoteParser` | `parse(source): ParsedFile`. Implemented by the extractor |
| `FileStore` | List, read, create and atomically write the files of a base |
| `IndexStore` | Update and query the index |
| `Clock`, `IdGenerator` | Current date and UUIDs, fixed in tests |

Paths exchanged through these interfaces are relative to the root of the base and use `/`, without a leading `/`.

## 3. Parser

### 3.1. Syntax

Parsing has two stages:

1. the **syntax parser** produces a Typst syntax tree. It is [`typst-syntax`](https://crates.io/crates/typst-syntax), Typst's official parser, compiled to WebAssembly. The bridge is in `crates/typst-parser/` and converts offsets to UTF-16;
2. the **extractor**, written in TypeScript, applies the [extraction rules](document-specification.md#8-extraction-rules) to the tree.

The compiled module, `src/parser/typst-parser.wasm`, is committed: Rust is only required to modify the bridge. The version of `typst-syntax` is pinned, as its interface changes between Typst versions, and must follow the Typst version supported by the package.

Regular expressions are only used on isolated values, such as a UUID or a string literal.

The parser never throws an exception because of a file's content. All syntax errors detected by Typst are reported as PKM001, and extraction continues on the rest of the tree.

### 3.2. Extraction details

- A section extends as defined in [§ 4.2](document-specification.md#42-anchors) of the format. Its title is the plain text of the heading, without markup. Headings inside blocks and fragments are not sections.
- The searchable text contains markup text, headings, raw blocks and content blocks passed to functions. It excludes comments, math and code.
- Dates inside `extra` are converted to `YYYY-MM-DD` strings.
- A file without a declaration only produces PKM101 and syntax errors.
- `image` with a literal path that does not start with `/` is neither indexed nor reported.
- A malformed UUID in a reference is indexed as is, and reported as PKM401 by the base validation.

### 3.3. Completing a declaration

`completeDeclaration(source, values)` implements note creation from a [template](package-specification.md#8-templates). It uses the ranges in `Declaration` to replace or insert `id`, `title`, `created` and `type`, and writes escaped Typst literals. The rest of the source is unchanged. It fails if the template has a syntax error or does not contain exactly one, correctly placed, `note` declaration.

## 4. Index

### 4.1. Database

The index is `.pkm/index.sqlite`, accessed through Node.js's built-in `node:sqlite` module. This avoids a native dependency to compile for each platform and VSCode version. It requires Node.js 22.17 or later, provided by VSCode 1.103.

The index is never migrated. If its version, stored in `index_state`, differs from the expected one, or if the file is corrupted, it is deleted and rebuilt from the sources. The version also increases when the parser extracts different data. A locked index is never deleted.

### 4.2. Tables

```sql
CREATE TABLE index_state (key TEXT PRIMARY KEY, value TEXT NOT NULL);

-- Every analyzed .typ file, including those that are not notes.
CREATE TABLE files (
  id INTEGER PRIMARY KEY,
  path TEXT NOT NULL UNIQUE,
  mtime INTEGER NOT NULL, size INTEGER NOT NULL, hash TEXT NOT NULL
);

-- `id` is not unique: duplicates must be kept in order to be reported.
CREATE TABLE notes (
  file INTEGER PRIMARY KEY REFERENCES files(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  schema_version INTEGER,
  title TEXT, type TEXT, status TEXT, created TEXT, modified TEXT,
  description TEXT, extra TEXT NOT NULL, word_count INTEGER NOT NULL,
  id_start INTEGER NOT NULL, id_end INTEGER NOT NULL,
  projects_start INTEGER, projects_end INTEGER
);
CREATE INDEX notes_id ON notes(id);

CREATE TABLE sections (
  file INTEGER NOT NULL REFERENCES notes(file) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  anchor TEXT, title TEXT NOT NULL, level INTEGER NOT NULL,
  "start" INTEGER NOT NULL, "end" INTEGER NOT NULL,
  PRIMARY KEY (file, position)
);
CREATE TABLE fragments (
  file INTEGER NOT NULL REFERENCES notes(file) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  anchor TEXT NOT NULL, uid TEXT, uid_start INTEGER, uid_end INTEGER,
  "start" INTEGER NOT NULL, "end" INTEGER NOT NULL,
  PRIMARY KEY (file, position)
);
CREATE INDEX fragments_uid ON fragments(uid);

-- `key` is the lowercase form, used for comparison.
CREATE TABLE note_tags (
  file INTEGER NOT NULL REFERENCES notes(file) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  key TEXT NOT NULL, name TEXT NOT NULL,
  PRIMARY KEY (file, position)
);
CREATE INDEX note_tags_key ON note_tags(key);
CREATE TABLE aliases (
  file INTEGER NOT NULL REFERENCES notes(file) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  name TEXT NOT NULL,
  PRIMARY KEY (file, position)
);
CREATE TABLE project_notes (
  file INTEGER NOT NULL REFERENCES notes(file) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  project TEXT NOT NULL,
  PRIMARY KEY (file, position)
);
CREATE INDEX project_notes_project ON project_notes(project);

-- Targets are stored as written, whether they exist or not.
CREATE TABLE links (
  file INTEGER NOT NULL REFERENCES notes(file) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  kind TEXT NOT NULL,             -- link, ref, transclude, embed, resource, citation
  target TEXT NOT NULL,           -- UUID, path or key
  anchor TEXT,
  "start" INTEGER NOT NULL, "end" INTEGER NOT NULL,
  PRIMARY KEY (file, position)
);
CREATE INDEX links_target ON links(target);

-- Diagnostics determined from the file alone.
CREATE TABLE diagnostics (
  file INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  code TEXT NOT NULL, severity TEXT NOT NULL, message TEXT NOT NULL,
  "start" INTEGER NOT NULL, "end" INTEGER NOT NULL,
  PRIMARY KEY (file, position)
);

CREATE TABLE citations (key TEXT PRIMARY KEY, path TEXT NOT NULL);

CREATE VIRTUAL TABLE note_fts USING fts5(
  title, aliases, tags, description, body,
  tokenize = "unicode61 remove_diacritics 2"
);                                -- rowid = file
```

Links store the target as written. Creating, moving or deleting a note therefore never requires updating the links of other notes.

Projects are notes, so there is no `projects` table. `links` also covers resources and citations. `relations` and `tasks` will be created in steps 5 and 7.

## 5. Indexing

1. List the `.typ` files of the base, except for `pkm.typ`, `packages/`, `templates/`, `.pkm/` and any other folder whose name starts with `.`.
2. Skip files whose `mtime` and size are unchanged. For the others, compare the hash of the content.
3. Parse modified files and replace their rows. Remove those of deleted files.
4. Read the keys of the `.bib` files in `bibliography/`.
5. Regenerate the manifest.

A full rebuild starts from an empty index. An incremental update receives a list of changed paths and applies the same steps to them. A path can be a folder, for instance after it has been renamed. Listed files are compared by hash, even if their date and size are unchanged. Both must produce the same result.

- Operations that modify the index run one at a time, in a queue. Files are processed in batches, each in its own transaction, so as not to block the host process.
- A file that cannot be read or causes an internal error is reported in the result and does not interrupt indexing. Its previous data is kept.
- File watching belongs to the adapter, which passes the changed paths to the engine.

**Manifest.** It is written atomically, with sorted keys, and only if its content changes. Notes with a duplicated identifier are left out. A missing title is replaced with the file name. `destination` is not generated before step 6.

## 6. Resolution and validation

**Resolution.** An identifier designates a note or, without an anchor, a fragment `uid`. The result is either a target (path, range, note, section or fragment), or a reason: `malformed`, `not-found`, `duplicate` or `anchor-not-found`. It is computed from the index on each request, and never stored.

**Validation.** The following are computed from the index on request, as resources can change without the index being updated:

| Code | Rule |
|---|---|
| PKM401, PKM402 | A `link`, `ref`, `transclude` or `embed` that does not resolve |
| PKM404 | A resource missing from the base, or a citation key missing from `citations` |
| PKM405 | A note `id` or fragment `uid` used more than once, across both. Reported at each occurrence |
| PKM406 | An inclusion between two notes of the same strongly connected component, or from a note to itself |
| PKM407 | An item of `projects` that does not resolve to a note of type `project` |

A reference to a duplicated identifier is reported as PKM401, with a message that mentions the duplication.

## 7. Graphs and search

- **Dependency graph**: resolved `transclude` and `embed` references between notes. It is used for cycles and for the notes that depend on a given note.
- **Link graph**: resolved `link` and `ref` references. It provides backlinks.

The two graphs are exposed separately. A note's references to itself are never listed as backlinks or dependencies. An orphan note has neither links nor inclusions, in either direction, with another note. The knowledge graph, made of semantic relations, will be added in step 5.

**Search** uses `note_fts`, ignoring case, diacritics and ligatures. Each word typed is a prefix, and all words must be present. The user's input is escaped: FTS5 operators are not exposed. Results are ranked with `bm25`, giving more weight to the title, then to aliases and tags. They can be filtered by type, status, tag and project, and come with an excerpt of the content.

**Completion** suggests targets for references: notes whose title or an alias contains the text typed. Labels that start with it come first, then those with a word that does. Duplicated notes are left out, since they cannot be referenced.

## 8. Services

Step 3 implements the following services:

| Service | Operations |
|---|---|
| `WorkspaceService` | Open a base (creating `.pkm/` if necessary), giving access to the other services, and close it |
| `Indexer` | Update changed paths, update everything, rebuild |
| `NoteService` | Create a note from a template, list templates, get a note by path or identifier, list notes |
| `LinkService` | Resolve a target, list backlinks and outgoing links |
| `GraphService` | Dependencies, dependents, orphan notes |
| `SearchService` | Search, complete titles and aliases |
| `ValidationService` | Diagnostics of a file or of the whole base |

`WorkspaceService.open` does not update the index, so that the adapter can do it in the background. The services keep the notes in memory and read them again when the index has changed, including from another window.

`NoteService.create` takes a title, the path of a template and, optionally, a type and a folder. By default, the type is the template's, and the folder is the [usual one](document-specification.md#34-document-types) for this type. The file name is derived from the title: lowercase, without diacritics, words separated by hyphens, with a numeric suffix if the file already exists. It never overwrites a file. Creation fails, without writing anything, if the template is missing or the resulting note would be invalid.

Besides note creation, the engine writes only in `.pkm/`.

## 9. Tests

Tests use Vitest.

- **Parser**: each file in `invalid/` must produce exactly the expected code, and those in `valid/` no diagnostics. Codes that require the index are checked by the index tests.
- **Robustness**: parsing any truncated version of the fixtures must neither throw nor loop.
- **Index**: `valid/` must produce exactly the manifest in `valid/.pkm/manifest.json`. Deleting the index and rebuilding it must give the same content as incremental updates.
- **Architecture**: a test checks the dependencies in § 1, including the absence of `vscode`.
