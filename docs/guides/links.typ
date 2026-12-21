#import "/.calepin/calepin.typ" as calepin
#import "/_lib/ui.typ": *
#show: doc

#set document(title: [Links and relations])
#metadata((title: "Links and relations", description: "Refer to notes and sections, follow backlinks and declare relations.")) <website-metadata>

#calepin.setup(fenced-chunks: false)

#title()

#lead[References connect your notes without depending on file names. Relations add the reason for the connection.]

= Refer to a note

#table(
  columns: 2,
  table.header([Write], [To get]),
  [`#note-ref("<id>")`], [The title of the note, as a link],
  [`#note-ref("<id>", anchor: "<name>")`], [The title of the note and of the section],
  [`#note-link("<id>")[my text]`], [A link with your own text],
  [`#resource-link("/resources/plan.pdf")[the plan]`], [A link to another file of the base],
)

Type the opening quote to get the list of notes, then a part of the title or of an alias. You can also run #cmd[Copy Reference to Note] from the target, then paste.

= Refer to images and files <files>

Paths to files follow the rules of Typst, in `#image`, `#bibliography`, `#read`, data functions such as `#json`, and `#resource-link`:

- a path that starts with `/` starts from the root of the base, such as `/resources/plan.pdf`;
- any other path starts from the folder of the note, such as `images/fig.png` or `../shared/data.csv`.

You can therefore keep the files of a note next to it, and move the folder as a whole:

```
projects/
└── footbridge/
    ├── measurements.typ
    ├── images/
    │   └── setup.png        #image("images/setup.png")
    └── assets/
        └── references.bib   #bibliography("assets/references.bib")
```

Holotyp checks that these files exist, reports a path that leaves the base, opens the file on #keys("Ctrl")-click, and completes paths as you type: from the root after `/`, or else from the folder of the note. A note included in another document keeps its files: its paths still start from its own folder.

= Move between notes

- Hold #keys("Ctrl"), or #keys("Cmd") on macOS, and click on an identifier to open its target. #keys("F12") also works.
- The title of the target is displayed next to each identifier. It is not part of the file.
- In the preview, a click on a link opens the note in VSCode.

= Name sections and fragments

An _anchor_ gives a name to a part of a note. Before a heading, it names the whole section, with its subsections:

```typst
#anchor("half-power")
= Half-power method
```

With a block of content, it names this block, called a _fragment_:

```typst
#anchor("natural-frequency")[
  The natural angular frequency is $omega_0 = sqrt(k / m)$.
]
```

Names use lowercase letters, digits and hyphens, and are unique in the note. Place anchors at the top level of the file, not inside a list or a block. Do not change a name when you change the heading: references use it.

= See what refers to a note

The *Backlinks* view follows the active editor. It lists the relations, links and inclusions that come from other notes, with the sentence around each link.

= Declare relations

Relations are in the declaration of the note that is their subject:

```typc
  relations: (
    supports: ("6f1d2c3b-8a47-4e15-9b60-2c7d8e9f0a11",),
    derived-from: ("a2b3c4d5-6e7f-4081-92a3-b4c5d6e7f809",),
  ),
```

#table(
  columns: 2,
  table.header([Relation], [The note...]),
  [`supports`], [gives arguments or results in favor of the target],
  [`contradicts`], [gives arguments or results against the target],
  [`derived-from`], [follows from the target, or was written from it],
  [`extends`], [completes or generalizes the target],
  [`example-of`], [illustrates the target],
)

You can use other names, such as `replaces`. Declare a relation on one side only: the *Backlinks* view of the target shows it.

= When a reference is broken

If the target does not exist, the *Problems* panel reports it, and the compiled note displays a red frame in its place. The rest of the note compiles normally.

If two files have the same identifier, usually because one was copied, references to it are suspended until you fix it. Give the copy a new identifier, or delete it.
