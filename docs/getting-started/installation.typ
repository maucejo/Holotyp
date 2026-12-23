#import "/.calepin/calepin.typ" as calepin
#import "/_lib/ui.typ": *
#show: doc

#set document(title: [Installation])
#metadata((title: "Installation", description: "Install Holotyp in VSCode, and the optional tools for preview and export.")) <website-metadata>

#calepin.setup(fenced-chunks: false)

#title()

#lead[Holotyp is a VSCode extension. It needs no account, no server and no database: everything happens in a folder of your computer.]

= Requirements

#table(
  columns: 3,
  table.header([Tool], [Version], [Needed for]),
  [#link("https://code.visualstudio.com")[VSCode]], [1.103 or later], [Running the extension],
  [#link("https://marketplace.visualstudio.com/items?itemName=myriad-dreamin.tinymist")[Tinymist Typst]], [Any recent version], [Previewing notes and exporting them to PDF. Optional],
  [#link("https://github.com/typst/typst")[`typst` command]], [0.15 or later], [Exporting without Tinymist, and compiling outside VSCode. Optional],
)

We recommend Tinymist: it also gives syntax highlighting, completion and error messages for Typst itself.

= Install the extension

Holotyp is not on the VSCode Marketplace yet. Build the extension file from the source code, which requires #link("https://nodejs.org")[Node.js] 22.17 or later:

```sh
git clone https://github.com/maucejo/Holotyp.git
cd Holotyp
npm install
npm run package
```

The last command creates `holotyp-0.3.1.vsix`. To install it:

+ Open the Command Palette with #keys("Ctrl", "Shift", "P"), or #keys("Cmd", "Shift", "P") on macOS.
+ Run *Extensions: Install from VSIX...* and choose the file.
+ Reload the window if VSCode suggests it.

= Trust the folder

Holotyp reads the files of your base and runs a compiler, so it is only active in a #link("https://code.visualstudio.com/docs/editor/workspace-trust")[trusted workspace]. When VSCode asks whether you trust the authors of the folder, accept for your own base.

= First compilation

The appearance of notes relies on one Typst package, #link("https://typst.app/universe/package/equate")[`equate`], which numbers equations. Typst downloads it the first time you compile a note. After that, notes compile offline.

Next: #link("quick-start.html")[create your base in five minutes].
