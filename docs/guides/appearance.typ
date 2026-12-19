#import "/.calepin/calepin.typ" as calepin
#import "/_lib/ui.typ": *
#show: doc

#set document(title: [Appearance])
#metadata((title: "Appearance", description: "Change fonts, language, colors and layout of the notes.")) <website-metadata>

#calepin.setup(fenced-chunks: false)

#title()

#lead[The line `#show: theme` gives notes their design. Adjust it for the whole base in `pkm.typ`, or for one document.]

= What the theme does

It displays a header with the title, author, dates and tags, an optional abstract and outline, numbered headings and equations, and a color that depends on the type of the note. Remove the line to get a plain Typst document, with your own rules if the document is a `composite`.

= Settings of the base

Open `pkm.typ`, at the root of the base. Each setting has a comment:

```typc
  fonts: (
    body: "Lato",
    raw: ("Fira Code", "DejaVu Sans Mono"),
    math: "Lete Sans Math",
  ),
  lang: "en",
  author: "Jane Doe",
  toc: false,
  link-color: rgb("#1a5fb4"),
  types: (
    experiment: (label: "Experiment", color: olive),
  ),
```

- A font can be a list, by order of preference. The fonts must be installed on your computer.
- `lang` sets the language of the words displayed in notes. English and French are translated.
- `types` adds types of notes, or changes the name and the color of the existing ones.

= Settings of a document

```typst
#show: theme.with(
  abstract: [What this document is about, in a few lines.],
  toc: 3,
  page: (margin: 2cm),
)
```

#table(
  columns: 2,
  table.header([Option], [Effect]),
  [`abstract`], [Text displayed below the header. By default, the `description` of the note],
  [`toc`], [`true` for an outline with two levels, or a number of levels],
  [`numbering`], [Numbering of headings. `"1.1."` by default],
  [`page`], [Page settings, such as margins or paper size],
  [`author`, `lang`, `types`], [Replace the settings of the base],
)

#calepin.elements.callout(kind: "warning")[
  Use the `page` option rather than `#set page(..)` after the theme. As the header is already displayed, such a rule would start a new page.
]

= Boxes

Six boxes are available, with an optional title:

```typst
#info-box[A useful detail.]
#tip-box(title: [In practice])[A piece of advice.]
#warning-box[A risk.]
#important-box[A key point.]
#proof-box[The steps of a proof.]
#question-box[What remains to be understood.]
```

= Equations and appendices

- To remove a number, add the label `<nonum-eq>` after an equation, or `<nonum-sec>` after a heading.
- `#show: appendix` numbers the headings that follow with letters, and their equations and figures `A.1`, `A.2`...
