// Presentation of standalone documents.

#import "content.typ": mark
#import "style.typ": is-html, type-style, with-checkboxes, words

/// Header without `theme`: the title.
#let default-header(meta) = {
  let text = meta.at("title", default: none)
  if type(text) in (str, content) { title(text) }
}

// An invalid declaration must not prevent compilation: values are checked before use.
#let _names(author) = {
  let names = if type(author) == array { author } else { (author,) }
  names.filter(name => type(name) == str)
}

#let _information(meta, author, style) = {
  let words = words()
  let created = meta.at("created", default: none)
  let modified = meta.at("modified", default: none)
  let is-date(value) = type(value) == datetime and value.year() != none
  let parts = (
    _names(author).join(", "),
    if is-date(created) { box(words.created + " " + created.display(words.date)) },
    if is-date(modified) and modified != created { box(words.modified + " " + modified.display(words.date)) },
    if meta.at("status", default: none) in ("draft", "archived") { words.at(meta.status) },
  ).filter(part => part != none)
  let tags = meta.at("tags", default: ())
  let tags = if type(tags) == array { tags.filter(tag => type(tag) == str) } else { () }

  set text(style.secondary)
  if parts.len() > 0 { block(parts.join([ #sym.dot.c ])) }
  if tags.len() > 0 {
    set text(0.85em)
    block(tags.map(tag => box(
      fill: style.primary.lighten(88%),
      inset: (x: 0.5em),
      outset: (y: 0.3em),
      radius: 0.3em,
      text(style.primary, tag),
    )).join(h(0.5em, weak: true)))
  }
}

#let _rule = line(length: 100%, stroke: 0.5pt + gray)

#let _header(meta, author, style) = {
  show title: set text(1.75em / 1.7, fill: style.primary)
  show title: set block(below: 0.8em)
  set par(justify: false)
  default-header(meta)
  _information(meta, author, style)
  _rule
}

/// Title of the abstract and of the outline. It is not a heading of the document.
#let _label(body, style) = block(
  below: 0.9em,
  sticky: true,
  text(0.8em, weight: "bold", tracking: 0.08em, fill: style.primary, upper(body)),
)

#let _abstract(body, style) = block(
  width: 100%,
  above: 1.6em,
  below: 1.6em,
  fill: style.primary.lighten(94%),
  radius: 0.5em,
  inset: (x: 1.2em, y: 1.1em),
  {
    _label(words().abstract, style)
    [#body]
  },
)

/// Outline without leaders: the first level stands out, and a line links the next ones.
#let _contents(depth, style) = {
  let headings = query(heading.where(outlined: true)).filter(it => it.level <= depth)
  if headings.len() == 0 { return }
  let muted = luma(110)
  show outline.entry: it => {
    let nested = it.level > 1
    let prefix = it.prefix()
    let row = grid(
      columns: (if prefix == none { 0pt } else { 2em + 0.6em * (it.level - 1) }, 1fr, auto),
      column-gutter: (0pt, 1em),
      text(style.primary, weight: if nested { "regular" } else { "bold" }, prefix),
      text(weight: if nested { "regular" } else { "bold" }, it.body()),
      text(muted, it.page()),
    )
    block(
      width: 100%,
      above: if nested { 0pt } else { 0.9em },
      below: if nested { 0pt } else { 0.45em },
      inset: if nested { (left: 1em + 1.2em * (it.level - 2), y: 0.35em) } else { 0pt },
      outset: if nested { (left: -0.3em) } else { 0pt },
      stroke: if nested { (left: 1pt + style.primary.lighten(70%)) },
      link(it.element.location(), row),
    )
  }
  block(width: 100%, above: 1.6em, below: 1.6em, {
    _label(words().contents, style)
    outline(title: none, depth: depth)
  })
  _rule
}

/// Applies the design. The arguments given to `setup` can be changed for a document.
///
/// - toc (bool, int): displays an outline, with two levels or the given number.
/// - abstract (auto, content, none): text under the header. By default, the note's `description`.
/// - author (auto, str, array, none): by default, that of the note, or else of the base.
/// - numbering (str, function, none): numbering of headings.
/// - page (dictionary): other arguments of `set page`, such as `margin`.
#let themed(
  toc: false,
  abstract: auto,
  numbering: "1.1.",
  page: (:),
  lang: none,
  author: auto,
  default-author: none,
  types: (:),
  note-header: auto,
  fonts: (:),
  body,
) = {
  show: it => if lang != none { set text(lang: lang); it } else { it }
  context {
    let declaration = query(<pkm-note>).at(0, default: none)
    let meta = if declaration != none { declaration.value.meta } else { (:) }
    let author = if author != auto { author } else { meta.at("author", default: default-author) }
    let style = type-style(meta.at("type", default: none), types)
    let title = meta.at("title", default: none)
    let html = is-html()

    set document(title: title) if type(title) in (str, content)
    set document(author: _names(author))

    // Text
    set par(justify: true)
    set heading(numbering: numbering)
    show heading: set block(above: 1.4em, below: 0.9em)
    show heading: set text(fill: style.secondary)
    show heading.where(level: 1): set text(fill: style.primary)
    show <nonum-sec>: set heading(numbering: none)
    set list(marker: (sym.bullet, sym.triangle.filled.small.r, [–]).map(it => text(style.primary, it)))
    set enum(numbering: (..n) => text(style.primary, std.numbering("1.", ..n)))
    show list: it => if html { it } else { with-checkboxes(style.primary, it) }
    show raw.where(block: true): it => if html { it } else {
      block(width: 100%, fill: luma(246), inset: 0.8em, radius: 0.4em, it)
    }

    // Figures and equations
    show figure.where(kind: table): set figure.caption(position: top)
    set figure.caption(separator: [ -- ])
    set math.equation(numbering: (..n) => {
      // Numbers are part of the text, not of the equation.
      set text(font: fonts.body) if "body" in fonts
      std.numbering("(1a)", ..n)
    })
    show: it => if html { it } else {
      // The only online package, downloaded once by Typst. Imported here so that documents
      // without `theme` do not need it.
      import "@preview/equate:0.3.4": equate
      equate(breakable: true, sub-numbering: true, it)
    }
    show <nonum-eq>: set math.equation(numbering: none)
    set bibliography(style: "elsevier-with-titles")

    if html {
      if note-header == auto { default-header(meta) } else if note-header != none { note-header(meta) }
      let abstract = if abstract == auto { meta.at("description", default: none) } else { abstract }
      if abstract not in (none, "") { block(strong(words().abstract) + parbreak() + [#abstract]) }
      if toc != false { outline(title: words().contents, depth: if toc == true { 2 } else { toc }) }
      body
    } else {
      set std.page(
        numbering: "1",
        header: align(end, text(style.primary, style.label)),
        footer: context align(center, text(style.primary, counter(std.page).display("1"))),
      )
      set std.page(..page)

      if note-header == auto { _header(meta, author, style) } else if note-header != none {
        note-header(meta)
      }
      let description = meta.at("description", default: none)
      let abstract = if abstract == auto { description } else { abstract }
      if abstract not in (none, "") { _abstract(abstract, style) }
      if toc != false { _contents(if toc == true { 2 } else { toc }, style) }
      body
    }
  }
}

/// Options of `themed`, which `theme` also passes to the design of the base.
#let _options = (
  "toc", "abstract", "numbering", "page", "lang", "author", "default-author", "types", "note-header", "fonts",
)

/// Applies a design given to `setup(theme: ..)`: `design(note, body)`, where `note` describes the
/// note. See the presentation in internal_docs/package-specification.md.
#let custom-themed(design, body, ..options) = {
  let options = options.named()
  let lang = options.at("lang", default: none)
  show: it => if lang != none { set text(lang: lang); it } else { it }
  context {
    let declaration = query(<pkm-note>).at(0, default: none)
    let meta = if declaration != none { declaration.value.meta } else { (:) }
    let author = options.at("author", default: auto)
    let author = if author != auto { author } else {
      meta.at("author", default: options.at("default-author", default: none))
    }
    let name = meta.at("type", default: none)
    let toc = options.at("toc", default: false)
    let abstract = options.at("abstract", default: auto)
    design(
      (
        meta: meta,
        type: (name: if type(name) == str { name }, ..type-style(name, options.at("types", default: (:)))),
        author: _names(author),
        abstract: if abstract == auto { meta.at("description", default: none) } else { abstract },
        toc: if toc == true { 2 } else if type(toc) == int and toc > 0 { toc },
        html: is-html(),
        options: options,
      ),
      body,
    )
  }
}

/// The design of Holotyp, for a design that builds on it: `default-theme(note, body)`.
#let default-theme(note, body) = themed(
  ..note.options.pairs().filter(((name, _)) => name in _options).to-dict(),
  body,
)

/// Numbers what follows as appendices: `#show: appendix`.
#let appendix(body) = {
  mark("appendix", body: body)
  counter(heading).update(0)
  context {
    let number(pattern) = (..n) => numbering(pattern, counter(heading).get().first(), ..n)
    set heading(numbering: "A.1.", supplement: words().appendix)
    set math.equation(numbering: number("(A.1a)"))
    set figure(numbering: number("A.1"))
    show heading.where(level: 1): it => {
      counter(math.equation).update(0)
      counter(figure.where(kind: image)).update(0)
      counter(figure.where(kind: table)).update(0)
      counter(figure.where(kind: raw)).update(0)
      it
    }
    body
  }
}
