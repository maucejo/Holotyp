// A comment may precede the declaration.
#import "/pkm.typ": *

#note(
  schema-version: 1,
  id: "8d0f6a52-1b3c-4f7e-a2d4-6e5f4c3b2a19",
  title: "Proper Complex Gaussian Processes",
  type: "concept",
  status: "stable",
  created: datetime(year: 2026, month: 12, day: 1),
  modified: datetime(day: 18, month: 12, year: 2026), // any order
  tags: ("gaussian processes",),
  aliases: ("PCGP", "\"proper\" processes"),
  description: "Definition and properties, Karhunen–Loève expansion.",
  projects: ("b7c1d9e4-52af-4c36-8e0b-90a1b2c3d4e5",),
  relations: (extends: ("3f2b8c1e-7a4d-4e9b-9c55-1d2e3f4a5b6c",)),
  extra: (read: true, score: -1.5, "free key": none, sources: (), misc: (:)),
)

= Definition

This section has no anchor: it cannot be referenced.

#anchor("covariance")
// A comment may separate the anchor from the heading.
== Covariance and pseudo-covariance

$ k(x, x') = EE[f(x) overline(f(x'))] $

=== Subsection

It is part of the `covariance` section.

== _Properness_ property

#anchor("main-result", uid: "e1a2b3c4-d5e6-4f70-8a9b-a0b1c2d3e4f5")[
  The pseudo-covariance of a proper process is zero.
]
