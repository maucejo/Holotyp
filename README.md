<h1 align="center"><img src="docs/images/logo.png" alt="Holotyp" width="440"></h1>

<p align="center">
  <a href="https://maucejo.github.io/Holotyp/"><img src="https://img.shields.io/badge/docs-stable-4f5bea" alt="Documentation: stable"></a>
  <a href="CHANGELOG.md"><img src="https://img.shields.io/github/package-json/v/maucejo/Holotyp?label=version&color=0fa5c4" alt="Version"></a>
</p>

Holotyp turns a folder of [Typst](https://typst.app) files into a personal knowledge base, inside VSCode. Each note is a document that compiles on its own, a node in a graph of knowledge, and a piece that other documents can include.

Your notes are plain `.typ` files. The index is rebuilt from them at any time, nothing is sent to a server, and the documents still compile with the `typst` command if you stop using the extension.

![Graph of a knowledge base, with a symbol for each type of note and the list of filters](docs/images/graph.png)

## Features

- **References between notes**: complete them by title, hover over them to preview the target, jump to it, and see the notes that point to the current one in the *Backlinks* view. Holotyp marks the titles of other notes in your text, and suggests the notes that you could link. References use stable identifiers, so that you can rename and move files.
- **Search and Notes view**: search the text of the notes, with filters such as `type:concept`, `tag:kernels` or `project:bridge`. Group notes by type, tag, project or status.
- **Graph**: the whole base or the surroundings of a note, with typed relations (*supports*, *contradicts*, *extends*...), filters and orphan notes.
- **Composite documents**: include a note, a section or a fragment in a report, follow its dependencies, and export it to PDF.
- **Tasks**: every checkbox of every note in one view, with due dates and priorities.
- **Daily note and inbox**: capture an idea without leaving your work, then turn it into a note.
- **Bibliography**: complete citations from your BibTeX or Hayagriva files, and keep a reading note for each reference, and see in the *Citations* view which notes rely on it, and on which page.
- **Dashboard**: tasks, ideas to process, projects, recent notes and notes to review on one page.
- **Diagnostics**: broken references, duplicate identifiers, circular inclusions and invalid metadata are reported as you work.

![Dashboard with a chart of the next 14 days, tasks by due date, ideas to process, projects, recent notes, activity and notes to review](docs/images/dashboard.png)

## Getting started

1. Open a folder in VSCode, empty or not.
2. Run **Holotyp: Initialize Knowledge Base** from the Command Palette. It adds `pkm.typ`, the `pkm` Typst package and note templates, without changing your existing files.
3. Run **Holotyp: Create Note**, then choose a type and a title.
4. Write. To refer to another note, type `#note-ref("` and choose its title.

Open the Holotyp icon in the Activity Bar to find the *Notes*, *Tasks*, *Backlinks*, *Dependencies* and *Citations* views.

### Requirements

- VSCode 1.103 or later.
- Optional: the [Tinymist Typst](https://marketplace.visualstudio.com/items?itemName=myriad-dreamin.tinymist) extension, to preview notes and export them to PDF. The export also works with the `typst` command, version 0.15 or later.
- The first compilation downloads one Typst package, [`equate`](https://typst.app/universe/package/equate), which numbers equations. Documents then compile offline.

Holotyp runs programs and reads files of the base, so it is only active in a [trusted workspace](https://code.visualstudio.com/docs/editor/workspace-trust).

## Writing notes

```typst
#import "/pkm.typ": *

#note(
  schema-version: 1,
  id: "3f2b8c1e-7a4d-4e9b-9c55-1d2e3f4a5b6c",
  title: "Spaced repetition",
  description: "Why reviews spread over time work better than a single long session, and how to plan them.",
  type: "concept",
  status: "stable",
  author: "Jane Doe",
  created: datetime(year: 2026, month: 12, day: 18),
  tags: ("learning", "memory"),
)

#show: theme.with(toc: true)

= Forgetting curve

Without review, the part $R$ of what is remembered decreases with the time $t$:
$ R(t) = e^(-t \/ S) $ <repetition-curve>

#info-box[The *stability* $S$ grows with each review: @repetition-curve then decreases more slowly.]

See also #note-ref("8d0f6a52-1b3c-4f7e-a2d4-6e5f4c3b2a19").

= Planning reviews

#tip-box(title: [In practice])[
  Review after one day, then three days, one week and one month.
]

- [x] Describe the forgetting curve #done("2026-12-18")
- [ ] Compare the intervals #due("2027-01-15") #priority("high")
```

*Create Note* fills in the declaration, including the identifier. `theme` gives the note its appearance: title, abstract, outline, numbered equations and colored boxes. It is optional, and you can replace it for the whole base with your own theme, named in `pkm.typ` ([Appearance](https://maucejo.github.io/Holotyp/guides/appearance.html#own-theme)).

<img src="docs/images/note.png" alt="Compiled note with a title, tags, an abstract, an outline, an equation, colored boxes and tasks" width="560">

| To | Write |
|---|---|
| Refer to a note, or to one of its sections | `#note-ref("<id>")`, `#note-ref("<id>", anchor: "<name>")` |
| Link to a note with your own text | `#note-link("<id>")[text]` |
| Cite a reference of a BibTeX or Hayagriva file | `#citation("<key>")` |
| List the notes of a project, up to date | `#note-list(project: "<id>")` |
| Cite a page or a section of a reference | `#citation("<key>", supplement: [p. 12])` |
| Include a note or a section | `#transclude("<id>", anchor: "<name>")` |
| Add a task | `- [ ] Text #due("2027-01-15") #priority("high")` |

Edit `pkm.typ` to choose the fonts, the author, the types of notes, and the language of the words displayed in notes, in English, French, German, Spanish, Italian, Portuguese, Chinese and Russian. The [document format](internal_docs/document-specification.md) describes the whole syntax.

## Commands

All commands start with *Holotyp:* in the Command Palette.

| Command | Effect |
|---|---|
| Show Dashboard | Opens the summary of the base |
| Create Note | Creates a note from a template |
| Open Daily Note | Opens today's note, created if necessary |
| Capture an Idea... / Process Capture... | Adds an idea to the inbox / turns it into a note |
| Open or Create Reading Note... | Opens the note of a bibliography entry |
| Search Notes | Searches titles and text |
| Show Graph / Show Graph Around Note | Opens the graph of the base / of the active note |
| Include a Note in Document... | Inserts a note, a section or a fragment |
| Mark as Reviewed | Remembers the state of what the active document includes, to report later changes |
| Preview Note / Export Note to PDF... | Displays the compiled note / saves it |
| Extract Selection to Note... | Moves the selected text to a new note, and leaves a reference or an inclusion |
| Merge Note Into Another... | Moves the content of a note into another one, redirects its references and deletes it |
| Copy Reference to Note | Copies a reference, ready to paste |
| Suggest Links... | Finds notes close to the active one, and inserts a reference |
| Check or Uncheck Task | Changes the task under the cursor |
| Set Modification Date to Today | Updates `modified` in the note |
| Group Notes By... | Changes the grouping of the *Notes* view |
| Update pkm Package | Installs the version of the package provided with the extension, after a backup |
| Rebuild Index | Recreates the index from the files |

The titles displayed next to identifiers can be hidden with the `holotyp.titleHints.enabled` setting, and the marks under the titles of notes that you could link with `holotyp.mentions.enabled`.

## Contributing

Building requires Node.js 22.17 or later.

```sh
npm install
npm run typecheck
npm test                 # engine
npm run test:extension   # extension, in a separate VSCode downloaded on first use
npm run package          # creates the .vsix file
```

The [user documentation](docs/README.md) is a website built from Typst pages, in `docs/`. In VSCode, press F5 to try the extension in a new window. The [architecture document](internal_docs/architecture.md) explains the design and its decisions. The [engine](internal_docs/core-specification.md) and the [Typst package](internal_docs/package-specification.md) have their own specifications.

## License

[MIT](LICENSE). The components included in the extension are listed in [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt).
