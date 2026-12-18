#!/usr/bin/env bash
# Tests of the `pkm` package. Documents are compiled to HTML, then their text is checked.
set -uo pipefail
cd "$(dirname "$0")"
repo=$(cd ../../.. && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

# use_base <folder>: copies a base and installs the package, as the extension does
use_base() {
  rm -rf "$tmp/base"
  cp -R "$1" "$tmp/base"
  cp "$repo/base/pkm.typ" "$tmp/base/pkm.typ"
  mkdir -p "$tmp/base/packages/pkm"
  cp -R "$repo/packages/pkm/lib.typ" "$repo/packages/pkm/src" "$tmp/base/packages/pkm/"
}
use_base base
failures=0
count=0
out=""

report() { # ok? description
  count=$((count + 1))
  if [ "$1" != 0 ]; then
    failures=$((failures + 1))
    echo "FAILED: $2"
  fi
}

# compile <name> <file relative to the base> [typst options]: HTML output in $out
compile() {
  name=$1
  local file=$2
  shift 2
  out=""
  if typst compile --root "$tmp/base" --features html \
    --format html "$@" "$tmp/base/$file" "$tmp/out.html" 2>"$tmp/log"; then
    out=$(tr '\n' ' ' <"$tmp/out.html")
    report 0 "$name"
  else
    report 1 "$name: compilation"
    cat "$tmp/log"
  fi
}

# doc <name> <Typst body> [typst options]: compiles a host document
doc() {
  local title=$1 body=$2
  shift 2
  printf '#import "/pkm.typ": *\n#note(schema-version: 1, id: "host", title: "Host")\n%s\n' \
    "$body" >"$tmp/base/host.typ"
  compile "$title" host.typ "$@"
}

has() { for s in "$@"; do grep -qF -- "$s" <<<"$out"; report $? "$name: expected '$s'"; done; }
hasnt() { for s in "$@"; do ! grep -qF -- "$s" <<<"$out"; report $? "$name: unexpected '$s'"; done; }

compile "standalone note" notes/source.typ
has "Source note" INTRO RESULT-BODY "Known book"

doc "section" '#transclude("source", anchor: "first")'
has FIRST-BODY SUB-BODY RESULT-BODY AFTER-FRAGMENT
hasnt INTRO SECOND-BODY "Source note" Unresolved

doc "section after a global style" '#transclude("source", anchor: "second")
#context assert(text.fill == black)'
has SECOND-BODY
hasnt FIRST-BODY

doc "fragment by anchor" '#transclude("source", anchor: "result")'
has RESULT-BODY
hasnt SUB-BODY AFTER-FRAGMENT

doc "fragment by uid" '#transclude("result-uid")'
has RESULT-BODY
hasnt SUB-BODY

doc "whole note" '#transclude("source")'
has INTRO LOCAL-STYLE FIRST-BODY SECOND-BODY
hasnt "Source note" "Known book"

doc "global styles are not imported" '#show "SECOND-BODY": it => context {
  assert.eq(text.fill, black)
  [CHECKED]
}
#show "LOCAL-STYLE": it => context {
  assert.eq(text.fill, red)
  [LOCAL-CHECKED]
}
#transclude("source")'
has CHECKED LOCAL-CHECKED

doc "nested inclusion" '#transclude("nested", anchor: "outer")'
has FIRST-BODY OUTER-END

doc "heading offset" '#transclude("source", anchor: "first", offset: 2)
#context assert.eq(query(heading).map(h => h.level), (3, 4, 3))'

doc "embed" '#embed("source", anchor: "first")
#context assert(query(heading).all(h => not h.outlined))'
has FIRST-BODY 'href="notes/source.pdf">Source note, First'

doc "external links" '#note-link("source")[custom] #note-ref("source", anchor: "first") #resource-link("/resources/x.pdf")' \
  --input pkm-base-url=https://example.org/
has 'href="https://example.org/notes/source.pdf">custom' \
  'href="https://example.org/notes/source.pdf#first">Source note, First' \
  'href="https://example.org/resources/x.pdf">x.pdf'

doc "no destination" '#note-ref("nested")'
has "Nested note"
hasnt "href="

doc "internal links" '#note-ref("source", anchor: "first") #note-ref("result-uid")
#transclude("source", anchor: "first")
#context assert(query(link).all(l => type(l.dest) == location))'
has "Source note, First" "Source note, result"
hasnt "source.pdf"

doc "unresolved targets" '#note-ref("nope") #note-link("source", anchor: "nope")[kept] #transclude("nope") #embed("source", anchor: "stale")'
has "Unresolved: nope" "kept" "Unresolved: source#nope" "Unresolved: source#stale"

doc "citations" '#citation("known") #citation("absent")
#bibliography("/refs.bib")'
has "Known book" ">absent<"

doc "citation without bibliography" '#citation("known")'
has ">known<"

doc "note-info" '#note-info("source")'
has "Source note" stable "a, b"

compile "circular inclusion" notes/cycle-a.typ
has BODY-a "Circular inclusion: Cycle B"
compile "self inclusion" notes/self.typ
has "Circular inclusion: Self"
doc "inclusion of a circular note" '#transclude("cycle-a")'
has "Circular inclusion: Cycle A"

rm "$tmp/base/.pkm/manifest.json"
doc "without manifest" '#note-ref("source") #transclude("source")' --input pkm-manifest=off
has "Unresolved: source"

# Valid fixtures of the document format.
use_base "$repo/tests/fixtures/documents/valid"
for file in "$tmp"/base/{notes,projects,publications}/*.typ; do
  compile "fixture ${file#"$tmp/base/"}" "${file#"$tmp/base/"}"
  hasnt Unresolved "Circular inclusion"
  typst compile --root "$tmp/base" --format pdf "$file" "$tmp/out.pdf"
  report $? "$name: PDF"
done

# Templates can be compiled as is.
for template in note composite; do
  cp "$repo/templates/$template.typ" "$tmp/base/new.typ"
  compile "template $template" new.typ
  typst compile --root "$tmp/base" "$tmp/base/new.typ" "$tmp/out.pdf"
  report $? "$name: PDF"
done

echo "$((count - failures))/$count checks passed"
[ "$failures" = 0 ]
