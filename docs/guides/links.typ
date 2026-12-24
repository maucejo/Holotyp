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
- Hover over an identifier, or over the title next to it, to see a preview of the note: its type, status, tags and description, then its first lines. For a section or a fragment, the preview shows its own text. Equations appear as they are written in Typst, and changes appear once the note is saved.
- The title of the target is displayed next to each identifier. It is not part of the file.
- In the preview, a click on a link opens the note in VSCode.

= Find notes to link <suggestions>

Place the cursor where you want a reference, then run #cmd[Suggest Links...]. Holotyp lists up to ten notes that are not connected to the active one:

- first, those whose title or an alias is in its text;
- then, those that share its most distinctive words: frequent in the note, and rare in the base.

Each suggestion gives its reasons. Choose one to insert `#note-ref` at the cursor. If the cursor is not in the text, for example in the declaration, the reference is copied, ready to paste.

Archived and daily notes are not suggested. Everything is computed on your computer from the index, without any external service. Words are compared as they are written, apart from case, accents and the most common plurals: synonyms and translations are not recognized.

= Link the notes you mention <mentions>

When your text contains the title or an alias of another note, and the note does not refer to it yet, Holotyp puts a discreet mark of three dots under it. Place the cursor on it, press #keys("Ctrl+."), or #keys("Cmd+.") on macOS, and choose *Link to...*: the words become a link, and your text does not change.

```typst
The damping ratio is small.
The #note-link("0a1b2c3d-4e5f-4607-8819-2a3b4c5d6e7f")[damping ratio] is small.
```

- Only the first mention of each note is marked. Once the note is linked, the mark disappears.
- Case and accents do not matter, but the words must be the same: a plural is not recognized. Add it to the `aliases` of the note if you use it often.
- If several notes have the same title or alias, you choose which one to link.
- Headings, equations, code and links are ignored, as well as archived and daily notes.

These marks are not problems: they are not in the *Problems* panel. To hide them, turn off `holotyp.mentions.enabled` in the settings.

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

The *Backlinks* view follows the active editor. It lists the relations, links and inclusions that come from other notes, with the sentence around each link. It also lists the #link("sidebar.html#backlinks")[unlinked mentions] of the note in the others.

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
