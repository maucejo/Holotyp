#import "/.calepin/calepin.typ" as calepin
#import "/_lib/ui.typ": *
#show: doc

#set document(title: [Build your first base])
#metadata((title: "Build your first base", description: "A tutorial: three connected notes, anchors, relations and the graph.")) <website-metadata>

#calepin.setup(fenced-chunks: false)

#title()

#overview(
  goal: [write three notes about vibrations, connect them, and explore the result],
  time: [about 20 minutes],
  before: [#link("../getting-started/installation.html")[install Holotyp]. Tinymist is useful to see the notes],
)

The subject is only an example: replace it with yours if you prefer. Identifiers are different in your base, and completion inserts them for you.

= Initialize the base

Open an empty folder in VSCode, then run #cmd[Initialize Knowledge Base].

= Write the first note

Run #cmd[Create Note], choose `concept` and enter the title _Resonance_. Add this text at the end of the file:

```typst
#anchor("definition")
= Definition

A structure resonates when it is excited near one of its natural
frequencies. The response is then limited only by damping.

= Consequences

#warning-box[
  Without damping, the linear model predicts an unbounded
  response at $omega = omega_0$.
]
```

The `anchor` line gives a stable name to the section below it. You can then refer to this section alone, even if its heading changes.

In the declaration, add a tag and an alias. An alias is another name under which search and completion find the note:

```typc
  tags: ("vibration",),
  aliases: ("resonant response",),
```

#calepin.elements.callout(kind: "warning", title: [Mind the comma])[
  In Typst, `("vibration")` is a string and `("vibration",)` is a list. A list with a single item needs the final comma. If you forget it, Holotyp reports it in the *Problems* panel.
]

= Refer to a section

Create a second `concept`, _Damping ratio_, with this text:

```typst
#anchor("definition")
= Definition

The damping ratio compares the damping $c$ with its critical value:
$ xi = c / (2 sqrt(k m)). $

It controls the height of the peak described in
```

Finish the last sentence with a reference:

+ Type `#note-ref("` and choose _Resonance_ in the list.
+ After the identifier and its closing quote, type `, anchor: "` and choose _Definition_.
+ Close the parenthesis and save.

The result looks like this, and Holotyp displays the title of the target next to the identifier:

```typst
#note-ref("6f1d2c3b-8a47-4e15-9b60-2c7d8e9f0a11", anchor: "definition").
```

Once compiled, the reference reads _Resonance, Definition_.

= Say how notes are related

A link says that a note mentions another one. A _relation_ says why. Here, the damping ratio extends the notion of resonance. Add this to the declaration of _Damping ratio_, and let completion insert the identifier between the quotes:

```typc
  relations: (
    extends: ("6f1d2c3b-8a47-4e15-9b60-2c7d8e9f0a11",),
  ),
```

= Group notes in a project

Create a note of type `project`, _Footbridge study_, and describe its goal. Then attach the two other notes to it, with one line in each declaration:

```typc
  projects: ("d4e5f6a7-1b2c-4d3e-8f90-a1b2c3d4e5f6",),
```

Between the quotes, completion only suggests projects. In the *Notes* view, run #cmd[Group Notes By...] and choose `project` to see the result. #link("../guides/projects.html")[Projects] explains what else a project gives you.

= Explore

- Open _Resonance_: the *Backlinks* view shows the relation and the link that come from _Damping ratio_.
- Run #cmd[Search Notes] and type `peak`, then `tag:vibration`.
- Run #cmd[Show Graph]. The relation is a thick line with its name, and the link a thin one.

#shot("/images/graph.png", alt: "Graph of a larger base", caption: [The same view in a larger base, with a symbol for each type of note.])

= What you have learned

You can now create notes, name their sections, refer to them, and express relations between them. In the next tutorial, you will #link("report.html")[turn these notes into a report].
