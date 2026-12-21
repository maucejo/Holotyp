# Changelog

Versions follow [Semantic Versioning](https://semver.org). Before 1.0, a minor version can change the format of the notes; the change is then described here.

## 0.1.0 - Unreleased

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
- `pkm` Typst package 0.13.0: appearance of notes, boxes, abstract, outline and appendices, in English, French, German, Spanish, Italian, Portuguese, Chinese and Russian.
- Your own theme for every note of a base, named by `theme` in `pkm.typ`, which can build on the default one with `default-theme`.
- Colors of the types of notes: one hue per type, and a contrast of at least 5:1 for text, in notes and in the graph.
