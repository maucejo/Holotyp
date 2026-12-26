#import "/.calepin/calepin.typ" as calepin
#import "/_lib/ui.typ": *
#show: doc

#set document(title: [Write a report from your notes])
#metadata((title: "Write a report from your notes", description: "A tutorial: include sections of notes in a composite document and export it to PDF.")) <website-metadata>

#calepin.setup(fenced-chunks: false)

#title()

#overview(
  goal: [assemble parts of your notes in a report, and export it to PDF],
  time: [about 15 minutes],
  before: [follow #link("first-base.html")[the first tutorial], and install Tinymist or the `typst` command],
)

= Prepare the notes

In _Resonance_, add a section that contains a _fragment_. A fragment is a block of content with a name, that you can include alone:

```typst
= Natural frequency

#anchor("natural-frequency")[
  The natural angular frequency of a mass $m$ on a spring of
  stiffness $k$ is
  $ omega_0 = sqrt(k / m). $
]
```

In _Damping ratio_, add a section:

```typst
#anchor("half-power")
= Half-power method

For light damping, the ratio is read from the width $Delta omega$ of
the peak, at $1 \/ sqrt(2)$ of its height:
$ xi approx (Delta omega) / (2 omega_0). $

#tip-box(title: [In practice])[
  Check that several spectral lines fall inside the peak before
  trusting the estimate.
]

- [x] Write the definition #done("2026-12-15")
- [ ] Compare with a curve-fitting method #due("2027-01-15") #priority("high")
```

Save both files.

= Create the document

Run #cmd[Create Note], choose `composite` and enter the title _Vibration report_. The template of composite documents displays an outline. Fill in the abstract:

```typst
#show: theme.with(
  abstract: [This report recalls what governs the response of a lightly
    damped structure, and how to measure its damping.],
  toc: true,
)

= Background
```

= Include a section

+ Place the cursor below the heading _Background_.
+ Run #cmd[Include a Note in Document...].
+ Choose _Resonance_, then its section _Definition_.
+ Choose *Integrate into the document*.

Holotyp inserts this line, where `offset: 1` places the included heading under _Background_:

```typst
#transclude("6f1d2c3b-8a47-4e15-9b60-2c7d8e9f0a11", anchor: "definition", offset: 1)
```

If you choose a section that has no anchor yet, Holotyp adds one to its note.

= Include an excerpt

Run the command again. Choose _Resonance_, the fragment `natural-frequency`, and this time *Present as an excerpt*. The fragment is set apart from the text, with a link to the note it comes from:

```typst
#embed("6f1d2c3b-8a47-4e15-9b60-2c7d8e9f0a11", anchor: "natural-frequency")
```

Finally, add a heading `= Method` and integrate the section _Half-power method_ below it.

= Check the document

Run #cmd[Preview Note]. Headings and equations are numbered as if you had written everything in the report:

#shot("/assets/examples/report.png", class: "ht-page", alt: "Compiled report with an abstract, an outline, included sections and an excerpt", caption: [The compiled report. It also has an author, a tag and a citation, which the #link("literature.html")[next tutorial] explains.])

The *Dependencies* view lists the notes that the report includes. Open _Damping ratio_: the same view shows, the other way round, the documents that include it.

Once you have read the report, run #cmd[Mark as Reviewed]: Holotyp will tell you #link("../guides/composite-documents.html#review")[which included parts change later].

= Export to PDF

+ Run #cmd[Export Note to PDF...].
+ Choose *Remove the links to notes* if you intend to share the document. Their text remains, but they no longer point to your VSCode.
+ Choose where to save the file.

= What you have learned

A correction in a note now reaches every document that includes it. Read #link("../guides/composite-documents.html")[Composite documents] for more about inclusions, and #link("../guides/appearance.html")[Appearance] to change the design of the report.
