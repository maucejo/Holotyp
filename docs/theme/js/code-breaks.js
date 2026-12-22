/* Lets long code in the text continue on the next line, after a separator. Otherwise, the words of the
 * previous line would be spread out to justify it. `<wbr>` adds nothing to the text that is copied.
 */
(() => {
  "use strict";

  const minLength = 18;
  for (const code of document.querySelectorAll(".calepin-website-main :is(p, li, dd) code:not(pre code)")) {
    if (code.childElementCount > 0 || code.textContent.length < minLength) continue;
    const parts = code.textContent.split(/(?<=[/(,._-])(?=[\w"/])/);
    code.replaceChildren(...parts.flatMap((part, index) => (index > 0 ? [document.createElement("wbr"), part] : [part])));
  }
})();
