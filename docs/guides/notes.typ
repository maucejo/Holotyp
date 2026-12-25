#import "/.calepin/calepin.typ" as calepin
#import "/_lib/ui.typ": *
#show: doc

#set document(title: [Notes])
#metadata((title: "Notes", description: "Create, describe and organize notes.")) <website-metadata>

#calepin.setup(fenced-chunks: false)

#title()

#lead[A note is a `.typ` file with a declaration at its top. This page explains how to create notes, describe them and find them by group.]

= Create a note <types>

Run #cmd[Create Note], choose a type and enter a title. Holotyp copies the matching template, completes its declaration and puts the file in the usual folder of the type:

#table(
  columns: 3,
  table.header([Type], [Use it for], [Folder]),
  [`concept`], [Permanent knowledge: a definition, a method, an idea], [`notes/`],
  [`literature`], [What you keep from a reference], [`notes/`],
  [`capture`], [An idea to process later], [`inbox/`],
  [`daily`], [The notes of a day], [`daily/`],
  [`project`], [The goal and the tasks of a #link("projects.html")[project], which other notes join], [`projects/`],
  [`composite`], [A report, an article or a synthesis], [`publications/`],
)

For any other type, choose #cmd[Other...]. The list contains `research`, `technical`, `method`, `teaching` and `collaboration`, the types already used in the base, and #cmd[New type...] to enter #link(<own-types>)[a name of your own]. These notes use the default template and go to `notes/`.

The folder is only a habit: you can move a note anywhere in the base, except in `packages/` and `templates/`.

Each standard type has a name, displayed at the top of each page, a color and a symbol in the graph. #link("appearance.html#type-colors")[Colors of the types] shows them.

= Describe a note

The declaration comes first in the file, after the import of `pkm.typ`:

```typst
#import "/pkm.typ": *

#note(
  schema-version: 1,
  id: "a2b3c4d5-6e7f-4081-92a3-b4c5d6e7f809",
  title: "Damping ratio",
  type: "concept",
  status: "stable",
  created: datetime(year: 2026, month: 12, day: 15),
  tags: ("vibration", "identification"),
  aliases: ("critical damping ratio",),
)
```

- *Status* is `draft`, `stable` or `archived`. Tasks of an archived note are no longer listed.
- *Tags* group notes by subject. Case does not matter.
- *Aliases* are other names, which search and completion also find.
- *Schema version* is the version of the format of the declaration, `1` today. Holotyp writes it for you: see #link("../reference/metadata.html#schema-version")[Schema version].

Values are written directly: Holotyp reads them without running the file, so a variable or a function call is an error. Only the title can be #link(<formatted-title>)[formatted]. All properties are described in #link("../reference/metadata.html")[Metadata].

= Format the title <formatted-title>

Write the title in brackets instead of quotes to use Typst markup in it: emphasis, equations, colors or a line break.

```typc
  title: [The _Kalman_ filter and the $H_infinity$ norm],
```

The formatted title appears at the top of the note. Everywhere else, in the views, the search, the graph and the references from other notes, Holotyp uses its text without formatting:

- An equation appears as it is written, here `H_infinity`. To choose the words of a reference, use `#note-link("<id>")[your text]`; to find the note by another name, add an alias.
- Only text written in brackets is read: `#smallcaps[Kalman]` gives _Kalman_, but the value of a variable is unknown to Holotyp.
- The brackets must enclose the whole title: `text(red)[Kalman]` is an error, `[#text(red)[Kalman]]` is not.

= Add your own properties

Put them in `extra`. Anything else in the declaration is reported as unknown, which catches typing errors:

```typc
  extra: (reviewed: true, laboratory: "Room 12"),
```

= Use your own types <own-types>

Any name in lowercase letters, digits and hyphens is a valid type, such as `experiment`. Such a type is searched, filtered and listed like any other, with three differences:

- *Name and color.* By default, the note displays the name of the type with a capital letter, in gray. Five types, `research`, `technical`, `method`, `teaching` and `collaboration`, already have a name and a color. To choose them for your type, add it to `types` in `pkm.typ`, as shown in #link("appearance.html#type-colors")[Colors of the types].
- *Graph.* The same five types have their own symbol. Any other appears as a gray pentagon, and the legend gives its name.
- *Creation.* In #cmd[Create Note], these types are under #cmd[Other...]. Add a template, as explained below, to give them their own content and to have them in the first list.

= Make your own templates <templates>

The files in `templates/` are ordinary notes whose declaration is incomplete. Edit them to change what new notes contain.

- `templates/note.typ` is the default model, and `templates/composite.typ` that of composite documents.
- A template named after a type, such as `templates/daily.typ`, is used for this type.
- Any other template appears in #cmd[Create Note] under its own name.

For example, `templates/experiment.typ`:

```typst
#import "/pkm.typ": *

#note(
  schema-version: 1,
  title: "",
  type: "experiment",
  status: "draft",
  tags: (),
)

#show: theme

= Setup

= Results

- [ ] Archive the raw data
```

Holotyp adds the identifier, the title and the date.

= Split a long note <extract>

Select the text that deserves its own note, then run #cmd[Extract Selection to Note...], also in the context menu of the editor. Enter a title, choose a type, then what takes the place of the text:

#table(
  columns: 2,
  table.header([Choice], [Result]),
  [Leave a reference], [The title of the new note, as a link],
  [Include the new note], [The text remains in the compiled document, but is now written in the other note],
)

If the selection is a part of a line, a reference takes its place.

Select whole paragraphs, lists or sections. For a single section, the heading stays, with its anchor, and gives its title to the new note. Holotyp adapts what is moved:

- headings start at the first level in the new note, and keep their level in the document that includes it;
- paths to files start from the root of the base;
- the imports that the text needs are copied, and so is the bibliography if it cites references.

A message warns you beforehand if the text uses a name defined in the rest of the note, or if references to its anchors or labels would be broken. The new note is saved at once. The original one is changed in the editor, and you save it when you are ready: undoing the change does not delete the new note.

= Merge two notes <merge>

When two notes cover the same subject, open the one that should disappear and run #cmd[Merge Note Into Another...], also in the menu of the *Notes* view. Choose the note that receives its content. Holotyp then shows what will change, and does nothing until you confirm.

- *Content*: it becomes a section at the end of the other note, under the title of the merged one. If the other note already includes the merged one with `transclude`, the content takes the place of the inclusion instead: this undoes an #link("#extract")[extraction].
- *References*: in the whole base, links, inclusions, relations and projects that led to the merged note lead to the new section or to the other note. Its anchors are kept, and renamed if the other note has the same ones.
- *Declaration*: tags, aliases, projects and relations are added to those of the other note, and the title becomes an alias. The other properties are those of the note that remains.
- *Bibliography*: files are gathered in a single bibliography.

The modified notes are saved, and the merged one is deleted, to the trash if your system has one. Save your notes first: the merge is refused if one of those it must change has unsaved changes.

The confirmation message also says what you will have to check:

- names or labels defined in both notes;
- properties that are lost, such as the description;
- style rules (`#set`, `#show`) that would apply to the rest of the other note;
- documents that included the merged note: they now include a section, with its heading.

A merge that would make a note include itself is refused.

= Browse notes

The *Notes* view lists every note. Run #cmd[Group Notes By...] to group them by type, tag, project or status. A note with several tags is in several groups. Right-click on a note to copy a reference to it or to export it.

= Record a modification date

Holotyp never changes a note by itself. When a revision is worth noting, run #cmd[Set Modification Date to Today]: it writes `modified` in the declaration, which the header of the compiled note displays.
