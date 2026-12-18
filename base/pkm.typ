// Shared document configuration. Every note imports this file.
#import "/packages/pkm/lib.typ": setup

#let (
  note, anchor, note-link, note-ref, resource-link, citation, transclude, embed, note-info,
) = setup(
  // Typst cannot recover from a missing file: use `--input pkm-manifest=off` without a manifest.
  manifest: if sys.inputs.at("pkm-manifest", default: "on") != "off" { json("/.pkm/manifest.json") },
  load: path => include path,
  base-url: sys.inputs.at("pkm-base-url", default: ""),
)
