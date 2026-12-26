#import "/.calepin/calepin.typ" as calepin
#import "/_lib/ui.typ": *
#show: doc

#set document(title: [Projects])
#metadata((title: "Projects", description: "Gather the notes and the tasks of a piece of work, and follow its progress.")) <website-metadata>

#calepin.setup(fenced-chunks: false)

#title()

#lead[A project is a note of type `project`. It describes a piece of work, and the other notes of this work declare that they belong to it.]

= A project is a note

Creating a project creates a note, and this is intended: the note of the project is the place for what concerns the work as a whole, such as its goal, its plan, its deadlines and its tasks. The rest of the work stays in ordinary notes, concepts, reading notes or daily notes, which join the project with one line in their declaration.

```typst
#note(
  schema-version: 1,
  id: "d4e5f6a7-1b2c-4d3e-8f90-a1b2c3d4e5f6",
  title: "Footbridge study",
  type: "project",
  status: "stable",
  created: datetime(year: 2026, month: 12, day: 14),
  tags: ("vibration",),
)

#show: theme

= Goal

Identify the first modes of the footbridge from an ambient vibration test.

= Tasks

- [x] Book the accelerometers #done("2026-12-16")
- [ ] Prepare the test plan #due("2027-01-08") #priority("high")
- [ ] Process the measurements #due("2027-01-22")

= Notes

#note-list(project: "d4e5f6a7-1b2c-4d3e-8f90-a1b2c3d4e5f6", fields: ("type", "status"))
```

#shot("/assets/examples/project.png", class: "ht-page", alt: "Compiled project note, with its goal, three tasks and the list of its notes")

= Create a project

- Run #cmd[Create Note] and choose the type `project`. The note is created in `projects/`, but you can move it anywhere.
- Or turn an idea of the inbox into a project with #cmd[Process Capture...].

= Attach notes to a project

Add the identifier of the project to `projects`, in the declaration of each note that belongs to it:

```typc
  projects: ("d4e5f6a7-1b2c-4d3e-8f90-a1b2c3d4e5f6",),
```

- Between the quotes, completion only suggests projects: type a part of the title.
- The title of the project is displayed next to its identifier. Hover over it for a preview, or #link("links.html#move-between-notes")[open the project] like any other reference.
- Any note can belong to a project, whatever its type, including a daily note or a reading note.
- A note can belong to several projects: `projects: ("<id 1>", "<id 2>")`.
- An identifier that is not a note of type `project` is reported (PKM407).

= Follow the progress

#table(
  columns: 2,
  table.header([Where], [What you see]),
  [Dashboard], [Each active project, with the number of its notes and of its completed tasks: those of the project note and of every note that belongs to it. The last change is that of the most recent of these notes; after 30 days, the project is also in *To review*. Projects with tasks to do come first],
  [Search and graph], [`project:` followed by a part of the title in #cmd[Search Notes], or the list of projects in the filters of the graph: the project and its notes. See #link("search-graph.html")[Search and graph]],
  [*Notes* view], [Run #cmd[Group Notes By...] and choose `project`: one group per project, with the notes that belong to it. A note of several projects is in each group. The project note itself declares no project, so it is in the group without a project],
  [*Tasks* view], [Every task to do, with its note, among which those of the project],
)

#link("tasks.html")[Tasks] explains how to write tasks, with a due date and a priority.

= Finish a project

When the work is over, set the `status` of the project note to `"archived"`. The project leaves the dashboard and its tasks are no longer listed, but the note stays in the base and in search. A note that is itself archived is no longer counted in its projects.

= What a project is not

- *Not a folder.* Belonging to a project does not depend on where the files are: the notes of a project can be anywhere, and a folder can hold notes of several projects. To keep the files of a project together, see #link("links.html#files")[Refer to images and files].
- *Not a link.* Belonging to a project is neither a link nor a relation: it does not appear in the *Backlinks* view, nor in the compiled project note by itself. The #link("search-graph.html")[graph] shows it with its own dotted line, from each note to its project. To list the notes of a project in the project note itself, add `#note-list(project: "<id>")` to it: see #link("note-lists.html")[Lists of notes].
