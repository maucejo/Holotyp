# Publish the documentation to GitHub Pages.
# Usage :
#   just publish-gh
#   just publish-gh docs main       # custom source, custom branch
publish-gh source="docs/_site" branch="gh-pages":
    SOURCE={{source}} BRANCH={{branch}} ./scripts/publish-docs.sh

