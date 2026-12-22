# Holotyp documentation

Website built with [Calepin](https://vincentarelbundock.github.io/calepin), from Typst pages.

| Path | Content |
|---|---|
| `calepin.toml` | Site configuration: navigation, sidebar, search, theme |
| `index.typ` | Home page |
| `getting-started/`, `tutorials/`, `guides/`, `reference/` | Pages |
| `theme/` | Colors and layout, on top of the `calepin` theme |
| `theme/js/search.js` | Search dialog, with the behavior of VitePress, on the Pagefind index |
| `theme/js/code-breaks.js` | Line breaks in long code, so that justified text has no wide gaps |
| `_lib/ui.typ` | Components of the pages: commands, keys, cards, images |
| `_examples/` | Notes of the tutorials |
| `assets/`, `images/` | Fonts, icon, images. `images/` is also used by the README of the extension |
| `CHANGELOG.md` | Link to the changelog at the root of the repository, displayed by `reference/changelog.typ` |

## Build

Requires Calepin (tested with 0.0.67) and Typst 0.15 or later.

```sh
cd docs
calepin compile .                       # builds the site in _site/
calepin watch . _site --serve --open    # live preview
```

After changing a page, `calepin health` checks the links.

## Changelog

`CHANGELOG.md`, at the root of the repository, is the only changelog: the extension shows it in VSCode, and `reference/changelog.typ` renders it with the [`cmarker`](https://typst.app/universe/package/cmarker) package. Typst only reads files inside `docs/`, so `docs/CHANGELOG.md` is a symbolic link to it. On Windows, Git needs `core.symlinks` enabled to create the link.

## Example notes

The images in `assets/examples/` are the compiled notes of `_examples/`. From the root of the repository:

```sh
npm run build
node docs/_lib/render-examples.mjs
```

The script first checks the notes with the engine of Holotyp, and stops if one has a problem. If you change them, update the extracts in `tutorials/` too.

## Conventions

- A page starts with the two imports and `#show: doc`, like the existing ones.
- Write commands with `#cmd[Create Note]`, and keys with `#keys("Ctrl", "Space")`.
- Use the language `typst` for code in markup, and `typc` for an extract of a declaration.
