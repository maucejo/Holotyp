// Colors and words of the design, and elements that depend on them.

#let _palette(primary, secondary) = (primary: rgb(primary), secondary: rgb(secondary))

/// Colors of a note by type. The last ones are not standard types, but are common in notes.
/// Each type has its own hue. On white, and on the light background of tags and of the abstract,
/// both colors have a contrast of at least 5:1, above the 4.5:1 of WCAG AA.
#let _palettes = (
  concept: _palette("#3949ab", "#4f5fb8"),
  literature: _palette("#00695c", "#1f7a6e"),
  capture: _palette("#9a4a00", "#a8580f"),
  daily: _palette("#2e6b1f", "#3f7a30"),
  project: _palette("#455a64", "#566b75"),
  composite: _palette("#7b1fa2", "#8a3cad"),
  research: _palette("#a3164f", "#b02f62"),
  technical: _palette("#00687f", "#13788f"),
  method: _palette("#6d4c41", "#7c5b50"),
  teaching: _palette("#1557b0", "#2a67bc"),
  collaboration: _palette("#5c6300", "#6b7210"),
)
#let _default-palette = _palette("#616161", "#6e6e6e")

#let _words = (
  en: (
    types: (
      concept: "Concept",
      literature: "Reading note",
      capture: "Capture",
      daily: "Daily note",
      project: "Project",
      composite: "Synthesis",
      research: "Research note",
      technical: "Technical note",
      method: "Method note",
      teaching: "Teaching",
      collaboration: "Collaboration",
    ),
    created: "Created on",
    modified: "Modified on",
    unresolved: "Unresolved: ",
    circular: "Circular inclusion: ",
    date: "[year]-[month]-[day]",
    draft: "Draft",
    archived: "Archived",
    due: "Due ",
    done: "Done on ",
    priorities: (high: "High priority", low: "Low priority"),
    abstract: "Abstract",
    contents: "Contents",
    appendix: "Appendix",
    boxes: (
      info: "Note",
      tip: "Tip",
      warning: "Warning",
      important: "Important",
      proof: "Proof",
      question: "Question",
    ),
  ),
  fr: (
    types: (
      concept: "Concept",
      literature: "Note de lecture",
      capture: "Capture",
      daily: "Note quotidienne",
      project: "Projet",
      composite: "Synthèse",
      research: "Note de recherche",
      technical: "Note technique",
      method: "Note méthodologique",
      teaching: "Enseignement",
      collaboration: "Collaboration",
    ),
    created: "Créé le",
    modified: "Modifié le",
    unresolved: "Introuvable : ",
    circular: "Inclusion circulaire : ",
    date: "[day]/[month]/[year]",
    draft: "Brouillon",
    archived: "Archivé",
    due: "Échéance : ",
    done: "Fait le ",
    priorities: (high: "Priorité haute", low: "Priorité basse"),
    abstract: "Résumé",
    contents: "Sommaire",
    appendix: "Annexe",
    boxes: (
      info: "Note",
      tip: "Astuce",
      warning: "Attention",
      important: "Important",
      proof: "Démonstration",
      question: "Question",
    ),
  ),
)

/// Words in the language of the text, or in English. Requires context.
#let words() = _words.at(text.lang, default: _words.en)

/// Whether the document is exported to HTML, where pages do not exist. Requires context.
#let is-html() = {
  // `target` only exists when HTML export is enabled.
  let target = dictionary(std).at("target", default: none)
  target != none and target() == "html"
}

/// Name and colors of a type of note. Requires context.
///
/// - custom (dictionary): types of the base: `(name: (label: .., color: ..))`.
#let type-style(name, custom) = {
  let name = if type(name) == str { name } else { "" }
  let chosen = custom.at(name, default: (:))
  let palette = _palettes.at(name, default: _default-palette)
  if "color" in chosen {
    // Close to the primary color, so that a dark enough color stays readable.
    palette = (primary: chosen.color, secondary: chosen.color.lighten(12%))
  }
  let letters = name.clusters()
  let capitalized = if letters.len() > 0 { upper(letters.first()) + letters.slice(1).join() }
  let label = words().types.at(name, default: capitalized)
  (label: chosen.at("label", default: label), ..palette)
}

#let _box-colors = (
  info: rgb("#1d90d0"),
  tip: rgb("#00a651"),
  warning: rgb("#f07c00"),
  important: rgb("#f74242"),
  proof: rgb("#239dad"),
  question: rgb("#9b30b0"),
)

#let _image(name, color, size: 1em) = {
  let svg = read("icons/" + name + ".svg").replace("<svg ", "<svg fill=\"" + color.to-hex() + "\" ")
  image(bytes(svg), format: "svg", height: size)
}

#let _icon(name, color) = box(baseline: 0.15em, _image(name, color))

#let _icon-size = 1.15em

/// Box with a colored title. `kind` gives the color, the icon and the default title.
#let callout(kind, title: auto, body) = {
  let color = _box-colors.at(kind)
  let dark = color.darken(20%)
  let heading = context {
    set text(dark, weight: "bold")
    if title == auto { words().boxes.at(kind) } else { title }
  }
  context if is-html() { block(_icon(kind, dark) + [~~] + heading + parbreak() + body) } else {
    block(
      width: 100%,
      fill: color.lighten(92%),
      radius: 0.5em,
      inset: (x: 1.1em, y: 0.95em),
      // The header of a grid is never left alone at the bottom of a page. A sticky block would
      // always move the box to the next page.
      grid(
        columns: (auto, 1fr),
        column-gutter: 0.8em,
        row-gutter: 0.7em,
        // The icon is centered on the first line of the title.
        grid.header(repeat: false, _image(kind, dark, size: _icon-size), context {
          let line = measure(text(weight: "bold")[X]).height
          pad(top: (_icon-size.to-absolute() - line) / 2, heading)
        }),
        [], body,
      ),
    )
  }
}

// Details of tasks.

#let _detail(body, color: luma(90)) = if is-html() { [(#body)] } else {
  box(
    fill: color.lighten(88%),
    inset: (x: 0.45em),
    outset: (y: 0.25em),
    radius: 0.3em,
    text(0.85em, color, body),
  )
}

/// Date written `YYYY-MM-DD`, in the format of the language. Any other text is kept.
#let _date(value) = {
  let parts = if type(value) == str { value.match(regex("^(\\d{4})-(\\d{2})-(\\d{2})$")) }
  if parts == none { return [#value] }
  let (year, month, day) = parts.captures
  words().date.replace("[year]", year).replace("[month]", month).replace("[day]", day)
}

/// Date by which a task must be done: `#due("2027-01-15")`.
#let due(date) = context _detail(words().due + _date(date))

/// Date on which a task was done: `#done("2027-01-15")`.
#let done(date) = context _detail(words().done + _date(date))

/// Priority of a task: `#priority("high")`, `"normal"` or `"low"`.
#let priority(level) = context {
  let label = words().priorities.at(if type(level) == str { level } else { "" }, default: none)
  let color = if level == "high" { rgb("#c62828") } else { luma(90) }
  if label != none { _detail(label, color: color) } else if level != "normal" { _detail[#level] }
}

// `- [ ]` and `- [x]`.

#let _task(item) = {
  let body = item.body
  if body.func() != [a *b*].func() { return none }
  let children = body.children
  let start(..expected) = {
    let expected = expected.pos()
    children.len() >= expected.len() and children.slice(0, expected.len()) == expected
  }
  let (done, size) = if start(text("["), [ ], text("]")) { (false, 3) } else if start(text("["), [x], text("]")) {
    (true, 3)
  } else { return none }
  (done: done, body: children.slice(size).join())
}

#let _checkbox(done, color) = box(
  width: 0.8em,
  height: 0.8em,
  baseline: 0.08em,
  radius: 0.15em,
  stroke: 0.06em + color,
  fill: if done { color },
  if done {
    place(center + horizon, curve(
      stroke: (paint: white, thickness: 0.1em, cap: "round", join: "round"),
      curve.move((0em, 0.22em)),
      curve.line((0.16em, 0.38em)),
      curve.line((0.45em, 0em)),
    ))
  },
)

/// Displays the items of a list that start with `[ ]` or `[x]` with a checkbox.
#let with-checkboxes(color, it) = {
  let tasks = it.children.map(_task)
  if tasks.all(task => task == none) { return it }
  // The marker belongs to the list, so each item needs its own.
  let items = it.children.zip(tasks).map(((item, task)) => if task == none { list(item) } else {
    list(marker: _checkbox(task.done, color), list.item(task.body))
  })
  let spacing = if it.spacing != auto { it.spacing } else if it.tight { par.leading } else { par.spacing }
  block({
    set block(spacing: spacing)
    items.join()
  })
}
