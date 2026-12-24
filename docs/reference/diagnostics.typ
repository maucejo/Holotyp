#import "/.calepin/calepin.typ" as calepin
#import "/_lib/ui.typ": *
#show: doc

#set document(title: [Diagnostics])
#metadata((title: "Diagnostics", description: "Meaning of the messages of the Problems panel, and how to fix them.")) <website-metadata>

#calepin.setup(fenced-chunks: false)

#title()

#lead[Holotyp checks your notes as you work, and reports what it finds in the *Problems* panel. A problem never prevents you from opening or compiling a note.]

= Declaration

#table(
  columns: 3,
  table.header([Code], [Cause], [What to do]),
  [PKM001], [The Typst syntax is invalid], [Look for a missing bracket, parenthesis or quote],
  [PKM101], [The file has no declaration], [Nothing, if it is not a note],
  [PKM102], [Several declarations], [Keep only one per file],
  [PKM103], [The declaration is misplaced], [Put it at the top, after the import],
  [PKM104], [An argument is not static, or has no name], [Write the value directly, without variable or function. A formatted title is entirely in brackets: `[A *title*]`],
  [PKM105], [Wrong type of value], [Check the comma of one-item lists: `("a",)`],
  [PKM106], [Invalid value], [Check the identifier, the date, the status or the type. A title must contain text],
  [PKM107], [Unknown property], [Fix its name, or move it to `extra`],
  [PKM108], [The note uses a newer format], [Update the extension],
  [PKM201], [A required property is missing], [Add it],
)

= Anchors

#table(
  columns: 3,
  table.header([Code], [Cause], [What to do]),
  [PKM301], [Invalid name], [Use lowercase letters, digits and hyphens],
  [PKM302], [Name used twice in the note], [Rename one of them],
  [PKM303], [Misplaced anchor, or not followed by a heading], [Put it at the top level, right before a heading],
)

= References

#table(
  columns: 3,
  table.header([Code], [Cause], [What to do]),
  [PKM401], [The target note does not exist], [Choose the target again with completion],
  [PKM402], [The anchor does not exist in the target], [Check its name in the target note],
  [PKM403], [The reference is computed], [Write the identifier as a string],
  [PKM404], [File or bibliography key not found, or path outside the base], [Check the path, from the folder of the note or from the root with `/`, or the key],
  [PKM405], [Two notes have the same identifier], [Give a new one to the copy, or delete it],
  [PKM406], [Notes include each other], [Remove one of the inclusions],
  [PKM407], [An item of `projects` is not a project], [Choose a note of type `project`],
  [PKM408], [A relation does not lead to another note], [Choose another note as its target],
  [PKM409], [Two different references have the same key], [Change one of the keys, or delete an entry],
  [PKM410], [Invalid filter in `note-list`], [Check the identifier, the status, the type or the order. The list is not computed],
)

= Content

#table(
  columns: 3,
  table.header([Code], [Cause], [What to do]),
  [PKM501], [A `#set` or `#show` rule at the top level of a note], [Move it to a block, or use the options of `theme`],
  [PKM502], [A function of `pkm.typ` is redefined], [Use another name],
  [PKM601], [Invalid date or priority], [Write dates as `"2027-01-15"`],
  [PKM602], [`due`, `priority` or `done` outside a task], [Put it on the line of a task],
)
