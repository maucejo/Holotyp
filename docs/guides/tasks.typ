#import "/.calepin/calepin.typ" as calepin
#import "/_lib/ui.typ": *
#show: doc

#set document(title: [Tasks])
#metadata((title: "Tasks", description: "Write tasks in any note and follow them in one view.")) <website-metadata>

#calepin.setup(fenced-chunks: false)

#title()

#lead[A task is a list item with a checkbox, written where it makes sense: in a project, a daily note or the middle of a concept.]

= Write a task

```typst
- [ ] Prepare the test plan
- [ ] Send the article #due("2027-01-15") #priority("high")
- [x] Book the accelerometers #done("2026-12-16")
```

#table(
  columns: 3,
  table.header([Detail], [Value], [Meaning]),
  [`due`], [Date, `"YYYY-MM-DD"`], [When the task must be done],
  [`priority`], [`"high"`, `"normal"` or `"low"`], [`"normal"` is the default],
  [`done`], [Date, `"YYYY-MM-DD"`], [When it was done. Holotyp writes it for you],
)

Details are optional. Write them in the line of the task, before any list nested below it. A task can contain others.

= Follow tasks

The *Tasks* view groups the tasks of the base: *Overdue*, *Today*, *Upcoming*, *No due date* and *Done*. In each group, they are sorted by date, then by priority. Click on a task to open its note at the right line.

#link("../tutorials/daily-workflow.html")[The dashboard] shows the most urgent ones next to your projects, and a chart of the next 14 days.

= Complete a task

Tick the task in the view or on the dashboard, or run #cmd[Check or Uncheck Task] with the cursor on its line. Holotyp checks the box and adds the date. Unchecking removes it.

From the view, the note is modified and saved. From the editor, it is modified like with any other edit, and you save it.

= Attach tasks to a project

A task belongs to the projects of its note. Declare them in the note:

```typc
  projects: ("d4e5f6a7-1b2c-4d3e-8f90-a1b2c3d4e5f6",),
```

The dashboard then counts it in the progress of the project. #link("projects.html")[Projects] explains how projects work.
