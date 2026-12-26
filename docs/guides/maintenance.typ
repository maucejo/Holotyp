#import "/.calepin/calepin.typ" as calepin
#import "/_lib/ui.typ": *
#show: doc

#set document(title: [Maintain a base])
#metadata((title: "Maintain a base", description: "Synchronize, back up, update and repair a knowledge base.")) <website-metadata>

#calepin.setup(fenced-chunks: false)

#title()

#lead[A base is an ordinary folder. Back it up, share it and version it with the tools you already use.]

= Use Git

Every file of the base can be versioned. Holotyp creates `.pkm/.gitignore`, which leaves out the index, since it is rebuilt on each computer. The manifest, `.pkm/manifest.json`, can be versioned: documents then compile without Holotyp, for instance in continuous integration.

Version `.pkm/reviews.json` too, if it exists: it contains the #link("composite-documents.html#review")[reviews of your composite documents], which cannot be computed again. If two computers have changed it and Git reports a conflict, Holotyp ignores the file until you resolve it.

= Change computer

Copy or clone the folder, open it in VSCode and trust it. The index is built in the background the first time.

= Update the `pkm` package

Each base contains its own copy of the Typst package, so that an old base still compiles the same way. When a new version of the extension brings a newer package, Holotyp offers to update it. You can also run #cmd[Update pkm Package] at any time. The update:

+ saves the current files in `.pkm/backup/`;
+ replaces `packages/pkm/`;
+ adds the missing functions and settings to `pkm.typ`, and keeps yours.

Your notes and your templates are not modified.

#calepin.elements.callout(kind: "warning")[
  Do not edit the files of `packages/pkm/`: the next update replaces them. Use `pkm.typ` for your settings.
]

= Rebuild the index

The index follows your changes, including those made outside VSCode. If a view looks wrong, run #cmd[Rebuild Index]. Nothing is lost, since the index only contains data read from your files.

= Work with several bases

Open several bases as folders of the same VSCode window. The views list them separately, and commands ask which base to use.

= Stop using Holotyp

Uninstall the extension, and that is all. Your notes are still Typst files that #link("preview-export.html")[compile from the command line]. You can delete `.pkm/index.sqlite` and `.pkm/reviews.json`, but keep `pkm.typ`, `packages/` and `.pkm/manifest.json`, which the notes need.
