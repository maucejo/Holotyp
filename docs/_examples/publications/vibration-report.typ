#import "/pkm.typ": *

#note(
  schema-version: 1,
  id: "c9d0e1f2-3a4b-4c5d-9e6f-708192a3b4c5",
  title: "Vibration report",
  type: "composite",
  status: "draft",
  created: datetime(year: 2026, month: 12, day: 18),
  author: "Jane Doe",
  tags: ("vibration",),
  projects: ("d4e5f6a7-1b2c-4d3e-8f90-a1b2c3d4e5f6",),
)

#show: theme.with(
  abstract: [This report recalls what governs the response of a lightly damped structure, and how to measure its damping.],
  toc: true,
)

= Background

The notions below are those of #citation("rao2017").

#transclude("6f1d2c3b-8a47-4e15-9b60-2c7d8e9f0a11", anchor: "definition", offset: 1)

#embed("6f1d2c3b-8a47-4e15-9b60-2c7d8e9f0a11", anchor: "natural-frequency")

= Method

#transclude("a2b3c4d5-6e7f-4081-92a3-b4c5d6e7f809", anchor: "half-power", offset: 1)

#bibliography("/bibliography/references.bib")
