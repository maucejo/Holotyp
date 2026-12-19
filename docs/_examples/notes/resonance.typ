#import "/pkm.typ": *

#note(
  schema-version: 1,
  id: "6f1d2c3b-8a47-4e15-9b60-2c7d8e9f0a11",
  title: "Resonance",
  type: "concept",
  status: "stable",
  created: datetime(year: 2026, month: 12, day: 14),
  tags: ("vibration",),
  aliases: ("resonant response",),
  projects: ("d4e5f6a7-1b2c-4d3e-8f90-a1b2c3d4e5f6",),
)

#show: theme

#anchor("definition")
= Definition

A structure resonates when it is excited near one of its natural frequencies. The response is then limited only by damping.

= Natural frequency

#anchor("natural-frequency")[
  The natural angular frequency of a mass $m$ on a spring of stiffness $k$ is
  $ omega_0 = sqrt(k / m). $
]

= Consequences

#warning-box[
  Without damping, the linear model predicts an unbounded response at $omega = omega_0$.
]
