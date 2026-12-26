#import "/.calepin/calepin.typ" as calepin
#import "/_lib/ui.typ": *
#show: doc

#set document(title: [Composite documents])
#metadata((title: "Composite documents", description: "Include notes, sections and fragments in a report or an article.")) <website-metadata>

#calepin.setup(fenced-chunks: false)

#title()

#lead[A composite document is assembled from your notes. The content stays in the notes, and the document chooses the order and the presentation.]

= Include content

Place the cursor in the document and run #cmd[Include a Note in Document...]. Choose a note, then the whole note or one of its parts, then how to insert it:

#table(
  columns: 3,
  table.header([Choice], [Function], [Result]),
  [Integrate into the document], [`transclude`], [The content continues the text. Headings follow the numbering and the outline],
  [Present as an excerpt], [`embed`], [The content is set apart, with a link to its source],
)

You can also write the calls yourself:

```typst
#transclude("a2b3c4d5-6e7f-4081-92a3-b4c5d6e7f809")
#transclude("a2b3c4d5-6e7f-4081-92a3-b4c5d6e7f809", anchor: "half-power", offset: 1)
#embed("6f1d2c3b-8a47-4e15-9b60-2c7d8e9f0a11", anchor: "natural-frequency")
```

`offset` is added to the level of the included headings: with `offset: 1`, a heading `=` of the note becomes a heading `==` in the document.

= What is included

- *Whole note*: everything except the declaration, its header and its bibliography.
- *Section*: from its heading to the next heading of the same level, or of a higher one.
- *Fragment*: the content of its block.

The presentation of the note is left out. An included section looks like the rest of the document.

= Write notes that are easy to include

- Do not write `#set` or `#show` rules at the top level of a note, apart from `#show: theme`. Holotyp warns you about them.
- If you use Typst labels such as `<definition>`, give them a prefix that is specific to the note. Two notes with the same label conflict in a common document.
- Prefer short sections on one subject: they are easier to reuse.

= Cite references

`citation` needs a bibliography in the document, even if the citation comes from an included note:

```typst
#bibliography("/bibliography/references.bib")
```

= Follow dependencies

The *Dependencies* view shows what the active document includes, level by level, and the documents that include it. Look at it before you change or delete a note that others use.

A note cannot include itself, directly or through other notes. Holotyp does not suggest the notes that would create such a cycle, and reports one that you write by hand.

= Know what has changed since you read it <review>

A report keeps changing with its notes. When you have read it through, open it and run #cmd[Mark as Reviewed], also a button of the *Dependencies* view. Holotyp then remembers the state of everything that the document includes, directly or not.

If an included part changes later:

- the dashboard lists the document in *To review*, under *Documents to read again*;
- the *Dependencies* view marks the parts that are _changed_ or _added since the review_, and unfolds the notes that lead to them.

Read these parts again, then run #cmd[Mark as Reviewed] once more. A document that you have never marked is not followed.

== What counts as a change

Only the section or the fragment included is compared, not the rest of its note. Comments, spaces, tags and the other properties of the note do not count. An image or a data file read by the part, as with `#image("..")` or `#csv("..")`, does.

The following changes are not detected:

- the text of the document itself, and the inclusions that you remove from it;
- the bibliography, `pkm.typ`, and the functions defined or imported outside the included part;
- the titles displayed by `#note-ref` and `#note-list`.

== Compare with the version you read

If your base uses Git, commit your notes _before_ you mark the document. In the *Dependencies* view, point at a changed part and click the comparison button: VSCode shows the note as you read it next to its current text. If only an image has changed, the two texts are the same.

Without Git, or if some of the files were not committed, changes are still reported, but there is nothing to compare with.

#calepin.elements.callout(kind: "note", title: [Where reviews are stored])[
  Reviews are in `.pkm/reviews.json`. #link("maintenance.html")[Version it] with your notes to find them on your other computers. If you lose it, your notes are intact: you only have to mark your documents again.
]
