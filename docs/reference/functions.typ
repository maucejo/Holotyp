#import "/.calepin/calepin.typ" as calepin
#import "/_lib/ui.typ": *
#show: doc

#set document(title: [Typst functions])
#metadata((title: "Typst functions", description: "Functions that pkm.typ gives to your notes.")) <website-metadata>

#calepin.setup(fenced-chunks: false)

#title()

#lead[Your notes get these functions with `#import "/pkm.typ": *`.]

= Structure

#table(
  columns: 2,
  table.header([Function], [Role]),
  [`note(..)`], [Declares the note. See #link("metadata.html")[Metadata]],
  [`anchor("name")`], [Names the section that follows],
  [`anchor("name")[..]`], [Names a fragment],
  [`anchor("name", uid: "<uuid>")[..]`], [The same, with an identifier that remains valid if the fragment moves to another note],
)

= References

#table(
  columns: 2,
  table.header([Function], [Role]),
  [`note-ref("<id>", anchor: "name")`], [Reference with the title of the target],
  [`note-link("<id>", anchor: "name")[text]`], [Link with your own text],
  [`resource-link("path")[text]`], [Link to a file of the base: from the root with `/`, or else from the folder of the note],
  [`citation("key")`], [Citation of a bibliography entry],
  [`citation("key", supplement: [p. 12])`], [The same, with the page or the section cited],
  [`note-info("<id>", fields: ("type", "status"))`], [Title of a note and some of its properties],
  [`note-list(project: "<id>", tag: "a", type: "concept", status: "draft")`], [#link("../guides/note-lists.html")[List of the notes] that match every filter. Options: `sort`, `limit` and `fields`],
)

`anchor` and the text between brackets are optional.

= Inclusions

#table(
  columns: 2,
  table.header([Function], [Role]),
  [`transclude("<id>", anchor: "name", offset: 1)`], [Integrates a note, a section or a fragment],
  [`embed("<id>", anchor: "name")`], [Presents it as an excerpt, with a link to its source],
)

= Tasks

#table(
  columns: 2,
  table.header([Function], [Role]),
  [`due("2027-01-15")`], [Due date],
  [`priority("high")`], [Priority: `"high"`, `"normal"` or `"low"`],
  [`done("2026-12-18")`], [Date of completion],
)

= Presentation

#table(
  columns: 2,
  table.header([Function], [Role]),
  [`#show: theme`], [Applies the design of the base: that of Holotyp, or the one named in `pkm.typ`],
  [`#show: theme.with(..)`], [The same, with #link("../guides/appearance.html")[options]],
  [`#show: appendix`], [Starts the appendices],
  [`info-box`, `tip-box`, `warning-box`, `important-box`, `proof-box`, `question-box`], [Boxes, with an optional `title`],
)

= Write literal values

Holotyp reads your notes without running them. It can only index a reference whose identifier, anchor, path or key is written as a string. This works:

```typst
#note-ref("6f1d2c3b-8a47-4e15-9b60-2c7d8e9f0a11")
```

This compiles, but is not indexed, and Holotyp warns you:

```typst
#let target = "6f1d2c3b-8a47-4e15-9b60-2c7d8e9f0a11"
#note-ref(target)
```
