// Read-only access to the resolution manifest. No file is ever searched for here.

#let supported-version = 1

// Returns a usable manifest, empty when it is absent or of an unsupported version.
#let normalize(manifest) = {
  if manifest == none or manifest.at("version", default: none) != supported-version {
    return (notes: (:), fragments: (:), citations: none, lists: (:))
  }
  (
    notes: manifest.at("notes", default: (:)),
    fragments: manifest.at("fragments", default: (:)),
    citations: manifest.at("citations", default: none),
    lists: manifest.at("lists", default: (:)),
  )
}

// Resolves a note UUID, or a fragment `uid`, to `(id, note, anchor, anchor-info)`.  Returns `none` if the target is unknown.
#let resolve(manifest, id, anchor) = {
  if id in manifest.fragments and anchor == none {
    let fragment = manifest.fragments.at(id)
    (id, anchor) = (fragment.note, fragment.anchor)
  }
  let note = manifest.notes.at(id, default: none)
  if note == none { return none }
  let info = none
  if anchor != none {
    info = note.at("anchors", default: (:)).at(anchor, default: none)
    if info == none { return none }
  }
  (id: id, note: note, anchor: anchor, anchor-info: info)
}

// Name of a list in the manifest, from the arguments of `note-list`. The engine builds the same one:
// see `listKey` in `src/resolution/note-list.ts`.
#let list-key(filters, sort) = {
  let escape(value) = {
    let text = if type(value) == str { value } else { repr(value) }
    text.replace("%", "%25").replace("&", "%26").replace(",", "%2C")
  }
  let parts = ()
  for (name, value) in filters {
    let values = if value == none { () } else if type(value) == array { value } else { (value,) }
    if values.len() > 0 { parts.push(name + "=" + values.map(escape).join(",")) }
  }
  (..parts, "sort=" + if type(sort) == str { sort } else { repr(sort) }).join("&")
}

// Whether a note includes itself, directly or not.
#let is-circular(manifest, id) = {
  let includes(id) = manifest.notes.at(id, default: (:)).at("includes", default: ())
  let seen = ()
  let pending = includes(id)
  while pending.len() > 0 {
    let current = pending.pop()
    if current == id { return true }
    if current not in seen {
      seen.push(current)
      pending += includes(current)
    }
  }
  false
}
