// Public entry point of the `pkm` package. See internal_docs/package-specification.md.

#import "src/content.typ": extract, mark
#import "src/theme.typ": appendix, custom-themed, default-header, default-theme, themed
#import "src/style.typ": callout, done, due, format-date, priority, words
#import "src/manifest.typ": is-circular, list-key, normalize, resolve

/// Marker in place of a reference. `message` is a text, or a function that receives the words of
/// the language.
#let _problem(message) = context box(
  stroke: 0.5pt + red,
  inset: (x: 2pt),
  outset: (y: 2pt),
  text(red, if type(message) == function { message(words()) } else { message }),
)

#let _unresolved(id, anchor) = _problem(
  words => words.unresolved + id + if anchor != none { "#" + anchor },
)

// Styles of bibliography that write `[1]` and leave out the supplement of a citation. The first one
// is that of `theme`.
#let _styles-without-supplement = (
  "elsevier-with-titles", "elsevier-vancouver", "springer-basic", "springer-mathphys", "american-physics-society",
)

/// Builds the API of a knowledge base. Called once, in `/pkm.typ`.
///
/// - manifest (dictionary, none): content of `.pkm/manifest.json`.
/// - load (function): `path => include path`, written in `/pkm.typ` because `/` refers to the package root inside a package.
/// - base-url (str): prefix of relative destinations in external links.
/// - note-url (str, none): prefix of the links to notes without a destination, followed by the identifier.
/// - link-color (color, none): color of links. `none` keeps that of the text.
/// - fonts (dictionary): font families of the base, by usage: `body`, `raw` and `math`.
///   `theme.with(fonts: ..)` changes some of them for a document.
///   Each one is a name or an array of names, by order of preference.
/// - lang (str, none): language of the documents that use `theme`, such as `"fr"`.
/// - author (str, array, none): author of the notes that do not declare one, displayed by `theme`.
/// - toc (bool, int): whether `theme` displays an outline, or its number of levels.
/// - types (dictionary): label and color of types of notes: `(name: (label: .., color: ..))`.
/// - note-header (auto, function, none): displays a note's metadata. `none` displays nothing.
/// - theme (auto, function): design applied by `#show: theme`. `auto` is that of Holotyp; a
///   function `(note, body) => content` replaces it.
#let setup(
  manifest: none,
  load: none,
  base-url: "",
  note-url: none,
  link-color: rgb("#1a5fb4"),
  fonts: (:),
  lang: none,
  author: none,
  toc: false,
  types: (:),
  note-header: auto,
  theme: auto,
) = {
  let manifest = normalize(manifest)
  assert(
    theme == auto or type(theme) == function,
    message: "theme must be auto or a function (note, body) => content",
  )
  let design = theme

  let check-fonts(fonts) = {
    assert(type(fonts) == dictionary, message: "fonts must be a dictionary, such as (body: \"Lato\")")
    for usage in fonts.keys() {
      assert(usage in ("body", "raw", "math"), message: "unknown font usage: " + usage)
    }
  }
  check-fonts(fonts)

  // Applies fonts, by usage. Usages without a font keep that of the document.
  let with-fonts(fonts, body) = {
    show: it => if "body" in fonts { set text(font: fonts.body); it } else { it }
    show: it => if "raw" in fonts { show raw: set text(font: fonts.raw); it } else { it }
    show: it => if "math" in fonts {
      // An equation cannot be typeset without a math font.
      let families = if type(fonts.math) == array { fonts.math } else { (fonts.math,) }
      show math.equation: set text(font: (..families, "New Computer Modern Math"))
      it
    } else { it }
    body
  }

  // Presentation of a standalone note, applied with `#show: theme`, or `#show: theme.with(..)`
  // to change an option. The marker gives inclusions access to the content without its
  // presentation.
  let theme(body, ..options) = {
    mark("theme", body: body)
    let options = (
      (lang: lang, default-author: author, toc: toc, types: types, note-header: note-header)
        + options.named()
    )
    // The document changes only the usages it gives: the others keep the fonts of the base.
    let own-fonts = options.at("fonts", default: (:))
    check-fonts(own-fonts)
    options.fonts = fonts + own-fonts
    show: with-fonts.with(options.fonts)
    // A design of the base also receives the options that `themed` does not know.
    show: if design == auto { themed.with(..options) } else { custom-themed.with(design, ..options) }
    body
  }

  let absolute(destination) = {
    if destination.contains(regex("^[a-zA-Z][a-zA-Z0-9+.-]*:")) { destination } else {
      base-url + destination
    }
  }

  let colored-link(destination, body) = link(
    destination,
    if link-color != none { text(link-color, body) } else { body },
  )

  // Address of a target outside the current document, or `none`.
  let address(target) = {
    let destination = target.note.at("destination", default: none)
    let base = if destination != none { absolute(destination) } else if note-url not in (none, "") {
      note-url + target.id
    }
    if base != none { base + if target.anchor != none { "#" + target.anchor } }
  }

  // Location of the target in the current document. Requires context.
  let locate(target) = {
    let main = query(<pkm-note>).at(0, default: none)
    let is-main = main != none and main.value.meta.at("id", default: none) == target.id
    let candidates = if target.anchor == none {
      if is-main { return main.location() }
      query(<pkm-inclusion>).filter(it => it.value.note == target.id and it.value.anchor == none)
    } else {
      query(<pkm-anchor>).filter(it => (
        it.value.id == target.anchor
          and (it.value.note == target.id or (it.value.note == none and is-main))
      ))
    }
    if candidates.len() > 0 { candidates.first().location() }
  }

  let link-to(target, body) = context {
    let location = locate(target)
    let destination = if location != none { location } else { address(target) }
    if destination != none { colored-link(destination, body) } else { body }
  }

  let label-of(target) = {
    target.note.title
    if target.anchor != none {
      ", " + target.anchor-info.at("title", default: target.anchor)
    }
  }

  // Attribution of embedded content: never links back to the embedded copy itself.
  let source-link(target) = {
    let destination = address(target)
    if destination != none { colored-link(destination, label-of(target)) } else { label-of(target) }
  }

  let note(..args) = {
    let meta = args.named()
    mark("note", meta: meta)
    // `theme` displays the header itself: content placed before it would be alone on a page.
    if note-header != none {
      context if query(<pkm-theme>).len() == 0 {
        with-fonts(fonts, if note-header == auto { default-header(meta) } else { note-header(meta) })
      }
    }
  }

  let anchor(id, uid: none, ..body) = {
    let fragment = body.pos().len() > 0
    mark("anchor", id: id, uid: uid, note: none, fragment: fragment)
    if fragment { body.pos().first() }
  }

  let note-link(id, anchor: none, ..body) = {
    let target = resolve(manifest, id, anchor)
    let body = body.pos().at(0, default: none)
    if target != none {
      link-to(target, if body != none { body } else { target.note.title })
    } else {
      if body != none { body + [ ] }
      _unresolved(id, anchor)
    }
  }

  let note-ref(id, anchor: none) = {
    let target = resolve(manifest, id, anchor)
    if target != none { link-to(target, label-of(target)) } else { _unresolved(id, anchor) }
  }

  // Folders of the included notes being displayed, innermost last. Relative paths are written
  // from the folder of their note, which Typst links do not know.
  let folders = state("pkm-folders", ())
  let folder-of(path) = path.split("/").slice(0, -1).join("/")

  // Folder of the note being displayed, or `none` if it is unknown. Requires context.
  let current-folder() = {
    let stack = folders.get()
    if stack.len() > 0 { return stack.last() }
    let main = query(<pkm-note>).at(0, default: none)
    let id = if main != none { main.value.meta.at("id", default: none) }
    let note = if type(id) == str { manifest.notes.at(id, default: none) }
    if note != none { folder-of(note.path) }
  }

  // Path from the root of a file of the base, as Typst resolves it. Requires context.
  let from-root(path) = {
    if path.contains(regex("^[a-zA-Z][a-zA-Z0-9+.-]*:")) { return path }
    if path.starts-with("/") { return path.trim("/", at: start) }
    let folder = current-folder()
    if folder == none { return path }
    let segments = folder.split("/").filter(it => it != "")
    for segment in path.split("/") {
      if segment == ".." { if segments.len() > 0 { let _ = segments.pop() } } else if segment not in ("", ".") {
        segments.push(segment)
      }
    }
    segments.join("/")
  }

  let resource-link(path, ..body) = context colored-link(
    absolute(from-root(path)),
    body.pos().at(0, default: path.split("/").last()),
  )

  // `supplement` locates the cited passage, such as `[p. 12]`.
  let citation(key, supplement: none) = context {
    let known = manifest.citations == none or key in manifest.citations
    let bibliographies = query(bibliography)
    if not known or bibliographies.len() == 0 {
      return _problem(key + if supplement != none { ", " + supplement })
    }
    // IEEE writes `[1, p. 12]`, with the same numbers.
    let is-lost = supplement != none and bibliographies.first().style in _styles-without-supplement
    set cite(style: "ieee") if is-lost and cite.style == auto
    cite(label(key), supplement: supplement)
  }

  // Passes the target and its content to `render`, or displays a marker.
  let include-target(id, anchor, render) = {
    let target = resolve(manifest, id, anchor)
    if target == none or load == none { return _unresolved(id, anchor) }
    if is-circular(manifest, target.id) {
      return _problem(words => words.circular + target.note.title)
    }
    let body = extract(load("/" + target.note.path), target.id, target.anchor)
    if body == none { return _unresolved(id, anchor) }
    let folder = folder-of(target.note.path)
    render(target, {
      folders.update(it => it + (folder,))
      mark("inclusion", note: target.id, anchor: target.anchor)
      body
      folders.update(it => it.slice(0, -1))
    })
  }

  let transclude(id, anchor: none, offset: 0) = include-target(id, anchor, (target, body) => {
    if offset == 0 { return body }
    mark("group")
    context {
      set heading(offset: heading.offset + offset)
      body
    }
  })

  let embed(id, anchor: none) = include-target(id, anchor, (target, body) => block(
    width: 100%,
    stroke: (left: 2pt + gray),
    inset: (left: 1em, y: 0.5em),
    {
      {
        set heading(numbering: none, outlined: false, bookmarked: false)
        body
      }
      // `align(end, ..)` would drop its content in HTML export.
      set align(end)
      set text(0.85em)
      source-link(target)
    },
  ))

  let note-info(id, fields: ("type", "status", "tags")) = {
    let target = resolve(manifest, id, none)
    if target == none { return _unresolved(id, none) }
    let rows = fields
      .map(field => (field, target.note.at(field, default: none)))
      .filter(((_, value)) => value not in (none, "", ()))
    strong(target.note.title)
    terms(..rows.map(((field, value)) => terms.item(
      field,
      if type(value) == array { value.join(", ") } else { str(value) },
    )))
  }

  // Notes that match every filter, as links. The engine computes the list and writes it in the
  // manifest: it follows the notes that are saved.
  let note-list(project: none, tag: none, type: none, status: none, sort: "title", limit: none, fields: ()) = context {
    let key = list-key((project: project, tag: tag, type: type, status: status), sort)
    let ids = manifest.lists.at(key, default: none)
    if ids == none { return _problem(words => words.list) }
    let main = query(<pkm-note>).at(0, default: none)
    let own = if main != none { main.value.meta.at("id", default: none) }
    let ids = ids.filter(id => id != own and id in manifest.notes)
    if limit != none { ids = ids.slice(0, calc.min(limit, ids.len())) }
    if ids.len() == 0 { return emph(words().no-notes) }
    list(..ids.map(id => {
      let note = manifest.notes.at(id)
      link-to((id: id, note: note, anchor: none, anchor-info: none), note.title)
      let details = fields
        .map(field => {
          let value = note.at(field, default: none)
          if value in (none, "", ()) { return none }
          if field in ("created", "modified") { format-date(value) } else if std.type(value) == array { value.join(", ") } else { str(value) }
        })
        .filter(detail => detail != none)
      if details.len() > 0 { text(luma(90), [ #sym.dash.en #details.join([ #sym.dot.c ])]) }
    }))
  }

  (
    note: note,
    anchor: anchor,
    note-link: note-link,
    note-ref: note-ref,
    resource-link: resource-link,
    citation: citation,
    transclude: transclude,
    embed: embed,
    note-info: note-info,
    note-list: note-list,
    due: due,
    priority: priority,
    done: done,
    theme: theme,
    appendix: appendix,
    info-box: callout.with("info"),
    tip-box: callout.with("tip"),
    warning-box: callout.with("warning"),
    important-box: callout.with("important"),
    proof-box: callout.with("proof"),
    question-box: callout.with("question"),
  )
}
