import { isInside } from "../domain/paths.ts";
import { NodeFileStore } from "../storage/node-file-store.ts";

const packageFolder = "packages/pkm";

/** The shared document configuration makes a folder a knowledge base. */
export async function isKnowledgeBase(root: string): Promise<boolean> {
  return (await new NodeFileStore(root).stat("pkm.typ")) !== undefined;
}

/** Languages of the words displayed in notes: those of `packages/pkm/src/i18n/`. */
export const noteLanguages = ["en", "fr", "de", "es", "it", "pt", "zh", "ru"];

/** Sets the language of a provided `pkm.typ` if the package has its words. */
export function withLanguage(configuration: string, language: string): string {
  const [code = "en"] = language.toLowerCase().split("-");
  return noteLanguages.includes(code) ? configuration.replace('lang: "en",', `lang: "${code}",`) : configuration;
}

/**
 * Copies into a folder the files that a knowledge base needs: `pkm.typ`, the Typst package
 * and the templates. Existing files are never modified.
 *
 * @param source Folder that contains these files, at the same relative paths.
 * @param language Language of the notes, such as `fr` or `fr-ca`.
 * @returns Paths of the files created.
 */
export async function initializeBase(root: string, source: string, language = "en"): Promise<string[]> {
  const from = new NodeFileStore(source);
  const to = new NodeFileStore(root);
  // Completing an existing package could mix two of its versions.
  const hasPackage = (await to.stat(`${packageFolder}/lib.typ`)) !== undefined;
  const created: string[] = [];
  const create = async (path: string, content: string) => {
    if (await to.create(path, content)) created.push(path);
  };

  const files = (await from.list()).map(({ path }) => path).sort();
  // Last, so that a folder is only recognized as a base once it is complete.
  files.sort((a, b) => Number(a === "pkm.typ") - Number(b === "pkm.typ"));
  for (const path of files) {
    if (hasPackage && isInside(path, packageFolder)) continue;
    if (path === "pkm.typ") {
      // The manifest can be shared so that documents compile without Holotyp, but not the index.
      await create(".pkm/.gitignore", "index.sqlite*\n");
    }
    const content = await from.read(path);
    await create(path, path === "pkm.typ" ? withLanguage(content, language) : content);
  }
  return created;
}
