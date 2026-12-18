// Public entry point of the `pkm` package. See docs/package-specification.md.

#import "src/content.typ": extract, mark
#import "src/manifest.typ": is-circular, normalize, resolve

#let _default-header(meta) = {
  let text = meta.at("title", default: none)
  if text != none { title(text) }
}

#let _problem(message) = box(
  stroke: 0.5pt + red,
  inset: (x: 2pt),
  outset: (y: 2pt),
  text(red, message),
)

#let _unresolved(id, anchor) = _problem(
  "Unresolved: " + id + if anchor != none { "#" + anchor },
)

/// Builds the API of a knowledge base. Called once, in `/pkm.typ`.
///
/// - manifest (dictionary, none): content of `.pkm/manifest.json`.
/// - load (function): `path => include path`, written in `/pkm.typ` because `/` refers to the package root inside a package.
/// - base-url (str): prefix of relative destinations in external links.
/// - note-header (function, none): displays a note's metadata at its declaration.
#let setup(manifest: none, load: none, base-url: "", note-header: _default-header) = {
  let manifest = normalize(manifest)

  let absolute(destination) = {
    if destination.contains(regex("^[a-zA-Z][a-zA-Z0-9+.-]*:")) { destination } else {
      base-url + destination
    }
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
    let destination = target.note.at("destination", default: none)
    if location != none {
      link(location, body)
    } else if destination != none {
      link(absolute(destination) + if target.anchor != none { "#" + target.anchor }, body)
    } else {
      body
    }
  }

  let label-of(target) = {
    target.note.title
    if target.anchor != none {
      ", " + target.anchor-info.at("title", default: target.anchor)
    }
  }

  // Attribution of embedded content: never links back to the embedded copy itself.
  let source-link(target) = {
    let destination = target.note.at("destination", default: none)
    if destination != none { link(absolute(destination), label-of(target)) } else {
      label-of(target)
    }
  }

  let note(..args) = {
    let meta = args.named()
    mark("note", meta: meta)
    if note-header != none { note-header(meta) }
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

  let resource-link(path, ..body) = link(
    absolute(path.trim("/", at: start)),
    body.pos().at(0, default: path.split("/").last()),
  )

  let citation(key) = context {
    let known = manifest.citations == none or key in manifest.citations
    if known and query(bibliography).len() > 0 { cite(label(key)) } else { _problem(key) }
  }

  // Passes the target and its content to `render`, or displays a marker.
  let include-target(id, anchor, render) = {
    let target = resolve(manifest, id, anchor)
    if target == none or load == none { return _unresolved(id, anchor) }
    if is-circular(manifest, target.id) {
      return _problem("Circular inclusion: " + target.note.title)
    }
    let body = extract(load("/" + target.note.path), target.id, target.anchor)
    if body == none { return _unresolved(id, anchor) }
    render(target, mark("inclusion", note: target.id, anchor: target.anchor) + body)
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
  )
}
