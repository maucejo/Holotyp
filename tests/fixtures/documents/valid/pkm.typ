// Temporary stub of the `pkm` package: signatures from the specification, without resolution.
#let _marker(kind, target, anchor) = {
  box(stroke: 0.5pt, inset: 2pt)[#kind: #target#if anchor != none [ \##anchor]]
}
#let note(..args) = metadata((pkm: "note", ..args.named()))
#let anchor(id, uid: none, ..body) = {
  metadata((pkm: "anchor", id: id, uid: uid))
  body.pos().at(0, default: none)
}
#let note-link(id, anchor: none, ..body) = body.pos().at(0, default: _marker("note", id, anchor))
#let note-ref(id, anchor: none) = _marker("note", id, anchor)
#let resource-link(path, ..body) = body.pos().at(0, default: _marker("resource", path, none))
#let citation(key) = _marker("citation", key, none)
#let transclude(id, anchor: none) = _marker("transclude", id, anchor)
#let embed(id, anchor: none) = _marker("embed", id, anchor)
