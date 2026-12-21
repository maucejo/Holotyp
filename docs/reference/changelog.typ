#import "/.calepin/calepin.typ" as calepin
#import "/_lib/ui.typ": *
#import "@preview/cmarker:0.1.6"
#show: doc

#set document(title: [Changelog])
#metadata((title: "Changelog", description: "What changes in each version of Holotyp.")) <website-metadata>

#calepin.setup(fenced-chunks: false)

#title()

// The changelog of the extension, `CHANGELOG.md` at the root of the repository, is the only source:
// `docs/CHANGELOG.md` links to it. Its first line, the title, is replaced by that of the page.
#let changelog = read("/CHANGELOG.md").split("\n").slice(1).join("\n")
#cmarker.render(changelog, h1-level: 0)
