#import "/.calepin/calepin.typ" as calepin
#import "/_lib/ui.typ": *
#show: doc

#set document(title: [Holotyp])
#metadata((
  layout: "layouts/site-landing.html",
  description: "A personal knowledge base made of Typst files, inside VSCode.",
)) <website-metadata>

#calepin.setup(fenced-chunks: false)

#el("section", class: "ht-hero")[
  #el("h1")[Your knowledge, written in #el("span")[Typst]]
  #el("p", class: "ht-tagline")[Holotyp turns a folder of Typst files into a personal knowledge base, inside VSCode. Each note is a document, a node in a graph, and a piece of your next report.]
  #el("div", class: "ht-actions")[
    #button("getting-started/quick-start.html", primary: true)[Get started]
    #button("tutorials/first-base.html")[Follow a tutorial]
  ]
  #shot("/images/graph.png", alt: "Graph of a knowledge base: notes of several types connected by relations, links and inclusions, with a panel of filters")
]

= Write once, reuse everywhere

#lead[A note is a plain `.typ` file that compiles on its own. Metadata, references and tasks are ordinary Typst calls, so your notes stay readable and keep working without the extension.]

// The source is that of the image: see _lib/render-examples.mjs.
#side-by-side[
  #raw(read("/_examples/notes/half-power-method.typ").trim(), lang: "typst", block: true)
][
  #shot("/assets/examples/note.png", alt: "The compiled note: title, tags, a numbered equation, a tip box and tasks")
]

= What you can do

#cards(
  card([Link notes], href: "guides/links.html", icon: "link", tone: "cyan")[Complete references by title and follow backlinks. Identifiers are stable: rename and move files freely.],
  card([See the graph], href: "guides/search-graph.html", icon: "graph", tone: "blue")[Display the whole base or the surroundings of a note, with typed relations and filters.],
  card([Compose documents], href: "guides/composite-documents.html", icon: "layers", tone: "violet")[Include a note, a section or a fragment in a report, then export it to PDF.],
  card([Track tasks], href: "guides/tasks.html", icon: "check", tone: "cyan")[Every checkbox of every note in one view, with due dates and priorities.],
  card([Manage references], href: "guides/bibliography.html", icon: "book", tone: "blue")[Cite entries of your BibTeX or Hayagriva files and keep a reading note for each one.],
  card([Find anything], href: "guides/search-graph.html", icon: "search", tone: "violet")[Search titles and text as you type, and filter by type, status or tag.],
)

= Start the day on one page

#lead[The dashboard gathers the tasks to do, the ideas to process, your projects and the notes you worked on last.]

#shot("/images/dashboard.png", alt: "Dashboard with a chart of the next 14 days, tasks by due date, ideas to process, projects, recent notes, activity and notes to review")

= Learn by doing

#cards(columns: 2,
  card([Build your first base], href: "tutorials/first-base.html", icon: "rocket", tone: "cyan")[Create three notes, link them and explore them.],
  card([Write a report from your notes], href: "tutorials/report.html", icon: "file", tone: "blue")[Assemble sections of several notes and export a PDF.],
  card([Review the literature], href: "tutorials/literature.html", icon: "book", tone: "violet")[Go from a `.bib` file to connected reading notes.],
  card([Organize your days], href: "tutorials/daily-workflow.html", icon: "calendar", tone: "cyan")[Use the daily note, the inbox, tasks and the dashboard.],
)
