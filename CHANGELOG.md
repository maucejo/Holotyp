# Changelog

Versions follow [Semantic Versioning](https://semver.org). Before 1.0, a minor version can change the format of the notes; the change is then described here.

## 0.5.0

### Added

- The dashboard shows the tasks of the next 14 days as a chart, next to the late ones. Click a day to see its tasks.
- The dashboard gives the last change of each project. Those without any change for 30 days are in *To review*.
- The dashboard shows the activity of the last 12 weeks as a calendar: the notes created and the tasks done each day. Click a day to list them.
- *Mark as Reviewed* remembers the state of everything that a composite document includes. When an included note, section or fragment changes later, the document is listed in *To review* on the dashboard, and the *Dependencies* view marks the parts to read again. If the notes were committed with Git, a button compares them with the version you read.
- Reviews are in a new file, `.pkm/reviews.json`, to version with your notes.
- With Git, the dashboard uses the date of the last commit of a note when the file itself looks more recent, as after a clone. Old drafts and idle projects are then found at once on another computer. Without Git, the date of the file is used, as before.
- *Search Notes* accepts the filter `project:`, followed by a part of the title or of an alias of a project: `project:bridge` finds the project and its notes.
- The filters of the graph can keep a project and its notes.

### Fixed

- On Windows, a file that another program is reading, such as the manifest during a compilation, no longer makes its update fail: Holotyp tries again for about a second.

## 0.4.0

The index is rebuilt automatically the first time a base is opened with this version. The `pkm` package is now 0.1.2: Holotyp offers to update it in existing bases.

### Added

- Lists of notes that stay up to date: `#note-list(project: "<id>")` displays the notes of a project as links. Notes can also be chosen by tag, type and status, sorted by title or date, and shown with some of their properties. Filters are completed as you type.
- A citation can give the page, the section or the figure it refers to: `#citation("key", supplement: [p. 12])`. With the default style, it is displayed as [1, p. 12].
- The dashboard has a *To review* section: notes that contradict each other, drafts that have not changed for 30 days, and orphan notes, which have no connection with another one.
- Hover over the identifier of a note, or over the title next to it, to see its type, its status, its description and its first lines. For a section or a fragment, the preview shows its own text.
- The identifiers in `projects` behave like other references: the title of the project is displayed next to them, and a click with Ctrl, or Cmd on macOS, opens it.
- *Suggest Links...* finds the notes that are close to the active one and not connected to it yet: those whose title is in its text, then those that share its most distinctive words. The one you choose is inserted as a reference at the cursor.
- The title or an alias of another note is marked in the text of a note that does not refer to it. The quick fix *Link to...* turns it into a link and keeps your words. The setting `holotyp.mentions.enabled` turns these marks off.
- The *Backlinks* view lists the *Unlinked mentions*: the notes that contain the title or an alias of the active note without referring to it. A button links each one.
- *Extract Selection to Note...* moves the selected text to a new note, and leaves a reference to it or its inclusion. Levels of headings, paths, imports and the bibliography are adapted.
- *Merge Note Into Another...* moves the content of a note to a section of another one, or in place of its inclusion, then deletes it. References, relations and projects of the whole base lead to the new place. Tags and aliases are merged, and the title becomes an alias.
- The *Citations* view lists the references cited in the base. Under each one are the passages that cite it, with the page or the section cited. A button opens the reading note of the reference.

## 0.3.1

The index is rebuilt automatically the first time a base is opened with this version.

### Added

- The title of a note can be formatted: write it in brackets, such as `title: [The _Kalman_ filter]`. Views, search and references use its text without formatting.

## 0.3.0

### Added

- *Create Note* offers other types than the standard ones under *Other...*: those that have a name and a color, those already used in the base, or a new one whose name you enter. *Process Capture...* offers them too.
- The types `research`, `technical`, `method`, `teaching` and `collaboration` have their own symbol and color in the graph.

## 0.2.1

The `pkm` package is now 0.1.1: Holotyp offers to update it in existing bases.

### Added

- The fonts can be changed for one document, with `#show: theme.with(fonts: (body: "Lato"))`. The fonts you leave out are those of the base. Until now, this option was accepted but had no effect on the text, the code and the equations.

## 0.2.0

The index is rebuilt automatically the first time a base is opened with this version.

### Changed

- A reading note keeps the key of its reference in its declaration, so that its title can be changed. Existing reading notes are still recognized by their title.
- Two different references with the same key are reported (PKM409): only the first one is used.
- The graph of a large base no longer freezes while notes are arranged, and appears much faster.
- Links and titles next to identifiers are computed much faster in notes with many citations.

### Fixed

- A file or folder that cannot be read, such as a folder without permission or a link to itself, no longer stops the indexing of the whole base. It is reported in the log, and the notes already indexed in it are kept.
- Changing only the case of a file name, such as `Kernel.typ` to `kernel.typ`, no longer reports a duplicate identifier on macOS and Windows.
- The graph keeps the result of a search when a note is saved or a filter changes.
- Knowledge bases created before the first release, whose `pkm` package has a version from 0.2.0 to 0.13.0, are offered the current package: its versions have restarted at 0.1.0.

## 0.1.1

First version available on Open VSX. The features are those of 0.1.0.

## 0.1.0

First version.

- Knowledge base made of Typst files: initialization, templates, automatic index and diagnostics.
- References between notes: completion, navigation, titles next to identifiers, backlinks.
- *Notes* view and search, with filters by type, status and tag.
- Typed relations between notes, and a graph of the whole base or around a note, which also connects each note to its projects. Long titles are shortened in the graph, and the controls float above it.
- Inclusion of notes, sections and fragments, *Dependencies* view and PDF export.
- Preview of notes with Tinymist, if it is installed.
- Tasks with due dates and priorities, in their own view.
- Daily note, and inbox to capture and process ideas.
- Bibliography in BibTeX (`.bib`) or Hayagriva (`.yml`, `.yaml`), in any folder of the base: completion of citations and reading notes.
- Images and files in any folder, with paths from the root (`/x`) or from the folder of the note (`images/x.png`): checked, opened on click and completed as you type, including in `#image`, `#bibliography` and `#resource-link`.
- Dashboard with tasks, ideas, projects, recent notes and problems.
- Views, commands, the graph and the dashboard follow the language of VSCode: English, French, German, Spanish, Italian, Portuguese, Chinese and Russian. Diagnostics and notifications stay in English.
- `pkm` Typst package 0.1.0: appearance of notes, boxes, abstract, outline and appendices, in English, French, German, Spanish, Italian, Portuguese, Chinese and Russian.
- Your own theme for every note of a base, named by `theme` in `pkm.typ`, which can build on the default one with `default-theme`.
- Colors of the types of notes: one hue per type, and a contrast of at least 5:1 for text, in notes and in the graph.
