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

== Cite a page or a section

Add `supplement` to say where the information is in the reference. Your readers, and you in a few months, can then check it:

```typst
The method is described in #citation("ewins2000", supplement: [chap. 3]).
See also #citation("rao2017", supplement: [pp. 158--162]).
```

The text is free: a page, a chapter, a section, a figure, an equation... With the default style, the first citation gives _[1, chap. 3]_. The style of the bibliography decides how it is displayed, and a few of them, such as `nature` or `vancouver`, leave it out. Holotyp still counts the citation, checks its key and shows the page in the *Citations* view.

#calepin.elements.callout(kind: "note")[
  The native syntax `@ewins2000` also works in Typst, but Holotyp does not index it: it looks the same as a reference to a label. Use `citation` if you want Holotyp to list the citation and to check its key.
]

= Find what relies on a reference <citations>

The *Citations* view of the #link("sidebar.html#citations")[side bar] works the other way round: it lists the references that your notes cite and, under each one, the passages that cite it. Each passage shows its note, the page or the section given in `supplement`, and the text around the citation. Click one to open it.

Use it to find where you have already used a result, or to check every passage that relies on a source.

= Keep reading notes

Run #cmd[Open or Create Reading Note...]. Each reference of the list shows whether it already has a reading note, and how many notes cite it.

A reading note is a note of type `literature` that names its reference with the property `citation-key`. You can change its title and move it freely:

```typst
  extra: (citation-key: "ewins2000"),
```

Holotyp writes this line when it creates the note. Add it to a note of type `literature` that you have written yourself to make it the reading note of a reference. Without this line, a note is recognized if it has the title of the reference.

= If a key is not found

The *Problems* panel reports a citation whose key is not in any bibliography file of the base. Check the spelling, and that the file is saved in the base, outside `packages/`, `templates/` and hidden folders.

If two different references have the same key, Holotyp uses the first one, in the alphabetical order of the files, and reports the other. Change one of the keys. The same reference in several files is not a problem.
