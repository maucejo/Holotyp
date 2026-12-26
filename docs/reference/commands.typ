#import "/.calepin/calepin.typ" as calepin
#import "/_lib/ui.typ": *
#show: doc

#set document(title: [Commands and views])
#metadata((title: "Commands and views", description: "Every command, view and setting of the extension.")) <website-metadata>

#calepin.setup(fenced-chunks: false)

#title()

#lead[All commands are in the Command Palette and start with *Holotyp:*. None has a default shortcut: add yours in *Preferences: Open Keyboard Shortcuts*.]

= Notes

#table(
  columns: 2,
  table.header([Command], [Effect]),
  [Initialize Knowledge Base], [Adds the files of a base to a folder, without changing existing files],
  [Create Note], [Creates a note from a template],
  [Open Daily Note], [Opens the note of the day, created if necessary],
  [Capture an Idea...], [Adds an idea to the inbox],
  [Process Capture...], [Turns an idea into another type of note and moves it],
  [Open or Create Reading Note...], [Opens the note of a bibliography entry],
  [Extract Selection to Note...], [Moves the selected text to a new note, and leaves a reference or an inclusion],
  [Merge Note Into Another...], [Moves the content of a note into another one, redirects its references and deletes it],
  [Copy Reference to Note], [Copies a `note-ref` call, ready to paste],
  [Suggest Links...], [Finds notes close to the active one, and inserts a reference to the one you choose],
  [Set Modification Date to Today], [Writes `modified` in the declaration],
  [Check or Uncheck Task], [Changes the task on the line of the cursor],
)

= Explore

#table(
  columns: 2,
  table.header([Command], [Effect]),
  [Show Dashboard], [Opens the summary of the base],
  [Search Notes], [Searches titles, aliases and text, with filters],
  [Show Graph], [Opens the graph of the whole base],
  [Show Graph Around Note], [Opens the graph around the active note],
  [Group Notes By...], [Changes the grouping of the *Notes* view],
)

= Documents

#table(
  columns: 2,
  table.header([Command], [Effect]),
  [Include a Note in Document...], [Inserts a note, a section or a fragment],
  [Mark as Reviewed], [Remembers the state of what the active document includes, to report later changes],
  [Preview Note], [Displays the compiled note, with Tinymist],
  [Export Note to PDF...], [Compiles a note to a PDF file],
)

= Maintenance

#table(
  columns: 2,
  table.header([Command], [Effect]),
  [Rebuild Index], [Reads all the files again],
  [Update pkm Package], [Installs the version of the package provided with the extension, after a backup],
)

= Views

#table(
  columns: 2,
  table.header([View], [Content]),
  [Notes], [Every note, grouped by type, tag, project or status],
  [Tasks], [Tasks of every note, by due date],
  [Backlinks], [Relations, links and inclusions towards the active note, and its unlinked mentions],
  [Dependencies], [What the active note includes, and the documents that include it],
  [Citations], [References cited in the base, with the passages that cite them],
)

#link("../guides/sidebar.html")[The Holotyp side bar] describes their buttons and menus.

= Settings

#table(
  columns: 3,
  table.header([Setting], [Default], [Effect]),
  [`holotyp.titleHints.enabled`], [`true`], [Displays the title of the target next to the identifiers of references],
  [`holotyp.mentions.enabled`], [`true`], [Marks the titles of other notes in the text of a note that does not refer to them],
)
