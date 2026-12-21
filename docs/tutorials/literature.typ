#import "/.calepin/calepin.typ" as calepin
#import "/_lib/ui.typ": *
#show: doc

#set document(title: [Review the literature])
#metadata((title: "Review the literature", description: "A tutorial: from a .bib file to connected reading notes.")) <website-metadata>

#calepin.setup(fenced-chunks: false)

#title()

#overview(
  goal: [cite the entries of a `.bib` file, and keep a reading note for each important reference],
  time: [about 15 minutes],
  before: [follow #link("first-base.html")[the first tutorial]],
)

= Add your references

Create a folder `bibliography` at the root of the base, with a file `references.bib`. Any BibTeX file works, including one exported by a reference manager:

```bibtex
@book{ewins2000,
  author    = {Ewins, D. J.},
  title     = {Modal Testing: Theory, Practice and Application},
  edition   = {2},
  publisher = {Research Studies Press},
  year      = {2000},
}
```

Holotyp indexes every `.bib` file of this folder, as well as the Hayagriva files (`.yml`, `.yaml`), the YAML format of Typst. The #link("../guides/bibliography.html")[Bibliography guide] shows an example.

= Open a reading note

+ Run #cmd[Open or Create Reading Note...].
+ Search the reference by title, author, year or key, and choose it.

Holotyp creates a note of type `literature` that has the title of the reference, cites it and displays the bibliography. If the note already exists, the same command opens it.

= Write what you keep

Summarize the reference in your own words, and link it to what it brings to your notes. The citation and the bibliography are already there:

```typst
#citation("ewins2000") is the reference on modal testing. The half-power
method is summarized in #note-ref("a2b3c4d5-6e7f-4081-92a3-b4c5d6e7f809",
anchor: "half-power").

- [ ] Read the chapter on modal parameter extraction #due("2027-01-10")

#bibliography("/bibliography/references.bib")
```

#shot("/assets/examples/reading-note.png", class: "ht-page", alt: "Compiled reading note, with a citation, a task and the bibliography")

= Record what the reference supports

In the declaration of the reading note, say which of your ideas it supports:

```typc
  relations: (
    supports: ("a2b3c4d5-6e7f-4081-92a3-b4c5d6e7f809",),
  ),
```

As your review grows, the graph shows which ideas rest on several sources, and which ones are contradicted. Run #cmd[Show Graph Around Note] on _Damping ratio_ to see it.

= Cite in any note

In another note, type `#citation("`: the list suggests your references by key, author, year or title. Typst needs to know where the entries are, so add the bibliography at the end of the document:

```typst
#bibliography("/bibliography/references.bib")
```

#calepin.elements.callout(kind: "tip")[
  When a composite document includes a note, the bibliography of the note is left out. Only the one of the document is displayed.
]
