#import "/.calepin/calepin.typ" as calepin
#import "/_lib/ui.typ": *
#show: doc

#set document(title: [Lists of notes])
#metadata((title: "Lists of notes", description: "Display in a note the list of the notes of a project, of a tag or of a type, always up to date.")) <website-metadata>

#calepin.setup(fenced-chunks: false)

#title()

#lead[`note-list` displays the notes that match some criteria, as links. You write the criteria once: Holotyp keeps the list up to date.]

= List the notes of a project

In the note of the project, for example:

```typst
= Notes

#note-list(project: "d4e5f6a7-1b2c-4d3e-8f90-a1b2c3d4e5f6", fields: ("type", "status"))
```

#shot("/assets/examples/project.png", class: "ht-page", alt: "Compiled project note, which ends with the list of its four notes")

Between the quotes, completion suggests your projects by title, and the title appears next to the identifier. When a note joins the project or leaves it, the list follows.

= Choose the notes

#table(
  columns: 2,
  table.header([Filter], [Notes listed]),
  [`project: "<id>"`], [Those of a #link("projects.html")[project]],
  [`tag: "vibration"`], [Those with a tag, whatever its case],
  [`type: "concept"`], [Those of a type],
  [`status: "draft"`], [Those with a status: `draft`, `stable` or `archived`],
)

- With several filters, a note must match all of them: `#note-list(tag: "vibration", status: "draft")`.
- With several values, one is enough: `#note-list(type: ("concept", "method"))`.
- Without a filter on `status`, archived notes are listed too. To leave them out, write `status: ("draft", "stable")`.
- The document that displays the list is never in it.

= Choose the presentation

#table(
  columns: 2,
  table.header([Option], [Effect]),
  [`sort: "created"`], [The most recent notes first. `"modified"` uses the date of the last revision, or else that of creation. By default, `"title"`],
  [`limit: 5`], [Only the first notes],
  [`fields: ("type", "created")`], [Properties displayed after each title: `type`, `status`, `tags`, `aliases`, `created` or `modified`],
)

For example, the five latest reading notes:

```typst
#note-list(type: "literature", sort: "created", limit: 5, fields: ("created",))
```

= Good to know

- The list is computed when the note is saved. Until then, _List not computed_ is displayed in its place.
- Write the filters directly, without variables: Holotyp reads them without running the file. A filter that it cannot read is reported (PKM403 or PKM410).
- A list is not a link: it adds nothing to the *Backlinks* view or to the graph. Use `#note-ref` for a note that matters to your text.
- The document still compiles outside VSCode, with the list as it was last computed.
- In a base created before this function, accept the update of the `pkm` package that Holotyp offers, or run #cmd[Update pkm Package].
