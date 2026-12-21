// Markers placed in documents, and extraction of notes, sections and fragments.
//
// Every construct of the package produces a `metadata` element whose value holds
// a `pkm` key, either alone or as the first child of a sequence.

#let sequence = [a *b*].func()
#let styled = text(red)[a].func()

#let mark(kind, ..fields) = [#metadata((pkm: kind, ..fields.named()))#label("pkm-" + kind)]

#let _is-mark(it) = {
  it.func() == metadata and type(it.value) == dictionary and "pkm" in it.value
}

/// Value of the marker that opens `it`, or `none` if it is not a package construct.
#let mark-of(it) = {
  if _is-mark(it) { return it.value }
  if it.func() == sequence and it.children.len() > 0 and _is-mark(it.children.first()) {
    return it.children.first().value
  }
  none
}

/// Records the source note in an anchor, so that it stays identifiable in the host.
#let _tag(it, note) = {
  let value = mark-of(it)
  if value == none or value.pkm != "anchor" or value.note != none { return it }
  let rest = if it.func() == sequence { it.children.slice(1).join() }
  mark("anchor", ..value, note: note) + rest
}

#let _is-presentation(value) = value != none and value.pkm in ("theme", "appendix")

/// Top-level elements of a note, without its global styles.
///
/// A top-level `set` or `show` rule wraps everything up to the end of the file, so
/// it appears as a styled last child. `theme` and `appendix` give access to the content they
/// style. Locally styled content does not come last, as it is followed at least by the final line break.
#let _top-level(body) = {
  if body.func() == styled { return _top-level(body.child) }
  let value = mark-of(body)
  if _is-presentation(value) { return _top-level(value.body) }
  if body.func() != sequence { return (body,) }
  let children = body.children
  if children.len() > 0 {
    let tail = children.last()
    let value = mark-of(tail)
    if tail.func() == styled or _is-presentation(value) {
      children = children.slice(0, -1) + _top-level(tail)
    }
  }
  children
}

#let _is-blank(it) = it.func() in ([ ].func(), parbreak) or it == []

#let _is-section-anchor(it) = {
  let value = mark-of(it)
  value != none and value.pkm == "anchor" and not value.fragment
}

#let _level(it) = it.at("level", default: it.at("depth", default: 1))

#let _section(children, start) = {
  let head = start + 1
  while head < children.len() and _is-blank(children.at(head)) { head += 1 }
  if head == children.len() or children.at(head).func() != heading { return none }
  let level = _level(children.at(head))
  let end = head + 1
  while end < children.len() {
    let it = children.at(end)
    if it.func() == heading and _level(it) <= level { break }
    end += 1
  }
  // An anchor placed just before the next heading belongs to the next section.
  if end < children.len() {
    while _is-blank(children.at(end - 1)) or _is-section-anchor(children.at(end - 1)) { end -= 1 }
  }
  children.slice(start, end)
}

/// Extracts a whole note (`anchor: none`), a section or a fragment from the content
/// of a note file. Returns `none` if the anchor is not found.
#let extract(body, note, anchor) = {
  let children = _top-level(body)
  if anchor == none {
    // The declaration and the bibliography belong to the standalone document.
    children = children.filter(it => {
      let value = mark-of(it)
      it.func() != bibliography and (value == none or value.pkm != "note")
    })
  } else {
    let start = children.position(it => {
      let value = mark-of(it)
      value != none and value.pkm == "anchor" and value.id == anchor
    })
    if start == none { return none }
    children = if mark-of(children.at(start)).fragment {
      (children.at(start),)
    } else {
      // A bibliography at the end of the note is part of its last section, but belongs to the
      // standalone document, as with a whole note.
      let section = _section(children, start)
      if section != none { section.filter(it => it.func() != bibliography) }
    }
    if children == none { return none }
  }
  children.map(it => _tag(it, note)).join()
}
