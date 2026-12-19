#import "/pkm.typ": *

#note(
  schema-version: 1,
  id: "0a1b2c3d-4e5f-4607-8819-2a3b4c5d6e7f",
  title: "Half-power method",
  type: "concept",
  status: "stable",
  created: datetime(year: 2026, month: 12, day: 15),
  tags: ("vibration", "identification"),
)

#show: theme

= Principle

For light damping, the width $Delta omega$ of a
resonance peak gives the damping ratio:
$ zeta approx (Delta omega) / (2 omega_0). $

#tip-box(title: [In practice])[
  Check that several spectral lines fall
  inside the peak.
]

= Next steps

- [x] Write the principle
- [ ] Compare with curve fitting
  #due("2027-01-15") #priority("high")
