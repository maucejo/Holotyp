// expect: PKM406
#import "/pkm.typ": *

#note(
  schema-version: 1,
  id: "3f2b8c1e-7a4d-4e9b-9c55-1d2e3f4a5b6c",
  title: "Title",
  type: "concept",
  status: "draft",
  created: datetime(year: 2026, month: 12, day: 18),
)

#anchor("s")
= Section

= Other

#transclude("3f2b8c1e-7a4d-4e9b-9c55-1d2e3f4a5b6c", anchor: "s")
