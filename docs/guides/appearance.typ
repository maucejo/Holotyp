#import "/.calepin/calepin.typ" as calepin
#import "/_lib/ui.typ": *
#show: doc

#set document(title: [Appearance])
#metadata((title: "Appearance", description: "Change fonts, language, colors and layout of the notes, or replace the theme with your own.")) <website-metadata>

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
- `theme` replaces the design of Holotyp with your own: see #link(<own-theme>)[Use your own theme].

= Colors of the types

Each type of note has its own color, used for the title, the headings, the tags and the abstract. All of them are dark enough to be read on white, and on the light background of tags: their contrast is at least 5:1, above the 4.5:1 that the WCAG accessibility guidelines require for text.

#table(
  columns: 3,
  table.header([Type], [Name in the notes], [Color]),
  [`concept`], [Concept], [#el("span", class: "ht-swatch", attrs: (style: "background: #3949ab"))[]`#3949ab`],
  [`literature`], [Reading note], [#el("span", class: "ht-swatch", attrs: (style: "background: #00695c"))[]`#00695c`],
  [`capture`], [Capture], [#el("span", class: "ht-swatch", attrs: (style: "background: #9a4a00"))[]`#9a4a00`],
  [`daily`], [Daily note], [#el("span", class: "ht-swatch", attrs: (style: "background: #2e6b1f"))[]`#2e6b1f`],
  [`project`], [Project], [#el("span", class: "ht-swatch", attrs: (style: "background: #455a64"))[]`#455a64`],
  [`composite`], [Synthesis], [#el("span", class: "ht-swatch", attrs: (style: "background: #7b1fa2"))[]`#7b1fa2`],
  [`research`], [Research note], [#el("span", class: "ht-swatch", attrs: (style: "background: #a3164f"))[]`#a3164f`],
  [`technical`], [Technical note], [#el("span", class: "ht-swatch", attrs: (style: "background: #00687f"))[]`#00687f`],
  [`method`], [Method note], [#el("span", class: "ht-swatch", attrs: (style: "background: #6d4c41"))[]`#6d4c41`],
  [`teaching`], [Teaching], [#el("span", class: "ht-swatch", attrs: (style: "background: #1557b0"))[]`#1557b0`],
  [`collaboration`], [Collaboration], [#el("span", class: "ht-swatch", attrs: (style: "background: #5c6300"))[]`#5c6300`],
  [Other types], [Name of the type, capitalized], [#el("span", class: "ht-swatch", attrs: (style: "background: #616161"))[]`#616161`],
)

To change a color, give it in `types`, such as `concept: (color: rgb("#1b5e20"))`. Choose a dark color: headings use a slightly lighter version of it.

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

= Use your own theme <own-theme>

To give every note a design of your own, write a function in a file of the base, then name it in `pkm.typ`. Notes do not change: they keep `#show: theme`, which now applies your design.

```typst
// /themes/my-theme.typ
#let my-theme(note, body) = {
  set page(margin: 2.5cm, numbering: "1")
  set text(font: "Lato", size: 11pt)
  set heading(numbering: "1.1")
  show heading: set text(fill: note.type.primary)

  align(center, text(1.6em, weight: "bold", note.meta.at("title", default: "")))
  if note.abstract != none { block(inset: 1em, emph(note.abstract)) }
  if note.toc != none { outline(depth: note.toc) }
  body
}
```

```typc
// /pkm.typ, above `#let (..) = setup(`
#import "/themes/my-theme.typ": my-theme

// in the arguments of `setup`
  theme: my-theme,
```

The function receives the content of the note, `body`, and a dictionary `note`:

#table(
  columns: 2,
  table.header([Field], [Content]),
  [`note.meta`], [Metadata of the note: `title`, `type`, `tags`, `created`... An empty dictionary in a document without `note`],
  [`note.type`], [`name`, `label` (name displayed), `primary` and `secondary` (colors) of the type],
  [`note.author`], [Authors, as a list of names: that of the note, of `theme.with(author: ..)`, or of the base],
  [`note.abstract`], [Abstract: the `description` of the note, or the one given to `theme.with`, or `none`],
  [`note.toc`], [Number of levels of the outline, or `none`],
  [`note.html`], [`true` when the note is exported to HTML],
  [`note.options`], [Every option of `theme.with(..)`, including your own, and the settings of the base],
)

Your options are passed as they are: with `#show: theme.with(cover: true)`, your theme reads `note.options.at("cover", default: false)`.

To keep the design of Holotyp and only change some rules, call it at the end of your function:

```typst
#import "/packages/pkm/lib.typ": default-theme

#let my-theme(note, body) = {
  set text(size: 10pt)
  show heading: set text(style: "italic")
  default-theme(note, body)
}
```

Inclusions ignore the theme, yours as much as that of Holotyp: an included section takes the appearance of the document that includes it. Boxes and task details keep their appearance in every theme. Set `theme: auto` to come back to the design of Holotyp.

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
