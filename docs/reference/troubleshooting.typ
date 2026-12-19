#import "/.calepin/calepin.typ" as calepin
#import "/_lib/ui.typ": *
#show: doc

#set document(title: [Troubleshooting])
#metadata((title: "Troubleshooting", description: "Solutions to common problems.")) <website-metadata>

#calepin.setup(fenced-chunks: false)

#title()

= The Holotyp commands do nothing, or the views are empty

- Check that the folder is trusted: run *Workspaces: Manage Workspace Trust*.
- Check that the folder you opened is the root of the base, the one that contains `pkm.typ`.
- Run #cmd[Rebuild Index].

= Completion does not suggest my notes

Suggestions appear between the quotes of functions such as `note-ref`. If the list is closed, open it again with #keys("Ctrl", "Space"). A new note is suggested once it has a valid identifier.

= The preview does not open

Install the #link("https://marketplace.visualstudio.com/items?itemName=myriad-dreamin.tinymist")[Tinymist Typst] extension. If it is installed, check that it is enabled and that its `tinymist.previewFeature` setting allows the preview.

= The first compilation fails

Typst downloads the `equate` package the first time, so you need an Internet connection. To work without it, remove `#show: theme` from the note.

= Compilation fails outside VSCode

- "file not found" for `pkm.typ`: give the root of the base, as in `typst compile --root . notes/resonance.typ`.
- "file not found" for `manifest.json`: open the base in VSCode to generate it, or add `--input pkm-manifest=off`.

= A red frame appears in the compiled note

It replaces a reference or an inclusion that cannot be resolved. The *Problems* panel of VSCode gives the cause, described in #link("diagnostics.html")[Diagnostics].

= A citation is displayed as a red frame

The document has no bibliography. Add `#bibliography("/bibliography/references.bib")` at its end.

= Report a problem

Open an issue on #link("https://github.com/maucejo/Holotyp/issues")[GitHub], with the version of Holotyp, the version of VSCode and, if possible, a short note that reproduces the problem.
