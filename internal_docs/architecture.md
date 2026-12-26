# Holotyp

> **Build your knowledge, one piece at a time.**
> A personal knowledge environment for Typst (VSCode extension)

Design document, version 1.2

## Contents

1. [Vision](#1-vision)
2. [Architecture decisions](#2-architecture-decisions)
3. [Document model](#3-document-model)
4. [Metadata](#4-metadata)
5. [Links and inclusions](#5-links-and-inclusions)
6. [`pkm` Typst package](#6-pkm-typst-package)
7. [PKM engine](#7-pkm-engine)
8. [Typst parser](#8-typst-parser)
9. [Storage](#9-storage)
10. [File organization](#10-file-organization)
11. [Technology stack](#11-technology-stack)
12. [Usage scenario](#12-usage-scenario)
13. [Risks and responses](#13-risks-and-responses)
14. [Roadmap](#14-roadmap)

## 1. Vision

Holotyp is a personal knowledge management (PKM) environment in VSCode, where notes, metadata, links and documents form a coherent system built around Typst. Here, Typst is not merely a storage format but a programmable document layer.

Holotyp is not just another note-taking extension. It brings together three environments that are usually separate:

- **Knowledge**: organizing knowledge;
- **Documents**: writing and typesetting with Typst;
- **Graph**: relations and navigation.

**Guiding principle.** A piece of knowledge is simultaneously a standalone document unit, an element of a knowledge graph and a resource that can be composed into larger documents. This property guides the entire architecture.

It must therefore be possible for a note to be:

- read and compiled independently;
- indexed without full compilation;
- referenced by another note;
- included in a composite document;
- used as a fragment without losing its document identity.

## 2. Architecture decisions

| ID | Decision | Status | Details |
|---|---|---|---|
| ADR-001 | Typst is the native format for notes | Accepted | [§ 3](#3-document-model) |
| ADR-002 | Metadata is declared in Typst | Accepted | [§ 4](#4-metadata) |
| ADR-003 | A Typst package provides the document API | Accepted | [§ 6](#6-pkm-typst-package) |
| ADR-004 | Notes are standalone and composable | Accepted | [§ 3](#3-document-model) |
| ADR-005 | Identifiers are independent of paths | Accepted | [§ 3.4](#34-identifiers) |
| ADR-006 | Files are the source of truth | Accepted | [§ 9.1](#91-sources-of-truth) |
| ADR-007 | SQLite contains only the index and derived data | Accepted | [§ 9](#9-storage) |
| ADR-008 | The document graph is distinct from the semantic graph | Accepted | [§ 3.5](#35-two-distinct-graphs) |
| ADR-009 | The PKM engine is independent of VSCode | Accepted | [§ 7](#7-pkm-engine) |
| ADR-010 | Compilation relies on a deterministic manifest | Accepted | [§ 5.3](#53-resolution-manifest) |
| ADR-011 | A note is declared by a single `note(...)` call at the top of the file, with literal values | Accepted | [Spec. § 3](document-specification.md#3-note-declaration) |
| ADR-012 | Notes import `/pkm.typ`, which loads and configures the package | Accepted | [Spec. § 2](document-specification.md#2-files) |
| ADR-013 | `anchor` identifies sections and fragments, without relying on native labels | Accepted | [Spec. § 4.2](document-specification.md#42-anchors) |
| ADR-014 | Inclusion cycles are detected between notes, not between sections | Accepted | [Spec. § 6](document-specification.md#6-inclusions) |
| ADR-015 | Custom properties are grouped in `extra` | Accepted | [Spec. § 3.3](document-specification.md#33-properties) |
| ADR-016 | The manifest is a JSON file read by `/pkm.typ`, which passes it to the package with a file loading function | Accepted | [Pkg. § 1](package-specification.md#1-configuration) |
| ADR-017 | The manifest lists the inclusions of each note, so that the package can refuse cycles | Accepted | [Pkg. § 5](package-specification.md#5-inclusions) |
| ADR-018 | The package does not validate metadata; invalid declarations still compile | Accepted | [Pkg. § 3](package-specification.md#3-declarations) |
| ADR-019 | Templates are ordinary Typst files without placeholders; the engine completes their `note(...)` declaration | Accepted | [Pkg. § 8](package-specification.md#8-templates) |
| ADR-020 | SQLite is accessed through the built-in `node:sqlite` module, without a native dependency | Accepted | [Core § 4.1](core-specification.md#41-database) |
| ADR-021 | The index is rebuilt rather than migrated when its schema changes | Accepted | [Core § 4.1](core-specification.md#41-database) |
| ADR-022 | Links store their target as written; resolution is computed on request | Accepted | [Core § 4.2](core-specification.md#42-tables) |
| ADR-023 | Typst's official parser, `typst-syntax`, is compiled to WebAssembly; extraction is written in TypeScript | Accepted | [Core § 3.1](core-specification.md#31-syntax) |
| ADR-024 | The package is copied into the knowledge base and imported by its path, so that the base is self-contained | Accepted | [Pkg. § 1](package-specification.md#1-configuration) |
| ADR-025 | A command initializes a knowledge base without modifying existing files; a folder is a base if it contains `pkm.typ` at its root | Accepted | [§ 10.1](#101-knowledge-base) |
| ADR-026 | `#show: theme` applies the presentation of a standalone note, with the fonts chosen in `/pkm.typ`, which `theme.with(fonts: ..)` can change usage by usage for a document; inclusions ignore it | Accepted | [Pkg. § 9](package-specification.md#9-presentation) |
| ADR-027 | The package of a base is updated only at the user's request, after a backup in `.pkm/backup/`; `/pkm.typ` is completed, never replaced | Accepted | [Pkg. § 1](package-specification.md#1-configuration) |
| ADR-028 | In compiled documents, a link to a note that has no published destination is a `vscode://` address made of its identifier, configured in `/pkm.typ` | Accepted | [Pkg. § 4](package-specification.md#4-links) |
| ADR-029 | The preview of a note is delegated to the Tinymist extension, which is optional: everything else works without it | Accepted | [§ 2](#2-architecture-decisions) |
| ADR-030 | The design of notes is part of the `pkm` package and only depends online on `equate`, for equations, loaded by `theme`. Typst downloads it once; a base then compiles offline | Accepted | [Pkg. § 9](package-specification.md#9-presentation) |
| ADR-031 | Semantic relations are declared in the metadata of their subject, in `relations`, by type; types are extensible | Accepted | [Doc. § 3.5](document-specification.md#35-relations) |
| ADR-032 | The views (names, items, messages, dates), the names of commands, the graph view and the dashboard follow the language of VSCode, in English, French, German, Spanish, Italian, Portuguese, Chinese and Russian. Diagnostics, notifications, dialogs and settings stay in English. The words displayed in notes are available in the same languages, one JSON file per language in `packages/pkm/src/i18n/`, chosen by `lang` in `/pkm.typ` | Accepted | [§ 10.2](#102-extension-code) |
| ADR-033 | PDF export runs the compiler provided by Tinymist, as for the preview, or the `typst` command; links that open VSCode can be removed at export | Accepted | [§ 10.2](#102-extension-code) |
| ADR-034 | Including a section without an anchor adds the anchor to its note, after the user has chosen it. The commands never modify another note unless the user asks for it, nor a file with unsaved changes | Accepted | [Core § 8](core-specification.md#8-services) |
| ADR-035 | Every list item that starts with `[ ]` or `[x]` is a task. `due`, `priority` and `done` give optional details, as static strings. Checking a task in the view modifies and saves its note | Accepted | [Doc. § 7.1](document-specification.md#71-tasks) |
| ADR-036 | A note declares its content and authorship in `note` (`author`, `modified`, `description`); `theme` only holds presentation (`toc`, `page`, an abstract with markup). The author of the base applies to notes without one. The modification date is only written by a command, never on save | Accepted | [Doc. § 3.3](document-specification.md#33-properties) |
| ADR-037 | The bibliography is read from BibTeX (`.bib`) and Hayagriva (`.yml`, `.yaml`) files, the two formats of Typst. Hayagriva files are read with the `yaml` library, bundled with the extension: it is the only runtime library of the engine, allowed in `src/bibliography/` only | Accepted | [Core § 8](core-specification.md#8-services) |
| ADR-038 | The design of the notes can be replaced for a whole base: `setup(theme: f)` in `/pkm.typ` names a function `f(note, body)` written in the base. Notes keep `#show: theme`, inclusions still ignore the design, and `default-theme` lets a design build on that of the package | Accepted | [Pkg. § 9](package-specification.md#9-presentation) |
| ADR-039 | Bibliography files (`.bib`, `.yml`, `.yaml`) and resources can be in any folder of the base. Paths follow Typst: from the root with `/`, otherwise from the folder of the note; the engine resolves them for validation, navigation and completion, and the package for `resource-link`, including inside inclusions | Accepted | [Doc. § 5](document-specification.md#5-references) |
| ADR-040 | The graph view shows project memberships (`projects` in the metadata) as a fourth kind of connection, with its own line and filter. They stay out of the knowledge graph and the dependency graph: no backlink, no relation, no inclusion; a member of a project is not an orphan | Accepted | [Core § 7](core-specification.md#7-graphs-and-search) |
| ADR-041 | A reading note names its reference with the custom property `citation-key` in `extra`, so that its title can change; the format does not change, and notes without it are still recognized by their title | Accepted | [Core § 8](core-specification.md#8-services) |
| ADR-042 | Above 150 notes, the graph is arranged by `d3-force`, bundled in the webview, in short slices. The layout of Cytoscape.js blocks the view for seconds on large bases; it is kept for small graphs | Accepted | [Core § 7](core-specification.md#7-graphs-and-search) |
| ADR-043 | The versions of the package restarted at 0.1.0 with the first release. `numbering = "release"` in `typst.toml` identifies released packages, so that those made during the development, up to 0.13.0, are updated even when released versions reach the same numbers | Accepted | [Pkg. § 1](package-specification.md#1-configuration) |
| ADR-044 | `title` accepts a content block besides a string, to format the title of a note. The engine reads its plain text from the syntax tree, without evaluating it: metadata remain static. The schema version stays at 1, as every existing declaration keeps its meaning; versions of Holotyp up to 0.3.0 report such a title (PKM104) but still index the note | Accepted | [Doc. § 3.2](document-specification.md#32-static-values) |
| ADR-045 | `note-list` displays the notes that match static filters. The engine computes the lists and writes them in the manifest, by a key made of the filters: the package still never searches the base, and documents compile outside VSCode. The notes listed are computed, not written: they are not links and appear neither in backlinks nor in the graphs | Accepted | [Pkg. § 6](package-specification.md#6-information-about-a-note) |
| ADR-046 | Suggestions of links compare words, with the statistics of the full-text index and BM25: no language model, no external service and nothing more to store. They are only computed on request, by a command, and never change a note without the choice of the user. Titles and aliases of other notes, on the other hand, are marked while typing, as hints that are not problems and that a setting turns off | Accepted | [Core § 7](core-specification.md#7-graphs-and-search) |
| ADR-047 | A selection moved to a new note is made of whole elements. What can be adapted without ambiguity is (levels of headings, paths, imports, bibliography); names, labels and anchors shared with the rest of the note are reported before anything is written, and never rewritten. The new note is written to disk, while the original one is only edited in the editor, where the user reviews and saves it | Accepted | [Core § 8](core-specification.md#8-services) |
| ADR-048 | Merging two notes keeps the identifier of the one that remains, and rewrites the references of the other notes: no redirection is stored, so that files remain the only source of truth. The whole result is computed, checked and announced before anything is written; files are saved before the merged note is deleted | Accepted | [Core § 8](core-specification.md#8-services) |
| ADR-049 | Reviews of composite documents are stored in `.pkm/reviews.json`, a versioned file: the fingerprint of each included part, when the user marks the document as reviewed. This is the only file of `.pkm/` that cannot be regenerated, but it is not knowledge: losing it only costs a new review. It is not in SQLite, which stays derived (ADR-007), nor in the declaration of the document, which is written and read by people. Differences are shown by VSCode and Git, which stays optional: Holotyp keeps no version of the notes. | Accepted | [Core § 8.1](core-specification.md#81-reviews-of-composite-documents) |
| ADR-050 | Git, if it is there, dates the changes of files: the last commit replaces the modification time when it is older, except for a file with changes that are not committed. The engine runs the program it is given, that of VSCode in the extension, behind the interface `FileHistory`; without it, or outside a repository, the modification time is used alone. Nothing is stored, and no command changes the repository | Accepted | [Core § 8](core-specification.md#8-services) |

## 3. Document model

### 3.1. Levels of representation

| Level | Name | Content |
|---|---|---|
| 1 | Knowledge Entity | Identity and metadata: identifier, title, type, status, tags |
| 2 | Document Structure | Typst content: sections, fragments, links, equations, figures, references |
| 3 | Compiled Representation | PDF, composite document, link manifest, final rendering |

These levels are complementary but must not be confused. In particular, a compiled representation is never the source of truth for a note.

### 3.2. Document objects

| Object | Identity | Standalone | Reusable |
|---|---|---|---|
| Note | UUID | Yes | Yes |
| Section | Local ID | No | Yes |
| Fragment | Local ID or UUID | No | Yes |
| Composite document | UUID | Yes | Yes |
| Resource | ID or stable path | Yes | Yes |

**Note.** A unit of knowledge that is always identifiable. It has its own metadata, identifier, title, content, sections, links and references. It can be opened, edited, previewed and compiled independently.

**Fragment.** A reusable part of a document. It has a fragment identifier, Typst content, a position in the parent document and, optionally, local metadata. It does not necessarily have a global identifier.

A fragment does not become a note merely by being included in another document. If it becomes important enough, it can be extracted into a standalone note, preserving its references and original identity where possible.

> **Example.** The note *Proper Complex Gaussian Processes* contains sections on the definition of complex Gaussian processes, the *properness* property, covariance and pseudo-covariance, complex kernels and positivity properties. It is standalone, but its section on complex kernels can be included in a broader document on force reconstruction methods. It must therefore be possible to reference the whole note or a single section.

### 3.3. Categories of Typst documents

- **Knowledge documents**: regular notes, with PKM metadata, that can be indexed.
- **Composition documents**: documents intended to produce a report, an article or a synthesis from notes and fragments.

A composite document is itself a standalone Typst note: it can be indexed, with its own metadata and relations.

### 3.4. Identifiers

- **Notes**: global UUID, independent of the file path.
- **Sections**: identifier local to the note.
- **Fragments**: local identifier, and an optional global identifier.

A reference to a section combines the note's identifier with the section's. It thus remains stable even if the section heading changes.

### 3.5. Two distinct graphs

| Graph | Describes |
|---|---|
| Knowledge graph | The intellectual relations between notes |
| Dependency graph | The inclusions needed to compose a document |

A note can be linked to ten others without including any of them. Conversely, a report can include fifteen fragments that have no particular semantic relation to one another.

## 4. Metadata

### 4.1. Principle

Metadata consists of native Typst declarations, without a second language such as YAML or TOML. This choice provides:

- consistency with the native format and no auxiliary files;
- typed properties and the possibility of validation functions;
- extensibility and natural integration with templates.

**Constraint: static declarations.** Since Typst is programmable, a declaration may depend on variables, functions or conditions. However, statically reading metadata and evaluating a document are two different operations, and the engine must not have to execute a document to discover its identifier. Metadata therefore follows a strict convention: static values and a defined schema.

### 4.2. Schema

The full definition (values, constraints, diagnostics) is given in the [document format specification](document-specification.md).

| Property | Type | Required |
|---|---|---|
| `id` | Identifier | Yes |
| `title` | String or content | Yes |
| `type` | Extensible enumeration | Yes |
| `created` | Date | Yes |
| `modified` | Date | No |
| `status` | Enumeration | Yes |
| `tags` | Array of strings | No |
| `aliases` | Array of strings | No |
| `description` | String | No |
| `projects` | Array of identifiers | No |

In addition, there are:

- a required `schema-version` property, so that the format can evolve without breaking old notes;
- custom properties, grouped in `extra`.

### 4.3. Declared and computed metadata

Declarative metadata is stored in Typst; computed information is kept in the index.

| Metadata | Source |
|---|---|
| Identifier, title, tags, creation date | Typst |
| Last modification date | File system / document management |
| Number of backlinks, words, relations | SQLite index |

The modification date is kept in the index, so that updating it automatically does not modify the Typst file on every save. The optional `modified` property holds an editorial modification date, if needed.

## 5. Links and inclusions

### 5.1. Link families

| Family | Usage |
|---|---|
| Note | Reference to another note |
| Section | Reference to an identified section |
| Fragment | Inclusion of a fragment |
| Resource | Reference to a PDF or an image |

Semantic relations remain distinct from document links: a link between two notes does not automatically imply a `supports` or `derived-from` relation.

### 5.2. Separation between resolution and rendering

The Typst package can produce a consistent link, but never looks up a note in the knowledge base. Resolving identifiers is the extension's responsibility, which avoids turning Typst compilation into a document search engine.

The process is deterministic:

1. The package declares a reference.
2. The extension (PKM Link Resolver) resolves the identifier and checks the destination.
3. The manifest describes the destination.
4. The compiler produces the final link in the document.

The extension and the package must therefore share a well-defined reference protocol.

### 5.3. Resolution manifest

The engine generates a manifest that allows documents to be compiled outside VSCode. It contains:

- note identifiers;
- relative paths;
- available anchors;
- aliases;
- document destinations;
- the inclusions of each note;
- the manifest version.

Its format is defined in the [package specification](package-specification.md#2-manifest).

Paths are relative to the PKM root, never absolute, to ensure portability. The manifest can be regenerated and is not a second database.

### 5.4. Inclusion rules

- A note can include another note or a section.
- A section can be included in several documents.
- An inclusion keeps a reference to its source.
- Circular inclusions are forbidden.
- Dependencies must be identifiable.
- The host document controls its presentation environment.

**Separation between content and presentation.** A fragment mainly contains document content and does not implicitly import the global styles of its original document. General styles are applied by the host document or by the composition template.

## 6. `pkm` Typst package

The package, provisionally named `pkm`, is the document interface of the system. It is a library independent of the extension, whose stable API remains usable when VSCode is not open.

### 6.1. Scope

| Submodule | Responsibility |
|---|---|
| Metadata | Declaring and presenting metadata |
| Links | Links to notes |
| Anchors | Section and fragment identifiers |
| Includes | Content inclusion |
| Bibliography | Bibliographic references |
| Document | Document composition functions |

The following belong to the PKM engine, not to the package: the search engine, the SQLite database, the knowledge graph, the extension's file system and project management.

### 6.2. API

The API must remain consistent, stable and reasonably small. Its names avoid `include`, a reserved Typst keyword, as well as `link` and `ref`, which are native functions.

| Function | Role |
|---|---|
| `note` | Declare a note's metadata |
| `note-link` | Create a link, with free text, to a note, section or fragment |
| `note-ref` | Reference a note, section or fragment, with automatically generated text |
| `resource-link` | Create a link to a resource |
| `anchor` | Define a document anchor |
| `transclude` | Include a note, section or fragment |
| `embed` | Include content in the current document |
| `citation` | Produce a bibliographic citation |
| `note-info` | Display information about a note |
| `note-list` | List the notes that match filters |
| `theme`, `appendix` | Apply the presentation of a standalone document |
| `info-box`, `tip-box`, `warning-box`, `important-box`, `proof-box`, `question-box` | Highlight content in a titled box |

`transclude` refers to the structural insertion of content into a document; `embed`, to an inclusion presented as an element embedded in the current document. Among other things, this distinction allows different styles.

## 7. PKM engine

### 7.1. Layered architecture

Dependencies point towards the business domain.

| Layer | Components |
|---|---|
| VSCode Adapter | Commands, events, views, configuration |
| Application Services | Note, Link, Search, Project, Composition, Task |
| Domain Core | Knowledge Model, Metadata Model, Link Model, Graph Model, Document Model, Validation Rules |
| Infrastructure | Filesystem, SQLite, Typst, Git |
| Processing | Parser, Indexer, Resolver, Validator |

### 7.2. Business domain

The domain is independent of Typst and VSCode, which would make it possible to create another interface without changing the data model.

| Entity | Description |
|---|---|
| `KnowledgeBase` | Knowledge base |
| `Note` | Identifiable document unit |
| `Section` | Structured part of a note |
| `Fragment` | Reusable content |
| `Document` | Composite document |
| `Link` | Document link |
| `Relation` | Semantic relation |
| `Tag` | Tag |
| `Project` | Project |
| `Task` | Task |
| `Resource` | External resource |
| `Citation` | Bibliographic reference |

### 7.3. Application services

Services communicate with storage and processing interfaces, not directly with SQLite or the file system.

| Service | Main operations |
|---|---|
| `WorkspaceService` | Open and close a knowledge base, and give access to the other services |
| `NoteService` | Create, find and list notes, change their type, list templates |
| `LinkService` | Resolve references, find backlinks, preview targets |
| `CompletionService` | Suggest the targets of references |
| `GraphService` | Build the graphs |
| `SearchService` | Perform searches |
| `SplitService` | Move a part of a note to a new one |
| `MergeService` | Merge a note into another one, redirect its references |
| `SuggestionService` | Suggest notes to link, find unlinked mentions, insert references |
| `CompositionService` | Insert inclusions, follow the dependencies of documents |
| `BibliographyService` | Read references, find what cites them, open or create reading notes |
| `TaskService` | List tasks and check them |
| `DashboardService` | Gather tasks, captures, projects, recent notes and notes to review |
| `ValidationService` | Check integrity |

They are in `src/application/`, and described in the [Core specification](core-specification.md#8-services). Metadata are read by `src/extraction/`, and the index is updated by `src/indexing/`.

### 7.4. Types of processing

| Type | Usage | Operations |
|---|---|---|
| Synchronous | Fast operations | Read a note, look up indexed metadata, resolve a link, display backlinks |
| Asynchronous | Potentially long operations | Indexing, global search, graph rebuilding, knowledge base validation, composite document generation |
| Scheduled or event-driven | Automatic operations | Change detection, cleanup of stale indexes, periodic link checking, document state synchronization |

A local processing queue is sufficient; a distributed messaging system is not necessary.

## 8. Typst parser

The parser is the most sensitive technical component: the reliability of the entire PKM depends on it. It must understand enough Typst to extract document information without compiling documents in full.

### 8.1. Limits of regular expressions

A text search is sufficient for a simple declaration, but becomes fragile in the presence of comments, strings, nested blocks, conditions, dynamic expressions, custom functions or function calls. It risks mistaking ordinary text for an actual PKM declaration.

### 8.2. Components

| Component | Function |
|---|---|
| Syntax Parser | Analyzes the Typst syntactic structure |
| PKM Extractor | Extracts recognized PKM constructs |
| Semantic Validator | Checks the consistency of the extracted data |

The parser recognizes a limited list of conventional constructs, without trying to interpret the user's custom functions:

- metadata declaration;
- reference to a note or section;
- anchor declaration;
- fragment inclusion.

### 8.3. Technology choice

The syntax parser is `typst-syntax`, Typst's official parser, compiled to WebAssembly. A single file works on all platforms, there is no Typst grammar to maintain, and syntax errors are those of Typst. In return, it requires a small Rust bridge, whose version must be updated with Typst.

The extraction of PKM constructs is written in TypeScript. It depends on the parser only through an interface.

### 8.4. Error handling

The parser distinguishes between:

- a Typst syntax error;
- a PKM declaration error;
- missing metadata;
- an invalid link;
- an unsupported PKM construct.

An indexing failure must never, on its own, prevent a note from being opened or compiled.

## 9. Storage

Storage is hybrid, with a clear separation between persistent data and derived data.

### 9.1. Sources of truth

| Medium | Status | Content |
|---|---|---|
| Typst files | Source of truth | Notes, metadata, sections, composite documents |
| Local resources | Source of truth | PDFs, images, data files, other attachments |
| SQLite | Derived data | Index, backlinks, computed relations, search, cache |
| PKM manifest | Derived data | Identifier resolution, destinations, composition information |
| `.pkm/reviews.json` (ADR-049) | State of the user's work | Parts of composite documents already reviewed |

The reviews are neither a source of knowledge nor derived data. No note depends on them: without this file, every document compiles and the index is the same, but composite documents have to be marked as reviewed again.

### 9.2. Relational schema

| Group | Tables |
|---|---|
| Documents | `files`, `notes`, `sections`, `fragments` |
| Taxonomy | `note_tags`, `aliases` |
| Relations | `links`, `relations` |
| Organization | `project_notes`, `tasks` |
| Bibliography | `citations` |
| Search | `note_fts` |
| Infrastructure | `index_state`, `diagnostics` |

Their definition is given in the [Core specification](core-specification.md#42-tables).

`sections` and `fragments` are indexed representations of the Typst files; they must not become competing editable copies.

### 9.3. Version management

Three versions evolve independently:

1. the Typst metadata schema;
2. the SQLite schema;
3. the Typst package API.

This independence is particularly important if the package is used in documents compiled outside VSCode.

## 10. File organization

### 10.1. Knowledge base

```text
MyPKM/
├── notes/          General notes, concepts and permanent knowledge
├── inbox/          Temporary captures and ideas
├── daily/          Daily notes
├── projects/       Projects and associated documents
├── publications/   Articles, reports and composite documents
├── resources/      PDFs, images and external files
├── bibliography/   Shared BibTeX and Hayagriva files (they can be in any folder)
├── templates/      Note and document templates
├── packages/       Local Typst packages, including pkm
├── .pkm/           Index, cache, manifest, internal configuration and reviews (ADR-049)
└── pkm.typ         Shared document configuration
```

The structure remains simple, with few configuration files. These folders are created when needed. `packages/pkm/` contains the version of the package used by the base. The package source code must not be mixed with knowledge documents.

### 10.2. Extension code

```text
src/
├── extension/      VSCode initialization
├── commands/       Commands
├── views/          Notes, tasks, backlinks, dependencies, graph, dashboard
├── webview/        Graph and dashboard, executed in a browser context
├── application/    Application services, including composite documents
├── domain/         Business model
├── parser/         Typst parsing
├── extraction/     Extraction of PKM constructs
├── indexing/       Indexing
├── graph/          Graph
├── search/         Search
├── storage/        SQLite and file system
├── resolution/     Link resolution
├── bibliography/   Bibliography
└── validation/     Validation and diagnostics
tests/              Unit and integration tests
```

Only `extension/`, `commands/` and `views/` import `vscode`. Outside `src/`, `base/` and `templates/` contain the files copied into a new knowledge base.

**Translations.** Only the views are translated: `vscode.l10n.t`, in `src/views/` only, and `l10n/bundle.l10n.<language>.json`, where the English text is the key; names of views and commands, and welcome messages, in `package.nls.json` and `package.nls.<language>.json`. Bundles exist for `fr`, `de`, `es`, `it`, `pt-br`, `zh-cn` and `ru`, the locales of VSCode. A test checks that nothing is missing in any of them. The words displayed in notes are in `packages/pkm/src/i18n/<lang>.json`, read by `packages/pkm/src/style.typ`; a test checks that every file has the keys of `en.json`.

**Documentation.** `docs/` contains the user documentation, a website built with Calepin, and `internal_docs/` the specifications.

The Typst package has its own separate directory, `packages/pkm/`, with its own tests and documentation.

## 11. Technology stack

Current stack:

| Layer | Technology |
|---|---|
| VSCode extension | TypeScript |
| Business model | TypeScript |
| Interface | VSCode API |
| Advanced graphical interfaces | Webviews |
| Documents | Typst |
| Document package | Typst package |
| Parsing | `typst-syntax`, compiled to WebAssembly |
| Document storage | File system |
| Index | SQLite (`node:sqlite`) |
| Search | SQLite FTS5 |
| Graph | Internal graph model |
| Visualization | Cytoscape.js, d3-force |
| Bibliography | BibTeX, Hayagriva (YAML) |
| Tests | Vitest |
| Continuous integration | GitHub Actions |
| Version control | Git |

A local extension with a modular engine is more than sufficient. The following are ruled out for now: a PostgreSQL database, a separate Node.js backend, a permanent local server, a microservices architecture and any mandatory dependency on an external API.

## 12. Usage scenario

This scenario checks the consistency of the architecture: creating a note on complex Gaussian process kernels, then reusing it.

**Creation**

1. The user runs the *Create Note* command and selects the `concept` type.
2. The extension generates a unique identifier.
3. It creates a Typst file from the template.
4. The document opens in VSCode.

**Editing.** The user writes in Typst and adds a reference to a note about *properness*. The extension suggests existing notes as the user types.

**Indexing**, on save:

1. The file is detected.
2. The parser analyzes the metadata.
3. References are extracted.
4. Sections are identified.
5. The data is validated.
6. SQLite is updated.
7. The graph is updated.

**Reuse.** In a synthesis document on Gaussian processes, the user includes only the section on complex kernels. The engine resolves the note and section identifiers, then the composition system prepares the content to include. The synthesis document is compiled independently.

**Navigation.** From the initial note, the user can:

- view its backlinks;
- display its local graph;
- find associated publications;
- access the projects that use it;
- identify the composite documents that include it.

## 13. Risks and responses

| Risk | Response |
|---|---|
| Dynamic metadata that is difficult to analyze | Static, declarative convention |
| Unresolved links outside VSCode | Resolution manifest |
| Circular inclusions | Dependency graph and validation |
| Typst style conflicts | Content / presentation separation |
| External file changes | File system watching |
| Stale index | Incremental and full rebuilds |
| Moving a note | Path-independent identifiers |
| Format evolution | Independent schema versions |

## 14. Roadmap

Priority is given to the document format and the composition mechanism.

### 14.1. Completed steps

The initial roadmap is complete: every step below is part of the published extension. The numbers are those used elsewhere in the specifications.

| Step | Content | Result |
|---|---|---|
| 1. Format specification | Metadata syntax, property schema, identifiers, document types, sections and anchors, link conventions | [Document format specification](document-specification.md) |
| 2. Typst package | Metadata, link, anchor and inclusion API; document templates | [Package specification](package-specification.md), `packages/pkm/`, `templates/` |
| 3. PKM Core | Business model, parser, Metadata Engine, Link Resolver, SQLite index, validation | [Core specification](core-specification.md), engine independent of VSCode in `src/` |
| 4. VSCode extension | Explorer, commands, search, backlinks, navigation, Typst integration | `src/extension/`, `src/commands/`, `src/views/` |
| 5. Knowledge Graph | Typed relations, global and local graph, filters, orphan note analysis | Graph view, `src/graph/`, `src/webview/` |
| 6. Composite documents | Inclusion of notes and sections, dependency management, compilation, PDF export | *Dependencies* view, inclusion and export commands |
| 7. Advanced features | Daily Notes, Inbox, projects and tasks, bibliography, Dashboard | *Tasks* view, dashboard, daily notes, captures and reading notes |

### 14.2. Evolution

There is no fixed list of next steps. The [changelog](../CHANGELOG.md) describes what each version adds.

An evolution that changes the format, the package API or an architecture decision is first discussed, then recorded in the decision table ([§ 2](#2-architecture-decisions)) and in the specification concerned. The three specifications are updated with the code: they prevail over this document for details.

### 14.3. Continuous integration

`.github/workflows/ci.yml` runs on every push to `main` and on every pull request:

| Job | Checks |
|---|---|
| Engine | Types and engine tests, on Linux, macOS and Windows |
| Typst package | Tests of `packages/pkm` |
| Extension | Tests of the packaged extension in the oldest supported VSCode and in the current one, on Linux only: the extension is not tested on Windows |
| Documentation | Construction of the website |

On Windows, the tests that remove the right to read a file, or that rename an open base, are skipped. `.gitattributes` gives files the same line endings on every system. Publishing stays manual, with the recipes of the `justfile`.
