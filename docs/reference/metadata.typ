#import "/.calepin/calepin.typ" as calepin
#import "/_lib/ui.typ": *
#show: doc

#set document(title: [Metadata])
#metadata((title: "Metadata", description: "Properties of the note declaration.")) <website-metadata>

#calepin.setup(fenced-chunks: false)

#title()

#lead[These properties are the arguments of `note`. Values are literals: strings, numbers, dates, arrays and dictionaries. The title can also be formatted content.]

= Properties

#table(
  columns: 4,
  table.header([Property], [Type], [Required], [Content]),
  [`schema-version`], [integer], [Yes], [Version of the format of the declaration: `1`. See #link(<schema-version>)[Schema version]],
  [`id`], [string], [Yes], [Unique identifier (UUID in lowercase)],
  [`title`], [string or content], [Yes], [Title of the note: `"Damping"`, or `[*Damping* ratio]` to format it. See #link("../guides/notes.html#formatted-title")[Format the title]],
  [`type`], [string], [Yes], [Lowercase letters, digits and hyphens],
  [`status`], [string], [Yes], [`draft`, `stable` or `archived`],
  [`created`], [date], [Yes], [Date of creation],
  [`modified`], [date], [No], [Date of the last revision, set by you],
  [`author`], [string or array], [No], [One or more names. By default, the author given in `pkm.typ`],
  [`tags`], [array], [No], [Subjects],
  [`aliases`], [array], [No], [Other names of the note],
  [`description`], [string], [No], [Summary, displayed as the abstract],
  [`projects`], [array], [No], [Identifiers of the #link("../guides/projects.html")[projects] the note belongs to],
  [`relations`], [dictionary], [No], [Identifiers of other notes, by type of relation],
  [`extra`], [dictionary], [No], [Your own properties],
)

= Schema version <schema-version>

`schema-version` gives the version of the format in which the declaration is written: the list of properties, their types and their meaning. It is not a version of your note, and does not change when you edit it. It lets the format evolve without breaking the notes you have already written.

- The current version is `1`. #cmd[Create Note] and the templates write it for you: you never have to change it.
- The version only increases when the format changes in an incompatible way: a property removed or renamed, a new required property, or a value whose type or meaning changes. A new optional property keeps the same version.
- When the version increases, Holotyp still reads notes written with the earlier versions. Your files are never rewritten without your request.
- A note written for a newer version than your extension knows, such as a note shared by someone who uses a more recent Holotyp, is still indexed. Holotyp reads the properties it knows, ignores the others without reporting them as unknown, and warns with #link("diagnostics.html")[PKM108]: update the extension.

Without `schema-version`, Holotyp reports a missing required property (PKM201), as for the other required properties.

= Complete example

```typst
#note(
  schema-version: 1,
  id: "a2b3c4d5-6e7f-4081-92a3-b4c5d6e7f809",
  title: "Damping ratio",
  type: "concept",
  status: "stable",
  created: datetime(year: 2026, month: 12, day: 15),
  modified: datetime(year: 2026, month: 12, day: 18),
  author: ("Jane Doe", "John Smith"),
  tags: ("vibration", "identification"),
  aliases: ("critical damping ratio",),
  description: "Definition and estimation of the damping ratio.",
  projects: ("d4e5f6a7-1b2c-4d3e-8f90-a1b2c3d4e5f6",),
  relations: (
    extends: ("6f1d2c3b-8a47-4e15-9b60-2c7d8e9f0a11",),
  ),
  extra: (reviewed: true),
)
```

= Rules

- The declaration is unique, at the top level of the file. Only comments and imports may precede it.
- A list with one item needs a comma: `("vibration",)`.
- A relation has at least one target, which is another note.
- The word count, the backlinks and the date of the last change of the file are computed by Holotyp: do not write them.

The #link("https://github.com/maucejo/Holotyp/blob/main/internal_docs/document-specification.md")[document format specification] gives the exact syntax.
