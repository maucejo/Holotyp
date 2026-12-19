#import "/.calepin/calepin.typ" as calepin
#import "/_lib/ui.typ": *
#show: doc

#set document(title: [Metadata])
#metadata((title: "Metadata", description: "Properties of the note declaration.")) <website-metadata>

#calepin.setup(fenced-chunks: false)

#title()

#lead[These properties are the arguments of `note`. Values are literals: strings, numbers, dates, arrays and dictionaries.]

= Properties

#table(
  columns: 4,
  table.header([Property], [Type], [Required], [Content]),
  [`schema-version`], [integer], [Yes], [`1`],
  [`id`], [string], [Yes], [Unique identifier (UUID in lowercase)],
  [`title`], [string], [Yes], [Title of the note],
  [`type`], [string], [Yes], [Lowercase letters, digits and hyphens],
  [`status`], [string], [Yes], [`draft`, `stable` or `archived`],
  [`created`], [date], [Yes], [Date of creation],
  [`modified`], [date], [No], [Date of the last revision, set by you],
  [`author`], [string or array], [No], [One or more names. By default, the author given in `pkm.typ`],
  [`tags`], [array], [No], [Subjects],
  [`aliases`], [array], [No], [Other names of the note],
  [`description`], [string], [No], [Summary, displayed as the abstract],
  [`projects`], [array], [No], [Identifiers of `project` notes],
  [`relations`], [dictionary], [No], [Identifiers of other notes, by type of relation],
  [`extra`], [dictionary], [No], [Your own properties],
)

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
