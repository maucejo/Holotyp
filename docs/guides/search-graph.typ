#import "/.calepin/calepin.typ" as calepin
#import "/_lib/ui.typ": *
#show: doc

#set document(title: [Search and graph])
#metadata((title: "Search and graph", description: "Find notes by text or filters, and explore their connections.")) <website-metadata>

#calepin.setup(fenced-chunks: false)

#title()

#lead[Search answers "where did I write this?". The graph answers "what is it connected to?".]

= Search

Run #cmd[Search Notes]. Results are updated as you type, with an extract of the text. Words are searched in titles, aliases and contents, and filters narrow the results:

#table(
  columns: 2,
  table.header([Type], [To find]),
  [`damping`], [Notes that contain this word],
  [`damping type:concept`], [The same, among concepts only],
  [`status:draft`], [All drafts],
  [`tag:vibration`], [Notes with this tag],
  [`tag:"spaced repetition"`], [A tag that contains a space needs quotes],
  [`project:footbridge`], [A project and the notes that belong to it],
)

After `project:`, a part of the title or of an alias of the #link("projects.html")[project] is enough, whatever its case and its accents. If several projects match, the notes of all of them are found; the complete title, in quotes, keeps only one.

= Open the graph

- #cmd[Show Graph] displays the whole base.
- #cmd[Show Graph Around Note] displays the active note and its neighbors. *Distance* sets how far to go, from 1 to 3 connections.

#shot("/images/graph.png", alt: "Graph with the panel of filters on the right")

Each #link("notes.html#types")[standard type] of note has its symbol and its color, as do `research`, `technical`, `method`, `teaching` and `collaboration`: see #link("appearance.html#type-colors")[Colors of the types]. Other types share a gray pentagon, and the legend gives their names. A note with many connections is larger. A long title is shortened in the graph; the whole title appears when the pointer is over the note, and for the active note. Each kind of connection has its line:

- a darker line with its name for a _relation_;
- a thin line for a _link_;
- a dashed line for an _inclusion_;
- a dotted line from a note to its #link("projects.html")[_project_].

= Use the graph

- *Click* on a note to open it.
- *Move the pointer* over a note to highlight its neighbors and see its details.
- *Find a note* fades the others. Press #keys("Enter") to zoom on the results.
- *Rearrange* computes new positions, and *Fit* displays the whole graph.
- *Filters* shows or hides the panel of filters, which hides types of notes or connections, or keeps a status, a tag or a project. With a project, the graph shows its note and those that belong to it.

= Find isolated notes

Check *Orphan notes only* to list the notes without any connection. They are drawn as an outline. It is a good starting point to review a base: link these notes, with the help of #link("links.html#suggestions")[suggestions], or delete them. #link("../tutorials/daily-workflow.html")[The dashboard] lists them too, in *To review*.
