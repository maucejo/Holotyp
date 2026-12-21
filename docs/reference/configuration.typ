#import "/.calepin/calepin.typ" as calepin
#import "/_lib/ui.typ": *
#show: doc

#set document(title: [Files and configuration])
#metadata((title: "Files and configuration", description: "Organization of a base and settings of pkm.typ.")) <website-metadata>

#calepin.setup(fenced-chunks: false)

#title()

= Organization of a base

```text
my-base/
├── pkm.typ         Shared configuration, imported by every note
├── notes/          Concepts and reading notes
├── inbox/          Ideas to process
├── daily/          Daily notes
├── projects/       Projects
├── publications/   Composite documents
├── bibliography/   Shared .bib and .yml files
├── resources/      Images, PDF files and other documents
├── templates/      Models of notes
├── packages/pkm/   Typst package, updated by Holotyp
└── .pkm/           Index, manifest and backups
```

Folders are created when they are needed. Only these have a fixed role: `pkm.typ`, `templates/`, `packages/pkm/` and `.pkm/`. Bibliography files and images can be in any folder, such as next to the notes that use them.

A `.typ` file without a declaration is not a note. Holotyp ignores it, apart from a message for information.

= Settings of `pkm.typ`

#table(
  columns: 3,
  table.header([Setting], [Default], [Role]),
  [`fonts`], [Those of Typst], [Fonts `body`, `raw` and `math`: a name or a list],
  [`lang`], [`"en"`], [Language of the words displayed in notes. `"en"`, `"fr"`, `"de"`, `"es"`, `"it"`, `"pt"`, `"zh"` or `"ru"`; the language of VSCode if it is one of them when you create the base],
  [`author`], [`none`], [Author of the notes that do not declare one],
  [`toc`], [`false`], [Outline in every note: `true`, `false` or a number of levels],
  [`types`], [`(:)`], [Types of notes to add or to change],
  [`theme`], [`auto`], [Design applied by `#show: theme`: `auto` for that of Holotyp, or #link("../guides/appearance.html#own-theme")[your own function]],
  [`link-color`], [Blue], [Color of links. `none` keeps that of the text],
  [`note-url`], [Opens VSCode], [Address of the links to notes, followed by their identifier],
  [`base-url`], [`""`], [Address added before links to files],
)

The lines `manifest` and `load` connect the package to your base: keep them as they are.

= Use an editor derived from VSCode

The links of compiled notes start with `vscode://`. An editor derived from VSCode may use another scheme. Replace it in the `note-url` setting.
