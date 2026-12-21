#import "/.calepin/calepin.typ" as calepin
#import "/_lib/ui.typ": *
#show: doc

#set document(title: [Bibliography])
#metadata((title: "Bibliography", description: "Cite BibTeX or Hayagriva entries and keep reading notes.")) <website-metadata>

#calepin.setup(fenced-chunks: false)

#title()

#lead[Holotyp reads the bibliography files of your base to complete citations, and to connect each reference to what you have written about it.]

= Add references

Holotyp reads every bibliography file of the base, in the two formats of Typst:

- *BibTeX*, in `.bib` files.
- *Hayagriva*, the YAML format of Typst, in `.yml` or `.yaml` files.

Put them where it suits you: in a `bibliography/` folder at the root for the references you share between notes, or next to the notes of a project, such as `projects/footbridge/assets/references.bib`. You can mix both formats in the same base. Files are indexed when they change, so a reference manager can export its library directly to the base.

A YAML file that is not a bibliography, such as data, is ignored: an entry needs at least one of the fields `type`, `title`, `author`, `editor`, `date` or `parent`.

A Hayagriva file lists the entries by key:

```yaml
ebbinghaus1885:
  type: book
  title: "Memory: A Contribution to Experimental Psychology"
  author: Ebbinghaus, Hermann
  date: 1885
```

Holotyp reads the key, the title, the authors (or else the editors) and the year of each entry. For an entry without authors or date, such as a chapter, it takes those of its `parent`. The #link("https://github.com/typst/hayagriva/blob/main/docs/file-format.md")[Hayagriva documentation] describes every field.

= Cite

Type `#citation("` and search by key, author, year or title. The document needs a bibliography, usually at its end:

```typst
See #citation("ewins2000").

#bibliography("/bibliography/references.bib")
```

The path follows the #link("links.html#files")[rules of Typst]: from the root if it starts with `/`, or else from the folder of the note, such as `#bibliography("assets/references.bib")`. With a Hayagriva file, write `#bibliography("/bibliography/references.yml")`. Use the native options of Typst to choose a style, such as `#bibliography("/bibliography/references.bib", style: "apa")`.

#calepin.elements.callout(kind: "note")[
  The native syntax `@ewins2000` also works in Typst, but Holotyp does not index it: it looks the same as a reference to a label. Use `citation` if you want Holotyp to count the citation and to check its key.
]

= Keep reading notes

Run #cmd[Open or Create Reading Note...]. Each reference of the list shows whether it already has a reading note, and how many notes cite it.

A reading note is a note of type `literature` with the title of the reference. If you change its title, Holotyp no longer recognizes it as the note of this reference.

= If a key is not found

The *Problems* panel reports a citation whose key is not in any bibliography file of the base. Check the spelling, and that the file is saved in the base, outside `packages/`, `templates/` and hidden folders.
