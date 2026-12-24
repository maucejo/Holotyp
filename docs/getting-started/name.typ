#import "/.calepin/calepin.typ" as calepin
#import "/_lib/ui.typ": *
#show: doc

#set document(title: [Why the name Holotyp?])
#metadata((title: "Why the name Holotyp?", description: "Where the name Holotyp comes from, and what a holotype has in common with a personal knowledge base.")) <website-metadata>

#calepin.setup(fenced-chunks: false)

#title()

#lead[Holotyp is _holotype_ without its final letter, so that it ends with the _Typ_ of Typst. The word comes from natural history, and describes well what a note is in a knowledge base.]

= What a holotype is

When biologists name a new species, they designate one specimen as its reference: the _holotype_. It is described, labeled and kept in a collection. Whoever later doubts what the name means can go back to that specimen.

The word is built on the Greek _holos_, "whole", and _typos_, "imprint" or "model".

= What it has to do with your notes

A personal knowledge base, or PKM for _personal knowledge management_, has a similar purpose: to keep what you know in a form that you can find, trust and use again. Holotyp treats each note a little like the specimen of a collection:

#table(
  columns: 2,
  table.header([In a collection], [In Holotyp]),
  [One specimen is the reference for a species], [One note is the reference for an idea. Other documents #link("../guides/links.html")[refer to it] or #link("../guides/composite-documents.html")[include it] instead of copying it],
  [Its label says what it is, who described it and when], [The #link("../reference/metadata.html")[declaration] of the note gives its title, its type, its author and its date],
  [Its catalog number does not depend on the drawer], [The #link("concepts.html")[identifier] of the note does not depend on its folder or its title],
  [It takes its meaning among the other specimens], [#link("../guides/search-graph.html")[The graph] shows how the note relates to the others],
)

_Holos_, the whole, also fits: a note is a whole document, which compiles on its own, and a part of a larger whole, your knowledge base.

= Where the comparison ends

A holotype is chosen once and for all. A note is meant to change: you correct it, complete it and connect it as your understanding grows, and the documents that include it follow.
