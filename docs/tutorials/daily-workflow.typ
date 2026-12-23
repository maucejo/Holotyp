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

Run #cmd[Show Dashboard]. It gathers the tasks that are overdue or planned, the ideas to process, the progress of your projects and the notes you modified last. Its buttons start the most common commands.

#shot("/images/dashboard.png", alt: "Dashboard with tasks by due date, ideas to process, projects and recent notes")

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

= Tick what is done

The *Tasks* view lists the tasks of every note, by due date. Tick one there or on the dashboard: Holotyp updates the note and adds the date, as in `#done("2026-12-18")`. In the editor, #cmd[Check or Uncheck Task] does the same for the line of the cursor.

= Evening: empty the inbox

Run #cmd[Process Capture...], choose an idea, then what it becomes: a `concept`, a `literature` note, a `project`, or another type with #cmd[Other...]. Holotyp changes its type and moves it out of the inbox, without breaking any reference. Delete the ideas that no longer interest you, like any other file.

= Follow a project

The tasks of a project are those of its own note and of every note that declares it in `projects`. The dashboard shows how many are done. When a project is over, set its `status` to `"archived"`: it leaves the dashboard and its tasks are no longer listed, but you can still find it. #link("../guides/projects.html")[Projects] gives the details.
