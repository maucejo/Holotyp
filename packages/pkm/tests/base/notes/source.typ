#import "/pkm.typ": *
#note(schema-version: 1, id: "source", title: "Source note", typo: 1)

INTRO #text(red)[LOCAL-STYLE]

#anchor("first")
// A comment.
= First
FIRST-BODY

== Subsection
SUB-BODY

#anchor("result", uid: "result-uid")[
  = Heading in fragment
  RESULT-BODY
]

AFTER-FRAGMENT

#set text(fill: blue)

#anchor("second")
= Second
SECOND-BODY #citation("known")

#bibliography("/refs.bib")
