#import "/.calepin/calepin.typ" as calepin
#import "/_lib/ui.typ": *
#show: doc

#set document(title: [Why Typst?])
#metadata((title: "Why Typst?", description: "Why Holotyp writes notes in Typst rather than Markdown, and what this choice costs.")) <website-metadata>

#calepin.setup(fenced-chunks: false)

#title()

#lead[Most note-taking tools store notes in Markdown. Holotyp uses Typst instead. This page explains why, and what you give up in exchange.]

= A note is also a document

In Holotyp, a note is not only a piece of text in a knowledge base: it is a document you can print, send or publish, and a part of larger documents. Markdown was designed for the web and for short texts. Turning it into a well-typeset PDF needs other tools, such as Pandoc and LaTeX, and each of them understands a slightly different Markdown.

Typst is a typesetting language. The same file gives a page ready to share, in a fraction of a second, with what scientific and technical writing needs:

- equations, with numbering and references;
- figures, tables and their captions;
- numbered headings and cross-references;
- a bibliography from BibTeX or Hayagriva files, with any citation style.

= One language for everything

A Markdown note usually mixes several languages: YAML for the metadata at the top, Markdown for the text, and the syntax of the application for links (`[[...]]`), embeds or queries. Each application extends Markdown its own way, so a note written for one is not quite valid in another.

In Holotyp, everything is Typst:

#side-by-side(
  [
    *Markdown, as in many tools*

    ```md
    ---
    id: a2b3c4d5
    title: Damping ratio
    tags: [vibration]
    ---

    See [[Half-power method]].

    ![[Modal analysis#Definition]]
    ```
  ],
  [
    *Typst, in Holotyp*

    ```typst
    #note(
      id: "a2b3c4d5-…",
      title: "Damping ratio",
      tags: ("vibration",),
    )

    See #note-ref("e5f6a7b8-…").

    #transclude(
      "c3d4…",
      anchor: "definition",
    )
    ```
  ],
)

The declaration, the links and the inclusions are ordinary Typst function calls, provided by the `pkm` package. The Typst compiler checks them like any other code, and your editor completes them.

= Notes that compose

Holotyp builds reports and articles from notes with #link("../guides/composite-documents.html")[inclusions]: a whole note, a section or a fragment. In Typst, an included part becomes real content of the document that receives it. It takes the fonts, the numbering of headings and equations, and the bibliography of that document. Markdown "embeds" are a feature of each application: they display one note inside another, but they do not make a typeset document.

= A language you can program

Typst has variables, functions and packages. You can:

- define your own boxes, layouts or shortcuts in `pkm.typ`, and use them in every note;
- replace the whole #link("../guides/appearance.html#own-theme")[design of the notes] with your own function;
- use any package of #link("https://typst.app/universe")[Typst Universe], for example to draw diagrams or plots in a note.

Holotyp still reads your metadata without running your code, with the official Typst parser. This keeps the index fast and safe, and is why values in a `note` declaration are written directly.

= Notes that do not depend on Holotyp

Typst is open source and is a single program, with no TeX distribution to install. Your notes compile with the `typst` command, without VSCode and without Holotyp: to find the notes that a reference or an inclusion targets, Typst reads the manifest that Holotyp keeps in `.pkm/`, next to your notes. Even without it, a note still compiles, and its references are only marked as unresolved (see #link("../guides/preview-export.html")[Preview and export]). Your knowledge base stays a folder of plain text files, which you can version with Git.

= What you give up

Markdown remains the better choice in some situations, and it is fair to say so:

- *It is everywhere.* GitHub, chat applications and mobile note apps display Markdown. A `.typ` file is readable as text, but it is only pretty once compiled.
- *It is simpler.* Typst is easy to start with, but its functions and its scripting take longer to master than Markdown.
- *Fewer tools.* There are fewer editors and mobile applications for Typst, so quick capture on a phone is harder.

To share a note with someone who does not use Typst, #link("../guides/preview-export.html")[export it to PDF].

If your notes are short and mostly read on screen, Markdown tools serve you well. If they turn into reports, articles, courses or theses, and contain equations, figures and references, Typst makes each note a document from the start. Holotyp was made for that case.
