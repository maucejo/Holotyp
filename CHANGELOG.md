# Changelog

Versions follow [Semantic Versioning](https://semver.org). Before 1.0, a minor version can change the format of the notes; the change is then described here.

## 0.1.0 - Unreleased

First version.

- Knowledge base made of Typst files: initialization, templates, automatic index and diagnostics.
- References between notes: completion, navigation, titles next to identifiers, backlinks.
- *Notes* view and search, with filters by type, status and tag.
- Typed relations between notes, and a graph of the whole base or around a note.
- Inclusion of notes, sections and fragments, *Dependencies* view and PDF export.
- Preview of notes with Tinymist, if it is installed.
- Tasks with due dates and priorities, in their own view.
- Daily note, and inbox to capture and process ideas.
- Bibliography in BibTeX (`.bib`) or Hayagriva (`.yml`, `.yaml`): completion of citations and reading notes.
- Dashboard with tasks, ideas, projects, recent notes and problems.
- `pkm` Typst package 0.11.0: appearance of notes, boxes, abstract, outline and appendices, in English or French.
- Your own theme for every note of a base, named by `theme` in `pkm.typ`, which can build on the default one with `default-theme`.
- Colors of the types of notes: one hue per type, and a contrast of at least 5:1 for text, in notes and in the graph.
