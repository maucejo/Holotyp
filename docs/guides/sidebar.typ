#import "/.calepin/calepin.typ" as calepin
#import "/_lib/ui.typ": *
#show: doc

#set document(title: [The Holotyp side bar])
#metadata((title: "The Holotyp side bar", description: "The Notes, Tasks, Backlinks, Dependencies and Citations views, their buttons and their menus.")) <website-metadata>

#calepin.setup(fenced-chunks: false)

#title()

#lead[The Holotyp icon in the Activity Bar opens a side bar with five views. This page describes what each one shows, and what its buttons and menus do.]

= Open the side bar

Click the Holotyp icon in the Activity Bar, on the left of the window. The side bar contains five views, which you can fold, resize or reorder like any VSCode view:

#table(
  columns: 2,
  table.header([View], [Shows]),
  [*Notes*], [Every note of the base],
  [*Tasks*], [The tasks of every note, by due date],
  [*Backlinks*], [What refers to the note you are editing],
  [*Dependencies*], [What the note you are editing includes, and what includes it],
  [*Citations*], [The references cited in the base, and the passages that cite them],
)

If the folder you opened is not a base yet, the side bar shows a single view, *Knowledge Base*, with a button to #link("../getting-started/quick-start.html")[initialize one]. If you open several bases in one workspace, the *Notes*, *Tasks* and *Citations* views list each base under its folder.

The buttons of a view appear in its title bar when the pointer is over it. Hover a button to see its name. The names of views and commands follow the language of VSCode; this documentation gives them in English.

= Notes

The *Notes* view lists every note, grouped by type by default. The title bar shows the current grouping, for example _by type_. A group gives its number of notes, and a draft note is marked _draft_. Hover a note to see its path and its description; click it to open it.

#table(
  columns: 2,
  table.header([Button], [Effect]),
  [*Show Dashboard*], [Opens the #link("../tutorials/daily-workflow.html")[dashboard]],
  [*Create Note*], [Creates a note from a template: see #link("notes.html")[Notes]],
  [*Search Notes*], [Opens the #link("search-graph.html")[search]],
  [*Show Graph*], [Opens the #link("search-graph.html")[graph] of the whole base],
  [*Group Notes By...*], [Groups the notes by type, tag, project or status],
  [*Collapse All*], [Folds every group],
)

The *…* menu of the title bar adds three commands: *Open Daily Note*, *Capture an Idea...* and *Open or Create Reading Note...*

Notes grouped by tag or by project can appear in several groups: a note with two tags is in both. Notes without a value are in a last group, such as _No tag_. The project notes themselves are in _No project_, since they do not belong to another project: see #link("projects.html")[Projects].

Each note has a menu, on a right click:

- *Preview Note*, also shown as a button next to the note, displays the compiled note: see #link("preview-export.html")[Preview and export]\;
- *Copy Reference to Note* copies a `#note-ref(...)` call, ready to paste;
- *Export Note to PDF...* compiles the note to a PDF file;
- *Merge Note Into Another...* moves its content to another note and deletes it: see #link("notes.html#merge")[Merge two notes]\;
- *Process Capture...*, for an idea of the inbox, turns it into another type of note.

= Tasks

The *Tasks* view gathers the #link("tasks.html")[tasks] of every note that is not archived, in five groups:

#table(
  columns: 2,
  table.header([Group], [Tasks]),
  [*Overdue*], [Due before today, with a warning icon],
  [*Today*], [Due today],
  [*Upcoming*], [Due later],
  [*No due date*], [Without `#due`],
  [*Done*], [Checked, the most recent first; folded, and limited to the last 50],
)

Within a group, tasks are sorted by due date, then by priority. An arrow up marks a high priority, an arrow down a low one. Next to each task are its due date, or the date it was done, and the title of its note.

- *Check the box* of a task to mark it as done or to do again: Holotyp changes the note, and adds the date with `#done` when you check it.
- *Click* a task to open its note on its line.
- *Hover* a task to see its due date, its priority and the path of its note.

The only button, *Show Dashboard*, opens the dashboard, which also starts with the tasks.

= Backlinks

The *Backlinks* view follows the note of the active editor, whose title it shows next to its name. It lists what the other notes say about it, in four groups:

- *Relations*: notes that declare a #link("links.html")[relation] towards it, with the type of the relation;
- *Links*: notes that refer to it with `#note-ref` or `#note-link`, with the text around the reference;
- *Inclusions*: documents that include it;
- *Unlinked mentions*, folded at first: notes that contain its title or an alias without referring to it. Point at one and click the link button to turn the first mention into a link, without changing the text. The other note is modified and saved. At most 20 notes are listed; `20+` means that there are more.

Click an item to open the other note at the reference. The view keeps its content when you move to another view, and changes when you open another note.

The button *Show Graph Around Note* opens the graph centered on the note, and *Suggest Links...* finds #link("links.html#suggestions")[other notes to link].

= Dependencies

The *Dependencies* view also follows the active note, and shows its #link("composite-documents.html")[inclusions] in two groups:

- *Includes*: the notes, sections and fragments that the note includes. The included part, such as a section anchor, is shown next to the title.
- *Included in*: the documents that include the note.

Each item unfolds to show the next level: what an included note itself includes, or the documents that include a document. Click an item to open it at the included part, or at the inclusion.

After #link("composite-documents.html#review")[*Mark as Reviewed*], the view gives the date of the review and marks the included parts that have changed or been added since. Point at a changed part and click the comparison button to see the differences, if the notes were committed with Git.

#table(
  columns: 2,
  table.header([Button], [Effect]),
  [*Include a Note in Document...*], [Inserts a note, a section or a fragment at the cursor],
  [*Export Note to PDF...*], [Compiles the active note to a PDF file],
  [*Mark as Reviewed*], [Remembers the state of everything that the active note includes],
)

= Citations

The *Citations* view lists the #link("bibliography.html")[references] that at least one note cites with `#citation`, sorted by author and year. Next to the title are the authors, the year and the number of notes that cite the reference.

Unfold a reference to see the passages that cite it, sorted by note. Each one shows the title of the note, the page or the section cited if the citation gives it, then the text around it. A book icon marks the reading note of the reference. Click a passage to open it.

Point at a reference and click the book button to open its reading note, or to create it. The same button in the title bar offers every reference of your files, including those that no note cites.

A citation whose key is in no bibliography file is not listed: the *Problems* panel reports it.
