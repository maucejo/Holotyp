#import "/.calepin/calepin.typ" as calepin
#import "/_lib/ui.typ": *
#show: doc

#set document(title: [Core concepts])
#metadata((title: "Core concepts", description: "Base, note, identifier, reference, relation and inclusion.")) <website-metadata>

#calepin.setup(fenced-chunks: false)

#title()

#lead[Holotyp relies on a few ideas. Knowing them makes the rest of the documentation easy to follow.]

#link("why-typst.html")[Why Typst?] explains why notes are written in Typst rather than Markdown. #link("name.html")[Why the name Holotyp?] tells where the name comes from.

= Your files are the only source

A _base_ is a folder with a `pkm.typ` file at its root. Your notes are the `.typ` files it contains, in the folders you like. The index that makes search and the graph fast is in `.pkm/`. It is derived from your files: delete it, and Holotyp builds it again.

This has practical consequences:

- You can edit your notes with any editor, and synchronize or version them like any other files.
- Nothing is sent to a server.
- If you stop using Holotyp, your notes still compile with the `typst` command.

= A note declares what it is

A note is a Typst file with a `note` declaration at its top. It gives an identifier, a title, a type, a status and a date, and optionally tags, projects or relations. Holotyp reads these values without compiling the file, so they must be written directly: no variables, no function calls.

= Identifiers do not change

Each note has a unique identifier, which references use instead of a path or a title. You can therefore rename a note, change its title or move it to another folder: no reference breaks. You never type an identifier yourself, since completion inserts it when you choose a title.

= Three ways to connect notes

#table(
  columns: 3,
  table.header([Connection], [What it says], [How to write it]),
  [*Link*], [This text mentions that note], [`#note-ref("...")` in the text],
  [*Relation*], [This note _supports_, _extends_ or _contradicts_ that one], [`relations` in the declaration],
  [*Inclusion*], [This document contains a part of that note], [`#transclude("...")` in the text],
)

The graph shows all three, with a different line for each one.

= Projects gather notes

A project is a note of type `project`, which describes a piece of work: its goal, its plan and its tasks. Other notes join it with `projects` in their declaration. The dashboard then follows the progress of the project, from the tasks of all its notes. #link("../guides/projects.html")[Projects] explains how to use them.

Belonging to a project is not one of the three connections above, but the graph shows it too, with a dotted line.

= Notes and composite documents

A _composite_ document, such as a report or an article, is assembled from your notes with inclusions. You correct a definition once, in its note, and every document that includes it is up to date at the next compilation.

The note provides the content and the document provides the presentation. An included section therefore takes the style and the numbering of the document that receives it.
