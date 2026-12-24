// Shared document configuration. Every note imports this file.
#import "/packages/pkm/lib.typ": setup

#let (
  note, anchor, note-link, note-ref, resource-link, citation, transclude, embed, note-info,
  note-list,
  due, priority, done,
  theme, appendix,
  info-box, tip-box, warning-box, important-box, proof-box, question-box,
) = setup(
  // Typst cannot recover from a missing file: use `--input pkm-manifest=off` without a manifest.
  manifest: if sys.inputs.at("pkm-manifest", default: "on") != "off" { json("/.pkm/manifest.json") },
  load: path => include path,
  base-url: sys.inputs.at("pkm-base-url", default: ""),
  // Links to notes open them in VSCode. To share a document without these links, use `--input pkm-note-url=`.
  note-url: sys.inputs.at("pkm-note-url", default: "vscode://aucejom.holotyp/note/"),
  // `none` keeps the color of the text.
  link-color: rgb("#1a5fb4"),
  // Fonts of the base, applied by `#show: theme`. Each one can be a list, by preference.
  fonts: (:
    // body: "Lato",
    // raw: "Fira Code",
    // math: "Lete Sans Math",
  ),
  // Language of the notes that use `theme`: "en" and "fr" are translated.
  lang: "en",
  // Author of the notes that do not declare one, displayed under the title: a name, a list of names or `none`.
  author: none,
  // Outline of every note: `true`, `false` or a number of levels. `theme.with(toc: ..)` changes it for a note.
  toc: false,
  // Types of notes to add or to change, for instance `recipe: (label: "Recipe", color: rgb("#5c6300"))`.
  types: (:),
  // Design applied by `#show: theme`: `auto` for that of Holotyp, or your own function
  // `(note, body) => ..`, imported above this call from a file of the base, such as `/themes/my-theme.typ`.
  theme: auto,
)
