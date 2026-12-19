// Components of the documentation (HTML target). Styles: theme/css/holotyp.css.

// Outside of the HTML target, such as when Calepin collects the headings, only the body is kept.
#let el(tag, class: none, attrs: (:), body) = context {
  if target() == "html" {
    let all = attrs
    if class != none { all.insert("class", class) }
    html.elem(tag, attrs: all, body)
  } else {
    body
  }
}

/// A command of the Command Palette.
#let cmd(body) = el("span", class: "ht-cmd")[Holotyp: #body]

/// A key, or several ones: `#keys("Ctrl", "Shift", "P")`.
#let keys(..names) = names.pos().map(name => el("kbd", name)).join([ ])

/// First paragraph of a page.
#let lead(body) = el("p", class: "ht-lead", body)

/// What a tutorial covers, at its top.
#let overview(goal: none, time: none, before: none) = el("div", class: "ht-overview", {
  for (label, value) in (([You will], goal), ([Time], time), ([Before], before)) {
    if value != none {
      el("div", class: "ht-overview-item", {
        el("span", class: "ht-overview-label", label)
        el("span", class: "ht-overview-value", value)
      })
    }
  }
})

/// Image in a frame, as an application window or a page.
#let shot(path, alt: "", caption: none, class: "ht-shot") = el("div", class: class, {
  figure(image(path, alt: alt), caption: caption, numbering: none)
})

// Icons: Lucide (ISC license), https://lucide.dev
#let _icons = (
  link: ("M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71", "M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"),
  graph: ("M8.59 13.51l6.83 3.98", "M15.41 6.51l-6.82 3.98", "M21 5a3 3 0 1 1-6 0 3 3 0 0 1 6 0z", "M9 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z", "M21 19a3 3 0 1 1-6 0 3 3 0 0 1 6 0z"),
  layers: ("M12 2 2 7l10 5 10-5-10-5z", "M2 17l10 5 10-5", "M2 12l10 5 10-5"),
  check: ("M9 11l3 3L22 4", "M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"),
  book: ("M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z", "M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"),
  search: ("M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0z", "M21 21l-4.35-4.35"),
  file: ("M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z", "M14 2v6h6", "M16 13H8", "M16 17H8"),
  rocket: ("M13 2 3 14h9l-1 8 10-12h-9l1-8z",),
  calendar: ("M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z", "M16 2v4", "M8 2v4", "M3 10h18"),
)

#let _icon(name) = el("svg", class: "ht-icon", attrs: (
  viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8",
  "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true",
), _icons.at(name).map(d => el("path", attrs: (d: d), none)).join())

/// Card that leads to a page. `tone`: "cyan", "blue" or "violet".
#let card(title, href: none, icon: none, tone: "blue", body) = el(
  if href == none { "div" } else { "a" },
  class: "ht-card ht-" + tone,
  attrs: if href == none { (:) } else { (href: href) },
  {
    if icon != none { el("span", class: "ht-card-icon", _icon(icon)) }
    el("span", class: "ht-card-title", title)
    el("span", class: "ht-card-body", body)
  },
)

#let cards(columns: 3, ..items) = el("div", class: "ht-cards ht-cols-" + str(columns), items.pos().join())

/// Two columns, such as a source and its result.
#let side-by-side(left, right) = el("div", class: "ht-split", {
  el("div", left)
  el("div", right)
})

#let button(href, primary: false, body) = el(
  "a", class: "ht-button" + if primary { " ht-primary" }, attrs: (href: href), body,
)

/// Rules of every page. The search index has no space between the cells of a table: the
/// separator, which is not displayed, keeps their words apart.
#let doc(body) = {
  show table.cell: it => context {
    if target() == "html" and it.body.func() != metadata {
      let (body, ..fields) = it.fields()
      let separated = body + [#metadata("separated")] + el("span", class: "ht-separator", attrs: ("aria-hidden": "true"), " · ")
      if body.has("children") and body.children.any(child => child == metadata("separated")) { it } else {
        table.cell(..fields, separated)
      }
    } else { it }
  }
  body
}
