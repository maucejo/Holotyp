#import "/pkm.typ": *

#note(
  schema-version: 1,
  id: "a2b3c4d5-6e7f-4081-92a3-b4c5d6e7f809",
  title: "Damping ratio",
  type: "concept",
  status: "stable",
  created: datetime(year: 2026, month: 12, day: 15),
  tags: ("vibration", "identification"),
  projects: ("d4e5f6a7-1b2c-4d3e-8f90-a1b2c3d4e5f6",),
  relations: (
    extends: ("6f1d2c3b-8a47-4e15-9b60-2c7d8e9f0a11",),
  ),
)

#show: theme

#anchor("definition")
= Definition

The damping ratio compares the damping $c$ with its critical value:
$ zeta = c / (2 sqrt(k m)). $

It controls the height of the peak described in #note-ref("6f1d2c3b-8a47-4e15-9b60-2c7d8e9f0a11", anchor: "definition").

#anchor("half-power")
= Half-power method

For light damping, the ratio is read from the width $Delta omega$ of the peak, at $1 \/ sqrt(2)$ of its height:
$ zeta approx (Delta omega) / (2 omega_0). $

#tip-box(title: [In practice])[
  Check that several spectral lines fall inside the peak before trusting the estimate.
]

- [x] Write the definition #done("2026-12-15")
- [ ] Compare with a curve-fitting method #due("2027-01-15") #priority("high")
