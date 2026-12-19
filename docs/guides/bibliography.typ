#import "/.calepin/calepin.typ" as calepin
#import "/_lib/ui.typ": *
#show: doc

#set document(title: [Bibliography])
#metadata((title: "Bibliography", description: "Cite BibTeX entries and keep reading notes.")) <website-metadata>

#calepin.setup(fenced-chunks: false)

#title()

#lead[Holotyp reads the `.bib` files of your base to complete citations, and to connect each reference to what you have written about it.]

= Add references

Put one or more `.bib` files in the `bibliography/` folder, at the root of the base. They are indexed when they change, so a reference manager can export its library directly to this folder.

= Cite

Type `#citation("` and search by key, author, year or title. The document needs a bibliography, usually at its end:

```typst
See #citation("ewins2000").

#bibliography("/bibliography/references.bib")
```

Use the native options of Typst to choose a style, such as `#bibliography("/bibliography/references.bib", style: "apa")`.

#calepin.elements.callout(kind: "note")[
  The native syntax `@ewins2000` also works in Typst, but Holotyp does not index it: it looks the same as a reference to a label. Use `citation` if you want Holotyp to count the citation and to check its key.
]

= Keep reading notes

Run #cmd[Open or Create Reading Note...]. Each reference of the list shows whether it already has a reading note, and how many notes cite it.

A reading note is a note of type `literature` with the title of the reference. If you change its title, Holotyp no longer recognizes it as the note of this reference.

= If a key is not found

The *Problems* panel reports a citation whose key is not in any `.bib` file of `bibliography/`. Check the spelling, and that the file is in this folder.
