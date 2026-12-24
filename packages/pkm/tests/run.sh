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
has FIRST-BODY 'href="notes/source.pdf#first">Source note, First'

doc "external links" '#note-link("source")[custom] #note-ref("source", anchor: "first") #resource-link("/resources/x.pdf")' \
  --input pkm-base-url=https://example.org/
has 'href="https://example.org/notes/source.pdf">custom' \
  'href="https://example.org/notes/source.pdf#first">Source note, First' \
  'href="https://example.org/resources/x.pdf">x.pdf'

# Paths relative to a note, which links resolve from its folder.
mkdir -p "$tmp/base/notes/rel"
cat >"$tmp/base/notes/rel/links.typ" <<'END'
#import "/pkm.typ": *
#note(schema-version: 1, id: "links", title: "Links")
#anchor("l")
= Relative links
#resource-link("files/a.pdf") #resource-link("../up.pdf") #resource-link("/root.pdf")
#resource-link("https://example.org/web.pdf")[web]
END
compile "relative links" notes/rel/links.typ --input pkm-base-url=https://example.org/
has 'href="https://example.org/notes/rel/files/a.pdf">a.pdf' 'href="https://example.org/notes/up.pdf">up.pdf' \
  'href="https://example.org/root.pdf">root.pdf' 'href="https://example.org/web.pdf">web'

doc "relative links of an included note" '#transclude("links", anchor: "l")
#resource-link("host.pdf")' --input pkm-base-url=https://example.org/
has 'href="https://example.org/notes/rel/files/a.pdf">a.pdf' 'href="https://example.org/notes/up.pdf">up.pdf' \
  'href="https://example.org/host.pdf">host.pdf'

doc "no destination" '#note-ref("nested") #note-ref("nested", anchor: "outer") #embed("nested", anchor: "outer")'
has "Nested note" 'href="vscode://aucejom.holotyp/note/nested"' 'href="vscode://aucejom.holotyp/note/nested#outer"'
# HTML export ignores colors.
typst compile --root "$tmp/base" "$tmp/base/host.typ" "$tmp/out.svg" 2>"$tmp/log"
grep -q 'fill="#1a5fb4"' "$tmp/out.svg"
report $? "$name: color"

doc "no link to notes" '#note-ref("nested")' --input pkm-note-url=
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

doc "last section without the bibliography of its note" '#transclude("source", anchor: "second")
#context assert.eq(query(bibliography).len(), 0)
LAST-SECTION'
has SECOND-BODY LAST-SECTION

doc "last section, cited in the bibliography of the host" '#transclude("source", anchor: "second")
#bibliography("/refs.bib")
#context assert.eq(query(bibliography).len(), 1)'
has SECOND-BODY "Known book"

doc "citation of a page" '#citation("known", supplement: [p. 12]) #citation("absent", supplement: "chap. 3")
#context assert.eq(query(cite).map(it => it.supplement), ([p. 12],))
#bibliography("refs.bib")'
has "p. 12" "absent, chap. 3"

# The style of `theme` leaves out the supplement: the text displayed is checked.
doc "citation of a page with the theme" '#show: theme
A#citation("known")B#citation("known", supplement: [p. 12])C
#bibliography("/refs.bib")'
text=$(sed -e 's/<[^>]*>//g' <<<"$out")
grep -qF 'A[1]B[1, p. 12]C' <<<"$text"
report $? "$name: $(grep -oE 'A.{0,40}C' <<<"$text" | head -1)"

doc "citation of a page with another style" '#show: theme
A#citation("known", supplement: [p. 12])C
#bibliography("/refs.bib", style: "apa")'
text=$(sed -e 's/<[^>]*>//g' <<<"$out")
grep -qE 'A\(.+, p\. 12\)C' <<<"$text"
report $? "$name"

doc "citation without bibliography" '#citation("known")'
has ">known<"

doc "lists of notes" '#note-list(tag: "a")
#note-list(tag: ("a&b,c", "x"), type: "concept", sort: "created", fields: ("status", "created", "tags", "aliases"))
#context assert.eq(query(list).map(it => it.children.len()), (2, 1))'
has "Nested note" "stable" "2026-12-18" "a, b" "notes/source.pdf"
hasnt removed computed

doc "limits of lists" '#note-list(tag: "a", limit: 1)
#context assert.eq(query(list).map(it => it.children.len()), (1,))'
has "Nested note"
hasnt "Source note"

doc "lists without notes" '#set text(lang: "fr")
#note-list(status: "archived") #note-list(tag: "unknown") #note-list(tag: 3)'
has "Aucune note" "Liste non calculée"

doc "lists without a manifest" '#note-list()' --input pkm-manifest=off
has "List not computed"

doc "note-info" '#note-info("source")'
has "Source note" stable "a, b"

cat >"$tmp/base/notes/themed.typ" <<'END'
#import "/pkm.typ": *
#note(schema-version: 1, id: "themed", title: "Themed")
BEFORE
#show: theme
#anchor("t")
= Themed section
THEMED-BODY
#anchor("f")[THEMED-FRAGMENT]
= After
AFTER-BODY
END
cp "$tmp/base/pkm.typ" "$tmp/pkm.typ"
sed -i.bak -e 's|fonts: (:|fonts: (body: "DejaVu Sans Mono", raw: ("Absent", "Libertinus Serif"), math: "Absent",|' \
  "$tmp/base/pkm.typ"

compile "themed note" notes/themed.typ
has Themed BEFORE THEMED-BODY AFTER-BODY

doc "fonts" '#context assert.eq(text.font, "libertinus serif")
#show: theme
#context assert.eq(text.font, "dejavu sans mono")
#show raw: it => context { assert.eq(text.font, ("absent", "libertinus serif")); it }
`RAW-CHECKED` $x^2$'
has RAW-CHECKED

doc "fonts of a document" '#show: theme.with(fonts: (raw: "New Computer Modern", math: "New Computer Modern Math"))
#context assert.eq(text.font, "dejavu sans mono")
#show raw: it => context { assert.eq(text.font, "new computer modern"); it }
#show math.equation: it => context { assert.eq(text.font.first(), "new computer modern math"); it }
`RAW-CHECKED` $x^2$'
has RAW-CHECKED

doc "body font of a document" '#show: theme.with(fonts: (body: "New Computer Modern"))
#context assert.eq(text.font, "new computer modern")
#show raw: it => context { assert.eq(text.font, ("absent", "libertinus serif")); it }
`RAW-CHECKED`'
has RAW-CHECKED

for fonts in '(boddy: "Lato")|unknown font usage: boddy' '"Lato"|fonts must be a dictionary'; do
  printf '#import "/pkm.typ": *\n#show: theme.with(fonts: %s)\n' "${fonts%%|*}" >"$tmp/base/host.typ"
  ! typst compile --root "$tmp/base" --features html --format html \
    "$tmp/base/host.typ" "$tmp/out.html" 2>"$tmp/log" && grep -qF "${fonts##*|}" "$tmp/log"
  report $? "invalid fonts of a document: ${fonts##*|}"
done

cp "$tmp/base/pkm.typ" "$tmp/fonts.typ"
sed -i.bak -e 's|^\( *\)theme: auto,|\1theme: (note, body) => [#repr(note.options.fonts) #body],|' "$tmp/base/pkm.typ"
doc "fonts given to a design" '#show: theme.with(fonts: (raw: "Own"))
#context assert.eq(text.font, "dejavu sans mono")'
has 'body: "DejaVu Sans Mono"' 'raw: "Own"' 'math: "Absent"'
cp "$tmp/fonts.typ" "$tmp/base/pkm.typ"

doc "inclusion without the theme" '#show "THEMED-BODY": it => context {
  assert.eq(text.font, "libertinus serif")
  [FONT-CHECKED]
}
#transclude("themed", anchor: "t")'
has FONT-CHECKED THEMED-FRAGMENT
hasnt AFTER-BODY BEFORE

doc "whole themed note" '#transclude("themed")'
has BEFORE THEMED-BODY AFTER-BODY
[ "$(grep -o THEMED-BODY <<<"$out" | wc -l)" -eq 1 ]
report $? "$name: content duplicated"

doc "themed fragment" '#embed("themed", anchor: "f")'
has THEMED-FRAGMENT
hasnt THEMED-BODY Unresolved
cp "$tmp/pkm.typ" "$tmp/base/pkm.typ"

# A design of the base, given to `setup(theme: ..)`.
cat >"$tmp/base/designs.typ" <<'END'
#import "/packages/pkm/lib.typ": default-theme
#let custom(note, body) = {
  [DESIGN #note.meta.title, #note.type.name, #note.type.label, #note.author.join("+"), toc #note.toc,]
  [#note.abstract, #note.options.at("extra", default: "NO-EXTRA"), #if note.html [HTML-ON] else [HTML-OFF].]
  body
}
#let wrapped(note, body) = default-theme(note, [WRAPPED] + body)
END
cat >"$tmp/base/notes/custom.typ" <<'END'
#import "/pkm.typ": *
#note(schema-version: 1, id: "custom", title: "Custom", type: "literature", author: "A", description: "Summary")
#show: theme.with(toc: true, extra: "EXTRA")
#anchor("c")
= Custom section
CUSTOM-BODY
END
use_design() { # <name of the design>
  cp "$tmp/pkm.typ" "$tmp/base/pkm.typ"
  sed -i.bak -e "s|^#let (|#import \"/designs.typ\": custom, wrapped\n#let (|" \
    -e "s|  theme: auto,|  theme: $1,|" "$tmp/base/pkm.typ"
}
use_design custom
compile "custom design" notes/custom.typ
has "DESIGN Custom, literature, Reading note, A, toc 2," "Summary, EXTRA, HTML-ON." CUSTOM-BODY

doc "inclusion without the custom design" '#transclude("custom", anchor: "c")'
has CUSTOM-BODY
hasnt DESIGN

doc "custom design without a note" '#show: theme
NO-NOTE'
has "DESIGN Host" "NO-EXTRA" NO-NOTE

use_design wrapped
compile "design built on the default one" notes/custom.typ
has WRAPPED CUSTOM-BODY Contents Summary

use_design '"name"'
! typst compile --root "$tmp/base" "$tmp/base/notes/custom.typ" "$tmp/out.pdf" 2>"$tmp/log"
report $? "invalid design: compiled"
grep -qF "theme must be auto or a function" "$tmp/log"
report $? "invalid design: message"
cp "$tmp/pkm.typ" "$tmp/base/pkm.typ"

# The design, in PDF: assertions are checked during compilation.
# paged <name> <Typst source, after the import>
paged() {
  printf '#import "/pkm.typ": *\n%s\n' "$2" >"$tmp/base/paged.typ"
  typst compile --root "$tmp/base" "$tmp/base/paged.typ" "$tmp/out.pdf" 2>"$tmp/log"
  local status=$?
  report $status "$1"
  [ "$status" = 0 ] || cat "$tmp/log"
}
meta='#note(id: "x", title: "Styled", type: "literature", created: datetime(year: 2026, month: 12, day: 18), tags: ("a",), description: "Summary")'

paged "theme on a single page" "$meta"'
#show: theme.with(toc: true, lang: "fr", author: ("A", "B"))
= One
- [ ] open
  - [x] done
- plain
#info-box[Body #anchor("inside")[content]]
#context {
  assert.eq(counter(page).final(), (1,))
  assert.eq(text.lang, "fr")
  assert.eq(query(heading).map(it => it.numbering), ("1.1.",))
  assert.eq(query(title).len(), 1)
}'

paged "title written as content" '#note(id: "x", title: [The *Kalman* filter $H^oo$], type: "concept")
#show: theme
#context {
  assert.eq(query(title).len(), 1)
  assert.eq(query(title).first().body, [The *Kalman* filter $H^oo$])
  assert.eq(document.title, [The *Kalman* filter $H^oo$])
}'

paged "outline without headings" "$meta"'
#show: theme.with(toc: true, abstract: [An *abstract*.])
Text
#context assert.eq(query(outline).len(), 0)'

paged "options of the theme" "$meta"'
#show: theme.with(abstract: none, numbering: none, page: (paper: "a5", margin: 1cm))
= One
#context {
  assert.eq(page.margin, 1cm)
  assert.eq(query(heading).first().numbering, none)
}'

paged "appendix" "$meta"'
#show: theme
= One
$ a $ <e1>
$ b $ <nonum-eq>
#show: appendix
= Two
= Three
$ c $ <e2>
@e1 @e2
#context {
  assert.eq(counter(heading).get(), (2,))
  assert.eq(counter(math.equation).get(), (1,))
  assert.eq(query(<nonum-eq>).first().numbering, none)
}'

paged "numbered lines of an equation" "$meta"'
#show: theme
$ a &= b #<first> \
  c &= d #<second> $
$ e = f $ <single>
@first @second @single
#context assert.eq(counter(math.equation).final(), (2,))'

paged "box kept on the page where it fits" "$meta"'
#show: theme
#v(5cm)
#tip-box(title: [Custom])[#lorem(20)]
#context assert.eq(counter(page).final(), (1,))'

paged "invalid metadata" '#note(title: 3, type: "écrit", tags: "x", created: "y", status: 4, description: 5)
#show: theme
Text'

cat >"$tmp/base/notes/themed.typ" <<'END'
#import "/pkm.typ": *
#note(schema-version: 1, id: "themed", title: "Themed")
#show: theme.with(toc: true)
BEFORE
#show: appendix
#anchor("t")
= In the appendix
APPENDIX-BODY
END
doc "inclusion of an appendix" '#transclude("themed", anchor: "t")
#context assert.eq(query(heading).first().numbering, none)'
has APPENDIX-BODY
hasnt BEFORE Unresolved
printf '#import "/pkm.typ": *\n%s\n' '#note(title: "T", author: ("A", "B"))
#show: theme
#context assert.eq(document.author, ("A", "B"))' >"$tmp/base/host.typ"
compile "author of a note" host.typ
printf '#import "/pkm.typ": *\n%s\n' '#note(title: "T", author: "A")
#show: theme.with(author: "Theme")
#context assert.eq(document.author, ("Theme",))' >"$tmp/base/host.typ"
compile "author given to the theme" host.typ

doc "details of tasks" '- [ ] TASK #due("2027-01-15") #priority("high")
- [x] #done("2026-12-18") #priority("normal") #due("soon") #priority(3)
#set text(lang: "fr")
- [ ] #due("2027-01-15") #priority("low")'
has TASK "Due 2027-01-15" "High priority" "Done on 2026-12-18" "Due soon" "Échéance : 15/01/2027" "Priorité basse"

doc "other languages" '#set text(lang: "de")
- [ ] #due("2027-01-15") #priority("high") #note-ref("nope")
#set text(lang: "zh")
#tip-box[]'
has "Fällig am 15.01.2027" "Hohe Priorität" "Nicht gefunden: nope" "提示"

doc "marker in French" '#set text(lang: "fr")
#note-ref("nope")'
has "Introuvable : nope"

doc "boxes" '#warning-box[BOX-BODY]
#set text(lang: "fr")
#question-box(title: "Own title")[] #tip-box[]'
has Warning BOX-BODY "Own title" Astuce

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
