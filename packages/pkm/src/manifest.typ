// Read-only access to the resolution manifest. No file is ever searched for here.

#let supported-version = 1

/// Returns a usable manifest, empty when it is absent or of an unsupported version.
#let normalize(manifest) = {
  if manifest == none or manifest.at("version", default: none) != supported-version {
    return (notes: (:), fragments: (:), citations: none)
  }
  (
    notes: manifest.at("notes", default: (:)),
    fragments: manifest.at("fragments", default: (:)),
    citations: manifest.at("citations", default: none),
  )
}

/// Resolves a note UUID, or a fragment `uid`, to `(id, note, anchor, anchor-info)`.
/// Returns `none` if the target is unknown.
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

/// Whether a note includes itself, directly or not.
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
