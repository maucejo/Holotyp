#import "/.calepin/calepin.typ" as calepin
#import "/_lib/ui.typ": *
#show: doc

#set document(title: [Quick start])
#metadata((title: "Quick start", description: "Create a knowledge base, write two notes and link them.")) <website-metadata>

#calepin.setup(fenced-chunks: false)

#title()

#lead[Create a knowledge base, write two notes and link them. This takes about five minutes.]

= Create the base

+ In VSCode, open a folder, empty or not.
+ Open the Command Palette and run #cmd[Initialize Knowledge Base].

Holotyp adds what a base needs and leaves your existing files as they are:

```text
my-base/
├── pkm.typ         Shared configuration of your notes
├── packages/pkm/   Typst package that gives notes their functions and design
├── templates/      Models of notes
└── .pkm/           Index, rebuilt from your files at any time
```

A Holotyp icon appears in the Activity Bar. It opens the *Notes*, *Tasks*, *Backlinks*, *Dependencies* and *Citations* views, described in #link("../guides/sidebar.html")[The Holotyp side bar].

= Write a note

+ Run #cmd[Create Note].
+ Choose the type `concept`, then enter the title _Resonance_.
+ Write below the last line of the file:

```typst
= Definition

A structure resonates when it is excited near one of its natural frequencies.
```

The top of the file is the _declaration_ of the note. Holotyp has filled in its identifier, its title and its date:

```typst
#note(
  schema-version: 1,
  id: "6f1d2c3b-8a47-4e15-9b60-2c7d8e9f0a11",
  title: "Resonance",
  type: "concept",
  status: "draft",
  created: datetime(year: 2026, month: 12, day: 14),
  tags: (),
)
```

Save the file. To see the result, run #cmd[Preview Note], which requires Tinymist.

= Link a second note

+ Create another `concept`, titled _Damping ratio_.
+ In its text, type `#note-ref("`. A list of notes appears.
+ Choose _Resonance_. Holotyp inserts its identifier, and displays the title next to it.
+ Save the file.

To follow a reference, hold #keys("Ctrl"), or #keys("Cmd") on macOS, and click on the identifier. #keys("F12") does the same. To see its first lines without opening it, hover over the identifier.

Now open _Resonance_ again: the *Backlinks* view lists _Damping ratio_, with the sentence that mentions it.

= See the graph

Run #cmd[Show Graph]. Your two notes are connected. Click on one of them to open it.

= Where to go next

#cards(columns: 2,
  card([Core concepts], href: "concepts.html", icon: "layers", tone: "cyan")[The few ideas on which everything else relies.],
  card([Build your first base], href: "../tutorials/first-base.html", icon: "rocket", tone: "blue")[A longer tutorial, with anchors, relations and the graph.],
)
