#import "/.calepin/calepin.typ" as calepin
#import "/_lib/ui.typ": *
#show: doc

#set document(title: [Organize your days])
#metadata((title: "Organize your days", description: "A tutorial: daily note, inbox, tasks and dashboard.")) <website-metadata>

#calepin.setup(fenced-chunks: false)

#title()

#overview(
  goal: [set up a routine with the dashboard, the daily note, the inbox and tasks],
  time: [about 10 minutes],
  before: [have a base with a few notes],
)

= Morning: open the dashboard

Run #cmd[Show Dashboard]. It gathers the tasks that are overdue or planned, the ideas to process, the progress of your projects, the notes you modified last and the #link(<review>)[notes to review]. Its buttons start the most common commands.

#shot("/images/dashboard.png", alt: "Dashboard with tasks by due date, ideas to process, projects, recent notes and notes to review")

= During the day: write in the daily note

Run #cmd[Open Daily Note]. The first time of the day, it creates `daily/2026-12-18.typ`. Afterwards, it opens the same note. Use it for meetings, decisions and tasks:

```typst
Call with the owner of the footbridge about
#note-ref("d4e5f6a7-1b2c-4d3e-8f90-a1b2c3d4e5f6"): access is possible
from January 11.

- [ ] Ask for the drawings of the deck #due("2026-12-21")
- [x] Start the report #done("2026-12-18")
```

#shot("/assets/examples/daily.png", class: "ht-page", alt: "Compiled daily note with a link to a project and two tasks")

= At any time: capture an idea

An idea comes while you are writing something else? Run #cmd[Capture an Idea...], enter one sentence and continue. The idea waits in the inbox, and the file you were editing stays in front of you.

#calepin.elements.callout(kind: "tip", title: [Use a shortcut])[
  Open *Preferences: Open Keyboard Shortcuts*, search for `Holotyp`, and give a shortcut to the commands you use most, such as this one.
]

= Look ahead <schedule>

The dashboard shows your tasks of the next 14 days as a chart, with one bar for each day and the late ones apart. The part in another color is for tasks with a high priority. Click a day to list its tasks, then click it again, or *All dates*, to come back. The chart is hidden if no task is late or due in this period.

= Tick what is done

The *Tasks* view lists the tasks of every note, by due date. Tick one there or on the dashboard: Holotyp updates the note and adds the date, as in `#done("2026-12-18")`. In the editor, #cmd[Check or Uncheck Task] does the same for the line of the cursor.

= Evening: empty the inbox

Run #cmd[Process Capture...], choose an idea, then what it becomes: a `concept`, a `literature` note, a `project`, or another type with #cmd[Other...]. Holotyp changes its type and moves it out of the inbox, without breaking any reference. Delete the ideas that no longer interest you, like any other file.

= From time to time: review your notes <review>

When there is something to review, the dashboard has a *To review* section, with up to five lists:

#table(
  columns: 2,
  table.header([List], [What to do]),
  [*Documents to read again*], [Composite documents that include something changed since you #link("../guides/composite-documents.html#review")[marked them as reviewed]. Read these parts, then mark the document again],
  [*Contradictions*], [A note declares that it `contradicts` another one. Compare them, then correct one, archive it or keep both: a contradiction can be a result in itself],
  [*Idle projects*], [Active projects whose notes have not changed for 30 days, the oldest first. Plan the next task, or set the `status` of the project to `"archived"`],
  [*Old drafts*], [Notes with the status `draft` that have not changed for 30 days, the oldest first. Complete them, set their `status` to `"stable"`, or delete them],
  [*Orphan notes*], [Notes without any link, inclusion, relation or project. Connect them to another note, or delete them],
)

Click on an item to open the note. Each list shows four items at most; when there are more, their number is next to its title. Archived notes are left out, and so are the ideas of the inbox and daily notes in the last two lists.

#calepin.elements.callout(kind: "note", title: [Age of a note])[
  If your base uses Git, the age is that of the last commit of the note, or that of the file if it is older or has changes that are not committed. It therefore remains right after a clone.

  Without Git, the age is that of the file. If you copy the base to another computer, its files can look new there: old drafts and idle projects then come back after 30 days.
]

= Look back <activity>

At the bottom of the dashboard, *Activity* is a calendar of the last 12 weeks, one column for each week. The more notes you created and tasks you completed on a day, the stronger the color of its square. Click a day to list them, and click it again to close the list. With the keyboard, use the arrows to go from one day to another.

The calendar uses the dates written in your notes: `created`, and `#done` for tasks. A day when you only changed the text of existing notes therefore remains empty, as does a box checked by hand without `#done`.

= Follow a project

The tasks of a project are those of its own note and of every note that declares it in `projects`. The dashboard shows how many are done, and when the project or one of its notes last changed. When a project is over, set its `status` to `"archived"`: it leaves the dashboard and its tasks are no longer listed, but you can still find it. #link("../guides/projects.html")[Projects] gives the details.
