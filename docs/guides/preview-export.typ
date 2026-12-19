#import "/.calepin/calepin.typ" as calepin
#import "/_lib/ui.typ": *
#show: doc

#set document(title: [Preview and export])
#metadata((title: "Preview and export", description: "See the compiled notes, export them to PDF and compile outside VSCode.")) <website-metadata>

#calepin.setup(fenced-chunks: false)

#title()

#lead[Notes are Typst documents. Preview them while you write, export them to PDF, or compile them without VSCode.]

= Preview

Run #cmd[Preview Note], or click on the preview icon next to a note in the *Notes* view. The preview comes from the Tinymist extension and is updated as you type. A click on a link to a note opens this note in VSCode.

= Export to PDF

Run #cmd[Export Note to PDF...]. Holotyp asks what to do with the links to your notes:

- *Remove the links to notes* to share the document. Their text remains.
- *Keep the links to notes* for personal use. They open the notes in VSCode, on a computer where the base is open.

Holotyp uses the compiler of Tinymist, or the `typst` command if Tinymist is not installed. The fonts set in Tinymist (`tinymist.fontPaths`) are taken into account.

= Compile without VSCode

A base is self-contained. Compile any note from its root folder:

```sh
typst compile --root . publications/vibration-report.typ
```

The titles of references and the location of the notes to include come from `.pkm/manifest.json`, which Holotyp keeps up to date. Three options are useful:

#table(
  columns: 2,
  table.header([Option], [Effect]),
  [`--input pkm-note-url=`], [Removes the links that open notes in VSCode],
  [`--input pkm-manifest=off`], [Compiles without the manifest. References and inclusions are displayed as unresolved],
  [`--input pkm-base-url=<address>`], [Adds an address before links to the files of the base],
)
