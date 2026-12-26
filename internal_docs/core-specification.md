# PKM Core specification

Index schema version: **3**. Status: **accepted**.

This document defines the engine: domain model, parser, index, resolution and services. It is intended for its developers. The notes themselves are defined in the [document format specification](document-specification.md), and the manifest in the [package specification](package-specification.md#2-manifest).

Scope: step 3 of the [roadmap](architecture.md#14-roadmap). Semantic relations belong to step 5. Composite documents belong to step 6, and tasks to step 7.

## 1. Structure

The engine is a TypeScript library that runs in Node.js. It does not import `vscode` and does not need the Typst compiler. It has no native dependency: inside VSCode, it runs in the Node.js version that VSCode provides.

| Folder | Content | May depend on |
|---|---|---|
| `src/domain/` | Entities, diagnostics, interfaces (§ 2) | Nothing |
| `src/parser/` | Source text to syntax tree (§ 3.1) | `domain` |
| `src/extraction/` | Syntax tree to `ParsedFile` (§ 3.2) | `domain`, `parser` |
| `src/bibliography/` | BibTeX and Hayagriva entries | Nothing, apart from the `yaml` library (ADR-037) |
| `src/resolution/` | Resolution and manifest (§ 5 and 6) | `domain` |
| `src/graph/` | Graphs (§ 7) | `domain`, `resolution` |
| `src/search/` | Search terms and completion (§ 7) | `domain` |
| `src/validation/` | Diagnostics that require the index (§ 6) | `domain`, `resolution`, `graph` |
| `src/indexing/` | Index updates (§ 5) | `domain`, `resolution`, `bibliography` |
| `src/storage/` | SQLite and file system implementations | `domain` |
| `src/application/` | Services and engine assembly (§ 8) | All of the above |
| `src/webview/` | Graph and dashboard, executed in a browser context | `graph`, for plain data |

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
  tasks: Task[];
  lists: ListQuery[];          // filters of `note-list`
  text: string;                // searchable text
  diagnostics: Diagnostic[];
}

interface NoteMetadata {
  schemaVersion?: number; id: string; title?: string; type?: string; status?: string;
  created?: string; modified?: string;           // YYYY-MM-DD
  authors: string[]; tags: string[]; aliases: string[]; description?: string; projects: string[];
  extra: Record<string, Value>;
}

interface Declaration {
  range: Range; body: Range;                     // `body`: between the parentheses
  args: { name: string; range: Range; value: Range }[];
}

interface Section { anchor?: string; title: string; level: number; range: Range }
interface Fragment { anchor: string; uid?: string; uidRange?: Range; range: Range }

type Reference = {
  range: Range; targetRange: Range;              // call, and literal of the identifier
} & (
  | { kind: "link" | "ref" | "transclude" | "embed"; id: string; anchor?: string }
  | { kind: "resource"; path: string }
  | { kind: "citation"; key: string; supplement?: string }
);

interface Diagnostic {
  code: string; severity: "error" | "warning" | "information"; message: string; range: Range;
}
```

Diagnostic messages are in English. The code is the stable part, on which tests rely.

### 2.2. Interfaces

| Interface | Role |
|---|---|
| `SyntaxParser` | `parse(source): SyntaxTree`, in `src/parser/`. Implemented by `typst-syntax` |
| `NoteParser` | `parse(source): ParsedFile`. Implemented by the extractor |
| `FileStore` | List, read, create, copy, remove and atomically write the files of a base |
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
  authors TEXT NOT NULL,          -- JSON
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

-- Semantic relations, kept separate from links.
CREATE TABLE relations (
  file INTEGER NOT NULL REFERENCES notes(file) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  type TEXT NOT NULL,
  target TEXT NOT NULL,           -- UUID
  "start" INTEGER NOT NULL, "end" INTEGER NOT NULL,
  PRIMARY KEY (file, position)
);
CREATE INDEX relations_target ON relations(target);

-- Targets are stored as written, whether they exist or not.
CREATE TABLE links (
  file INTEGER NOT NULL REFERENCES notes(file) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  kind TEXT NOT NULL,             -- link, ref, transclude, embed, resource, citation
  target TEXT NOT NULL,           -- UUID, path or key
  anchor TEXT,
  supplement TEXT,                -- place cited in a reference
  "start" INTEGER NOT NULL, "end" INTEGER NOT NULL,
  target_start INTEGER NOT NULL, target_end INTEGER NOT NULL,
  PRIMARY KEY (file, position)
);
CREATE INDEX links_target ON links(target);

CREATE TABLE tasks (
  file INTEGER NOT NULL REFERENCES notes(file) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  text TEXT NOT NULL, done INTEGER NOT NULL,
  due TEXT, priority TEXT, completed TEXT,
  "start" INTEGER NOT NULL, "end" INTEGER NOT NULL,
  PRIMARY KEY (file, position)
);

-- Calls to `note-list`. Their notes are computed for the manifest, and are not links.
CREATE TABLE lists (
  file INTEGER NOT NULL REFERENCES notes(file) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  query TEXT NOT NULL,            -- JSON
  PRIMARY KEY (file, position)
);

-- Diagnostics determined from the file alone.
CREATE TABLE diagnostics (
  file INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  code TEXT NOT NULL, severity TEXT NOT NULL, message TEXT NOT NULL,
  "start" INTEGER NOT NULL, "end" INTEGER NOT NULL,
  PRIMARY KEY (file, position)
);

-- Several entries can have the same key: the first one is used, the others are reported.
CREATE TABLE citations (
  position INTEGER PRIMARY KEY,
  key TEXT NOT NULL,
  type TEXT NOT NULL, title TEXT,
  authors TEXT NOT NULL,          -- JSON: family names
  year TEXT,
  path TEXT NOT NULL,
  "start" INTEGER NOT NULL, "end" INTEGER NOT NULL
);
CREATE INDEX citations_key ON citations(key, position);

CREATE VIRTUAL TABLE note_fts USING fts5(
  title, aliases, tags, description, body,
  tokenize = "unicode61 remove_diacritics 2"
);                                -- rowid = file
```

Links store the target as written. Creating, moving or deleting a note therefore never requires updating the links of other notes.

Projects are notes, so there is no `projects` table. `links` also covers resources and citations.

## 5. Indexing

1. List the `.typ` files of the base, except for `pkm.typ`, `packages/`, `templates/`, `.pkm/` and any other folder whose name starts with `.`.
2. Skip files whose `mtime` and size are unchanged. For the others, compare the hash of the content.
3. Parse modified files and replace their rows. Remove those of deleted files.
4. Read the entries of the `.bib` (BibTeX), `.yml` and `.yaml` (Hayagriva) files of the base, outside `packages/`, `templates/` and hidden folders. A YAML entry needs one of `type`, `title`, `author`, `editor`, `date`, `parent`, so that other YAML files give none. A changed, created or deleted bibliography file, or a folder that contains one, rereads them all.
5. Regenerate the manifest.

A full rebuild starts from an empty index. An incremental update receives a list of changed paths and applies the same steps to them. A path can be a folder, for instance after it has been renamed. Listed files are compared by hash, even if their date and size are unchanged. Both must produce the same result.

- Operations that modify the index run one at a time, in a queue. Files are processed in batches, each in its own transaction, so as not to block the host process.
- A file or folder that cannot be read, or a file that causes an internal error, is reported in the result and does not interrupt indexing. Its previous data is kept. Only an unavailable root makes the update fail, without changing the index.
- Changed paths are indexed as they are written on the disk: where the file system ignores case, the old path of a file renamed from `Note.typ` to `note.typ` still leads to it.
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
| PKM401, PKM408 | A relation that does not resolve, or that leads to a fragment or to the note itself |
| PKM409 | A bibliography entry whose key is that of a previous one, by path then position. Not reported if both files describe the same reference (title, authors and year) |

A reference to a duplicated identifier is reported as PKM401, with a message that mentions the duplication.

## 7. Graphs and search

- **Dependency graph**: resolved `transclude` and `embed` references between notes. It is used for cycles and for the notes that depend on a given note.
- **Link graph**: resolved `link` and `ref` references. It provides backlinks.
- **Knowledge graph**: semantic relations to other notes, each with its type.

The three graphs are exposed separately. A note's references to itself are never listed as backlinks or dependencies. An orphan note has neither links, inclusions, relations nor project memberships, in either direction, with another note.

**Graph view.** The engine gives a network: every note, the connections of the three graphs, and project memberships (from a note to each note of type `project` named in its `projects`), merged when they have the same kind, type and direction. Memberships are shown, not a fourth graph: they are neither backlinks nor relations. The view receives it whole and filters it by kind of connection, type, status, tag, project (its note and those that belong to it) and orphan notes. It can be restricted to the notes around the active one, up to a given distance, whatever the direction of the connections. It is drawn by Cytoscape.js, bundled with the extension: nothing is loaded from the network. Above 150 notes, the positions are computed by `d3-force` in slices of about 12 ms, so that the view stays responsive. Types have a color and a shape, as colors alone cannot separate all of them. Titles longer than 30 characters are cut after a word; the whole title is shown for the note under the pointer, for the active note and in the tooltip. The controls float above the graph, which avoids them.

**Search** uses `note_fts`, ignoring case, diacritics and ligatures. Each word typed is a prefix, and all words must be present. The user's input is escaped: FTS5 operators are not exposed. Results are ranked with `bm25`, giving more weight to the title, then to aliases and tags. They can be filtered by type, status, tag and project, and come with an excerpt of the content.

In the text typed by the user, `type:`, `status:`, `tag:` and `project:` are filters, as in `kernel type:concept tag:"gaussian processes"`. A project is given by its identifier, its exact title or alias, or else a part of one, without case or diacritics. The filter keeps the notes of the projects found and those that belong to them; nothing is found if no project matches.

**Completion** suggests targets for references: notes whose title or an alias contains the text typed. Labels that start with it come first, then those with a word that does. Duplicated notes are left out, since they cannot be referenced.

**Suggestions of links** (`src/search/related.ts`) compare the current content of a note with the index. Words of at least three letters are kept, without the common words of the supported languages (`src/search/stop-words.ts`), and plurals in *s*, or *x* after *au* and *eu*, are ignored. The 40 most distinctive ones, by frequency in the note and rarity in the base, are searched in the other notes, scored with BM25. Notes whose title or an alias is in the text come first. The others need at least two words in common. Archived and daily notes, and those already connected in any way, are left out. The frequencies come from `fts5vocab` tables, temporary and specific to each connection.

**Unlinked mentions** (`src/search/mentions.ts`) are the titles and aliases of other notes in the text of a source, as whole words, without case or diacritics. Only continuous text is read (`src/extraction/prose.ts`): no heading, code, equation or link. The longest name wins, and a name does not go from one sentence to the next. Only the first mention of a note is kept, and only if the source does not refer to this note in any way, including by its relations and projects. An edit that inserts a reference is only given if the edited source, once parsed, contains this reference and no new diagnostic.

In the other direction, the mentions of a note in the others are looked for in the files that contain the words of its title or of an alias, according to the index: at most 200 files are read and 20 mentions given. The same rules apply. Daily notes are searched, archived ones are not.

## 8. Services

Step 3 implements the following services:

| Service | Operations |
|---|---|
| `WorkspaceService` | Open a base (creating `.pkm/` if necessary), giving access to the other services, update its package, and close it |
| `Indexer` | Update changed paths, update everything, rebuild |
| `NoteService` | Create a note from a template, open the daily note, capture an idea, change the type of a note, list templates, get a note by path or identifier, list notes |
| `LinkService` | Resolve a target, list backlinks, inclusions and outgoing links, describe incoming references with the text around them, give the destinations of the references of a source, preview a destination |
| `GraphService` | Dependencies, dependents, relations of a note, types of relations, orphan notes, and the network of every note and connection, for display |
| `SearchService` | Search, complete titles and aliases |
| `SplitService` | Check a selection, move it to a new note, and give the edit that replaces it |
| `MergeService` | Compute the merge of a note into another one: new content of every note that changes, and warnings |
| `SuggestionService` | Suggest notes to link from a source, find the notes it mentions without a link, and give the edits that insert references |
| `CompletionService` | Suggest values for the string being typed |
| `CompositionService` | List the notes and the parts that a document can include, write the inclusion, and list what a note includes and the documents that include it |
| `BibliographyService` | List references with the number of notes that cite them and their reading note, find the passages that cite one, create a reading note |
| `DashboardService` | Summarize tasks, captures, projects, recent notes, notes to review and problems |
| `ReviewService` | Record the state of what a document includes, and tell what has changed since |
| `TaskService` | List tasks, group them by due date, prepare the edits that check or uncheck one |
| `ValidationService` | Diagnostics of a file or of the whole base |

`WorkspaceService.open` does not update the index, so that the adapter can do it in the background. The services keep the notes in memory and read them again when the index has changed, including from another window.

`NoteService.create` takes a title, the path of a template and, optionally, a type and a folder. By default, the type is the template's, and the folder is the [usual one](document-specification.md#34-document-types) for this type. The file name is derived from the title: lowercase, without diacritics, words separated by hyphens, with a numeric suffix if the file already exists. It never overwrites a file. Creation fails, without writing anything, if the template is missing or the resulting note would be invalid.

Besides note creation and the [package update](package-specification.md#1-configuration), which the user requests, the engine writes only in `.pkm/`.

`NoteService.kinds` lists what can be created: the standard types, then the user's own templates. `templates/<type>.typ` is used for a type if it exists, and `templates/note.typ` otherwise. `NoteService.otherTypes` lists the types that are not standard: those named by the package, then those already used in the base. `NoteService.otherKinds` lists those of them without a template of their own, which use `templates/note.typ`. `NoteService.kindOf` gives the template of any type, including a new one.

`CompletionService` works on the current content of a file, saved or not, even if it is incomplete: the source is parsed up to the cursor, where the string is closed. It suggests:

| Argument | Suggestions |
|---|---|
| Target of `note-link`, `note-ref`, `transclude`, `embed` | Notes, by title or alias. A note is not suggested as its own inclusion |
| `anchor` of these functions | Sections and fragments of the target, as last saved |
| `projects` of `note` | Notes of type `project` |
| `relations` of `note` | The other notes |
| `citation` | Bibliography keys, by key, author, year or title |
| `project`, `tag`, `type`, `status`, `sort` in `note-list` | Notes of type `project`, tags and types used in the base, allowed values |
| `resource-link` | Files other than `.typ`, `.bib` and the bibliography files: from the root after `/`, or else from the folder of the note, written relative |
| `image` | The same, limited to the formats of images |

`LinkService.destinations` and the validation resolve resource paths from the note's path (`resolveResource`, `src/domain/paths.ts`).

`LinkService.preview` gives the metadata of a note and its beginning as plain text, at most 8 blocks and about 400 characters (`src/extraction/preview.ts`). The text is read from the syntax tree of the saved file, never compiled: equations keep their source, and references are replaced with the title of their target. The interface displays it as escaped Markdown, so that a note cannot add an image or a command to it.

`SplitService` moves a selection to a new note (`src/extraction/selection.ts`). The selection must be made of whole elements of the top level, except for text, which can be cut, and the rest of the note must stay valid. The heading of a single section stays in place, with its anchor. In the new note, the highest heading is at the first level, and `offset` restores the levels in an inclusion; relative paths start from the root; the imports that the content may use and, if it cites references, the bibliography, are copied. Names, labels and anchors used from the other side are reported before anything is written, not corrected.

`MergeService` computes the merge of a note into another one (`src/extraction/merging.ts`), without writing anything:

- **Place**: a section with an anchor and the title of the merged note, at the end of the destination, before its appendices and its final bibliography. If the destination includes the whole merged note once, with `transclude` in a paragraph of its own, the content replaces the call, and the section that contains it is the target of references. Any other inclusion is refused, as is a merge after which a note would include itself.
- **References**: those to the whole note lead to this section, and the others keep their anchor, renamed if the destination already has it. The `offset` of inclusions compensates for the new level of headings, down to 0. Relations, `projects`, filters of `note-list` and paths to the file are redirected; in an array, an identifier remains unique. The `uid` of a fragment does not change.
- **Declaration**: tags, aliases, projects and relations are merged, and the title becomes an alias. Other properties are those of the destination.
- **Bibliography**: missing files are added to that of the destination, unless its files already have every key cited.

Both notes must be free of errors, and so must the result.

`CompositionService` prepares edits, which the adapter applies:

- **Candidates**: every note, except the document itself, those that depend on it, directly or not, and those with a duplicated identifier.
- **Parts**: sections and fragments, in document order. A section without an anchor comes with the edit that adds one, derived from its title and unique in the note.
- **Place**: a paragraph of its own at the top level, after the paragraph or the heading that contains the cursor, and never before the declaration and `#show: theme`.
- **Headings**: `offset` places the included headings under the heading that contains the cursor. It cannot be negative: a section of a lower level keeps its level.

The inclusions of a note are followed through the parts included: if a document includes a section, only the inclusions of this section are listed under it.

`TaskService` groups tasks: overdue, today, upcoming, without due date, done. In a group, they are sorted by due date, then by priority; completed tasks start with the most recent. Checking a task adds `#done("<today>")`, and unchecking it removes it. Nothing is added if `/pkm.typ` does not define `done`, as with an older package: the note would no longer compile.

`NoteService.capture` creates a note of type `capture` in `inbox/`. `NoteService.convert` gives the edit that changes the type of a note and, if the note is in the usual folder of its current type, its new path.

`BibliographyService` reads the title, authors and year of each entry. In BibTeX, LaTeX accents are converted; `@string` abbreviations and `crossref` are ignored. In Hayagriva, each key of the top-level mapping is an entry; the authors, or else the editors, and the date of the first `parent` are used when the entry has none. The reading note of a reference is the `literature` note whose `extra` has its key in `citation-key`, or else, for a note without this property, the one that has its title. A new one has this property and contains the citation and the bibliography, so that it compiles on its own. `citations(key)` gives the passages that cite a reference, sorted by note, with the place cited and the text around them, read from the files. The keys of native citations, `@key`, are not known.

`DashboardService` counts the tasks of a project note and of the notes that declare it in `projects`. Archived projects and captures are left out. The last change of a project is the most recent one of its file and of those of its notes that are not archived; after `reviewDays` days, it is an idle project, which is then not repeated among the old drafts. `TaskService.schedule` gives the tasks to do of the next 14 days, by day. The activity of the last 12 weeks counts `created` and the dates of `done`, including those of archived notes: the index keeps no history, and the modification time of a file only tells the last change.

The date of a change is the modification time of the file or, if it is older, the author date of its last commit (`src/storage/git-history.ts`): a clone or a synchronization makes files look new, and a commit can come long after the change. A file with changes that are not committed keeps its modification time. The history is read again when the current commit changes. A merge only counts for the files that differ from all its parents, and a moved file is a new one. Any failure of Git leaves the modification times alone.

It also computes the notes to review, without archived notes:

- composite documents with parts changed or added since their review;
- contradictions: relations `contradicts`, once for two notes that declare each other;
- old drafts: notes with the status `draft` whose file has not changed for 30 days (`reviewDays`). The date of the change is used rather than `modified`, which is optional and written by hand;
- orphan notes, as in the graph.

Captures, already in the inbox, and daily notes are left out of the last two. Nothing is stored: a note leaves the list when its cause disappears. The reviews of composite documents ([§ 8.1](#81-reviews-of-composite-documents)) are the exception.

The page receives texts that are ready to be displayed, and identifies items by numbers: it never sends back a path.

### 8.1. Reviews of composite documents

A report can include notes that change after it has been read through. Holotyp tells which included parts have changed since the last review, so that only these have to be read again.

**Marking.** *Mark as Reviewed* records the state of every part that a document includes, directly or not, following the inclusions through the parts included, as `CompositionService` does. The command works on saved files: it asks to save the document and the notes concerned first. A document that has never been marked is not tracked, and is never reported.

**File.** `.pkm/reviews.json` is written only by this command:

```json
{
  "version": 1,
  "documents": {
    "4b1c7a90-6f0e-4d53-9a37-2c8e5d1f6b04": {
      "reviewed": "2026-12-26",
      "commit": "e62a8d5f0c3b4a1987d6e5f4c3b2a19087f6e5d4",
      "parts": {
        "8d0f6a52-1b3c-4f7e-a2d4-6e5f4c3b2a19": "sha256:…",
        "c27e9b14-5a86-4c0d-b1f3-7d9e2a6c8f50#covariance": "sha256:…"
      }
    }
  }
}
```

- A document and a note are identified by their UUID, and a section or a fragment by the UUID of its note and its anchor: moving a file changes nothing.
- Keys are sorted, with one part per line, to limit conflicts in Git. The file is not in `.pkm/.gitignore`.
- `commit` is the current commit. It is only recorded if Git is available and the document, the notes and the files concerned have no uncommitted change: otherwise it would not contain what was reviewed.
- `version` belongs to this file, and is independent of the three versions of the format, the index and the package.

**Fingerprint.** It covers the part included, not the whole file: a change elsewhere in the note is not reported.

- It is computed from the syntax tree, whose structure it keeps, without comments (`src/extraction/content.ts`). A run of spaces and single line breaks counts as one space, and spaces between the elements of code do not count; paragraph breaks, raw text and strings are kept as they are, except for the ends of lines, which Git can change.
- The declaration of the note is left out: adding a tag does not require a new review. So are `#show: theme` and the anchors of sections, which display nothing.
- A nested inclusion counts through its call only. The part it includes has its own fingerprint, so that a change is reported where it was made.
- It includes the content of the files that the part reads with a literal path, such as `image("..")` or `csv("..")`. A missing file counts as such. The target of `resource-link` is not read.
- Limit: a change in a definition outside the part (`#let`, imported file, `/pkm.typ`), in the bibliography, or in the titles displayed by `note-ref` and `note-list` is not detected.

A change in the rules above changes `version`: fingerprints of different versions must not be compared.

**Comparison.** The current parts of the document are compared with those recorded:

| Case | Result |
|---|---|
| Same fingerprint | Up to date |
| Different fingerprint | Changed |
| Part included but not recorded, for instance after a merge of notes or a change of anchor | Added |
| Part recorded but no longer included | Not reported: the document itself was edited |
| Part included whose note or anchor cannot be found | Left to the validation, which already reports it |

A document with a changed or added part appears in the notes to review of `DashboardService`, unless it is archived, and the *Dependencies* view marks the parts concerned. It leaves the list when it is marked again, or when the parts return to their recorded state. Changes in the text of the document itself are not tracked.

**Differences.** For a changed part, the interface opens the comparison of VSCode between the file at `commit` and the current one. Without a commit, or if it can no longer be found, it opens the note. The adapter reads Git through the extension built into VSCode (`src/extension/git.ts`); the engine only receives the commit.

**Failures.** Without `reviews.json`, no document is tracked. A file that cannot be read, for instance after a merge conflict, or of a newer version, is reported and never overwritten; indexing and compilation continue. Entries of documents that are not in the index are kept: they may be on another branch, or have an invalid declaration for a moment.

## 9. Tests

Tests use Vitest.

- **Parser**: each file in `invalid/` must produce exactly the expected code, and those in `valid/` no diagnostics. Codes that require the index are checked by the index tests.
- **Robustness**: parsing any truncated version of the fixtures must neither throw nor loop.
- **Index**: `valid/` must produce exactly the manifest in `valid/.pkm/manifest.json`. Deleting the index and rebuilding it must give the same content as incremental updates.
- **Architecture**: a test checks the dependencies in § 1, including the absence of `vscode`.
