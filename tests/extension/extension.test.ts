// Executed inside VSCode by `run.mjs`, in an empty folder.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as vscode from "vscode";
import type { BaseController } from "../../src/extension/base-controller.ts";
import type { HolotypApi } from "../../src/extension/extension.ts";
import { note } from "../support/note.ts";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

async function eventually(description: string, check: () => boolean): Promise<void> {
  for (let i = 0; i < 400; i++) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.fail(`Timeout: ${description}`);
}

export async function run(): Promise<void> {
  const folder = vscode.workspace.workspaceFolders![0]!.uri;
  const path = (relative: string) => join(folder.fsPath, relative);
  const write = (relative: string, content: string) => {
    mkdirSync(join(path(relative), ".."), { recursive: true });
    writeFileSync(path(relative), content);
  };
  const codes = (relative: string) =>
    vscode.languages
      .getDiagnostics(vscode.Uri.joinPath(folder, relative))
      .filter(({ source }) => source === "Holotyp")
      .map(({ code }) => code);

  const extension = vscode.extensions.getExtension<HolotypApi>("aucejom.holotyp")!;
  // The tooltip of a hint is only requested by the interface, not by a command.
  let hintsProvider: vscode.InlayHintsProvider | undefined;
  const { registerInlayHintsProvider } = vscode.languages;
  Object.assign(vscode.languages, {
    registerInlayHintsProvider: (selector: vscode.DocumentSelector, provider: vscode.InlayHintsProvider) => {
      hintsProvider = provider;
      return registerInlayHintsProvider(selector, provider);
    },
  });
  const { bases, graph, tasks, citations, dependencies, dashboard, handleUri } = await extension.activate();
  Object.assign(vscode.languages, { registerInlayHintsProvider });
  assert.deepEqual(await bases.all(), [], "an ordinary folder is not a base");
  assert.ok(!existsSync(path(".pkm")), "an ordinary folder is not modified");

  // Initialization, without overwriting anything.
  write("templates/note.typ", "// Mine");
  await vscode.commands.executeCommand("holotyp.initialize");
  const [base] = (await bases.all()) as [BaseController];
  await base.settled();
  assert.equal(readFileSync(path("templates/note.typ"), "utf8"), "// Mine");
  for (const file of ["pkm.typ", "packages/pkm/lib.typ", "templates/composite.typ", ".pkm/manifest.json", ".pkm/index.sqlite"]) {
    assert.ok(existsSync(path(file)), file);
  }

  // Language of VSCode.
  const [code = "en"] = vscode.env.language.split("-");
  const lang = ["fr", "de", "es", "it", "pt", "zh", "ru"].includes(code) ? code : "en";
  assert.ok(readFileSync(path("pkm.typ"), "utf8").includes(`lang: "${lang}"`));
  // The graph view is translated into the language of VSCode, if there is a bundle for it.
  const bundle = join(extension.extensionPath, `l10n/bundle.l10n.${vscode.env.language}.json`);
  const graphTitle = existsSync(bundle) ? (JSON.parse(readFileSync(bundle, "utf8")) as Record<string, string>).Graph : "Graph";
  assert.equal(vscode.l10n.t("Graph"), graphTitle);
  // So are the names of the views, from package.nls.<language>.json.
  const names = join(extension.extensionPath, `package.nls.${vscode.env.language}.json`);
  const tasksName = existsSync(names) ? (JSON.parse(readFileSync(names, "utf8")) as Record<string, string>)["view.tasks"] : "Tasks";
  const views = (extension.packageJSON as { contributes: { views: { holotyp: { id: string; name: string }[] } } }).contributes.views.holotyp;
  assert.equal(views.find(({ id }) => id === "holotyp.tasks")?.name, tasksName);
  // The links of compiled notes depend on the publisher and on the name of the extension.
  assert.ok(readFileSync(path("pkm.typ"), "utf8").includes(`"vscode://${extension.id}/note/"`));

  // Created, modified, moved and deleted files.
  write("notes/a.typ", note(`é\n#note-ref("${uuid(2)}")`, { id: `"${uuid(1)}"` }));
  await eventually("broken link reported", () => codes("notes/a.typ").includes("PKM401"));
  const [diagnostic] = vscode.languages.getDiagnostics(vscode.Uri.joinPath(folder, "notes/a.typ"));
  const document = await vscode.workspace.openTextDocument(path("notes/a.typ"));
  assert.match(diagnostic!.message, /^No note/);
  assert.equal(document.getText(diagnostic!.range), `note-ref("${uuid(2)}")`);

  write("notes/b.typ", note("", { id: `"${uuid(2)}"` }));
  await eventually("link resolved", () => codes("notes/a.typ").length === 0);
  assert.equal(base.workspace.links.backlinks("notes/b.typ").length, 1);

  // Completion, links and definitions.
  write("notes/c.typ", note('#anchor("s")\n= Section', { id: `"${uuid(3)}"`, title: '"Équation"' }));
  await eventually("note indexed", () => base.workspace.notes.get("notes/c.typ") !== undefined);
  const draft = await vscode.workspace.openTextDocument(path("notes/b.typ"));
  const editor = await vscode.window.showTextDocument(draft);
  const end = draft.positionAt(draft.getText().length);
  await editor.edit((edit) => edit.insert(end, '#note-ref("equa")'));
  const cursor = end.translate(0, '#note-ref("equa'.length);
  const list = await vscode.commands.executeCommand<vscode.CompletionList>(
    "vscode.executeCompletionItemProvider", draft.uri, cursor, '"',
  );
  const item = list.items.find(({ insertText }) => insertText === uuid(3));
  assert.deepEqual(item?.label, { label: "Équation", description: "notes/c.typ" });
  editor.selection = new vscode.Selection(cursor, cursor);
  // Accepted through the interface, which also checks the filtering done by VSCode.
  let attempts = 0;
  await eventually("suggestion accepted", () => {
    // The list closes if the window loses the focus: ask for it again from time to time.
    if (attempts++ % 20 === 0) {
      void vscode.commands.executeCommand("workbench.action.focusActiveEditorGroup");
      void vscode.commands.executeCommand("editor.action.triggerSuggest");
    }
    void vscode.commands.executeCommand("acceptSelectedSuggestion");
    return draft.getText().includes(uuid(3));
  });
  assert.ok(draft.getText().endsWith(`#note-ref("${uuid(3)}")`), draft.getText());

  await editor.edit((edit) => {
    edit.insert(draft.positionAt(draft.getText().length - 1), ', anchor: "s"');
  });
  const [link] = await vscode.commands.executeCommand<vscode.DocumentLink[]>(
    "vscode.executeLinkProvider", draft.uri, 10,
  );
  assert.equal(draft.getText(link!.range), uuid(3));
  const target = await vscode.workspace.openTextDocument(path("notes/c.typ"));
  const heading = target.getText().split("\n").indexOf("= Section");
  assert.equal(link!.target?.fragment, `L${heading + 1},1`);
  const [definition] = await vscode.commands.executeCommand<vscode.LocationLink[]>(
    "vscode.executeDefinitionProvider", draft.uri, link!.range.start,
  );
  assert.equal(definition!.targetUri.fsPath, path("notes/c.typ"));
  assert.equal(definition!.targetRange.start.line, heading);
  const hints = await vscode.commands.executeCommand<vscode.InlayHint[]>(
    "vscode.executeInlayHintProvider", draft.uri, new vscode.Range(0, 0, draft.lineCount, 0),
  );
  assert.deepEqual(hints.map(({ label }) => label), ["Équation, Section"]);
  assert.equal(draft.getText(new vscode.Range(link!.range.end, hints[0]!.position)), '"');
  // Preview of the target, over the identifier and over its title. Its text is escaped.
  const markdown = (content: unknown) => (content as vscode.MarkdownString).value;
  const hovers = await vscode.commands.executeCommand<vscode.Hover[]>(
    "vscode.executeHoverProvider", draft.uri, link!.range.start,
  );
  const preview = hovers.flatMap(({ contents }) => contents.map(markdown)).find((text) => text.includes("c\\.typ"));
  assert.ok(preview?.startsWith("**Équation\\, Section**\n"), preview);
  const { token } = new vscode.CancellationTokenSource();
  const [hint] = (await hintsProvider!.provideInlayHints(draft, new vscode.Range(0, 0, draft.lineCount, 0), token))!;
  assert.equal(markdown((await hintsProvider!.resolveInlayHint!(hint!, token))!.tooltip), preview);

  // Backlinks follow the active editor and the index.
  await draft.save();
  await eventually("backlink indexed", () => base.workspace.links.backlinks("notes/c.typ").length === 1);
  await vscode.window.showTextDocument(target);
  await vscode.commands.executeCommand("holotyp.backlinks.focus");
  const { backlinks } = await base.workspace.links.incoming("notes/c.typ");
  await vscode.commands.executeCommand(
    "holotyp.openAt", vscode.Uri.joinPath(folder, backlinks[0]!.path), backlinks[0]!.range,
  );
  const opened = vscode.window.activeTextEditor!;
  assert.equal(opened.document.getText(opened.selection), `note-ref("${uuid(3)}", anchor: "s")`);

  // Links of compiled documents. VSCode would pass a real one to the installed application.
  await handleUri(vscode.Uri.parse(`vscode://aucejom.holotyp/note/${uuid(3)}#s`));
  const reached = vscode.window.activeTextEditor!;
  assert.equal(reached.document.uri.fsPath, path("notes/c.typ"));
  assert.equal(reached.selection.active.line, heading);

  // Search, through the interface.
  await vscode.commands.executeCommand("workbench.action.closeAllEditors");
  await vscode.commands.executeCommand("holotyp.searchNotes");
  const first = base.workspace.search.query("")[0]!.path;
  await eventually("first result opened", () => {
    void vscode.commands.executeCommand("workbench.action.acceptSelectedQuickOpenItem");
    return vscode.window.activeTextEditor?.document.uri.fsPath === path(first);
  });

  write("notes/b.typ", note("", { id: `"${uuid(2)}"` }));
  rmSync(path("notes/c.typ"));

  // Note creation, with the answers the user would give.
  write("templates/note.typ", readFileSync(join(extension.extensionPath, "dist/base/templates/note.typ"), "utf8"));
  const { showQuickPick, showInputBox } = vscode.window;
  Object.assign(vscode.window, {
    showQuickPick: async (items: { label: string }[]) => items.find(({ label }) => label === "capture"),
    showInputBox: async () => "Une idée",
  });
  try {
    await vscode.commands.executeCommand("holotyp.createNote");
  } finally {
    Object.assign(vscode.window, { showQuickPick, showInputBox });
  }
  assert.equal(vscode.window.activeTextEditor?.document.uri.fsPath, path("inbox/une-idee.typ"));
  assert.equal(base.workspace.notes.get("inbox/une-idee.typ")?.title, "Une idée");

  // The same for a type of another list, then for a new one.
  for (const [picks, answers, type, file] of [
    [["Other...", "research"], ["Autre"], "research", "notes/autre.typ"],
    [["Other...", "New type..."], ["field-trip", "Sortie"], "field-trip", "notes/sortie.typ"],
  ] as const) {
    const [labels, texts] = [[...picks], [...answers]];
    Object.assign(vscode.window, {
      showQuickPick: async (items: { label: string }[]) => {
        const wanted = labels.shift();
        return items.find(({ label }) => label === wanted);
      },
      showInputBox: async () => texts.shift(),
    });
    try {
      await vscode.commands.executeCommand("holotyp.createNote");
    } finally {
      Object.assign(vscode.window, { showQuickPick, showInputBox });
    }
    assert.equal(vscode.window.activeTextEditor?.document.uri.fsPath, path(file));
    assert.equal(base.workspace.notes.get(file)?.type, type);
    await vscode.commands.executeCommand("workbench.action.closeAllEditors");
    await new Promise((resolve) => setTimeout(resolve, 1500));
    rmSync(path(file));
    await eventually("note of another type deleted", () => base.workspace.notes.get(file) === undefined);
  }
  await vscode.commands.executeCommand("workbench.action.closeAllEditors");
  // VSCode reports nothing for a file deleted just after its creation: wait for its event.
  await new Promise((resolve) => setTimeout(resolve, 1500));
  rmSync(path("inbox"), { recursive: true });
  await eventually("created note deleted", () => base.workspace.notes.list().length === 2);

  // Views and references.
  await vscode.commands.executeCommand("holotyp.notes.focus");
  await vscode.window.showTextDocument(vscode.Uri.file(path("notes/a.typ")));
  const clipboard = await vscode.env.clipboard.readText();
  await vscode.commands.executeCommand("holotyp.copyReference");
  const copied = await vscode.env.clipboard.readText();
  await vscode.env.clipboard.writeText(clipboard);
  assert.equal(copied, `#note-ref("${uuid(1)}")`);

  // Preview, with Tinymist if `run.mjs` loads it.
  const { showWarningMessage } = vscode.window;
  const warnings: string[] = [];
  Object.assign(vscode.window, {
    showWarningMessage: async (message: string) => void warnings.push(message),
  });
  try {
    await vscode.commands.executeCommand("holotyp.previewNote");
  } finally {
    Object.assign(vscode.window, { showWarningMessage });
  }
  if (vscode.extensions.getExtension("myriad-dreamin.tinymist")) {
    assert.deepEqual(warnings, []);
    const previews = () =>
      vscode.window.tabGroups.all
        .flatMap(({ tabs }) => tabs)
        .filter(({ input }) => input instanceof vscode.TabInputWebview);
    await eventually("preview opened", () => previews().length === 1);
    assert.match(previews()[0]!.label, /^a\.typ/);
    console.log("Preview opened with Tinymist.");
    await vscode.window.tabGroups.close(previews());
  } else {
    assert.match(warnings.join(), /Tinymist/);
  }

  // Inclusion of a section without an anchor, with the answers the user would give.
  write("notes/part.typ", note("= Méthode\n\nTexte", { id: `"${uuid(5)}"`, title: '"Partie"' }));
  await eventually("note to include indexed", () => base.workspace.notes.get("notes/part.typ") !== undefined);
  const hostUri = vscode.Uri.file(path("notes/host.typ"));
  write("notes/host.typ", note("= Contexte\n", { id: `"${uuid(6)}"`, title: '"Rapport"', type: '"composite"' }));
  await eventually("document indexed", () => base.workspace.notes.get("notes/host.typ") !== undefined);
  const host = await vscode.workspace.openTextDocument(hostUri);
  const hostEditor = await vscode.window.showTextDocument(host, { viewColumn: vscode.ViewColumn.One });
  const last = host.positionAt(host.getText().length);
  hostEditor.selection = new vscode.Selection(last, last);
  const answers: ((items: { label: string; part?: { anchor?: string } }[]) => unknown)[] = [
    (items) => items.find(({ label }) => label === "Partie"),
    (items) => items.find(({ part }) => part?.anchor === "methode"),
    (items) => items[0],
  ];
  const pick = vscode.window.showQuickPick;
  Object.assign(vscode.window, {
    showQuickPick: async (items: { label: string }[]) => answers.shift()!(items),
  });
  try {
    await vscode.commands.executeCommand("holotyp.insertInclusion");
  } finally {
    Object.assign(vscode.window, { showQuickPick: pick });
  }
  assert.equal(answers.length, 0);
  assert.match(readFileSync(path("notes/part.typ"), "utf8"), /#anchor\("methode"\)\n= Méthode/);
  const call = `#transclude("${uuid(5)}", anchor: "methode", offset: 1)`;
  assert.ok(host.getText().endsWith(`= Contexte\n\n${call}\n`), host.getText());
  assert.ok(host.isDirty, "the document is left to the user");

  // Suggestion of a link, inserted at the cursor.
  write("notes/close.typ", note("Phonons et réseaux", { id: `"${uuid(12)}"`, title: '"Vibrations des cristaux"' }));
  await eventually("close note indexed", () => base.workspace.notes.get("notes/close.typ") !== undefined);
  const beforeSuggestion = host.getText();
  await hostEditor.edit((edit) => edit.insert(host.positionAt(host.getText().length), "\nPhonon dans un réseau. "));
  const cursorEnd = host.positionAt(host.getText().length);
  hostEditor.selection = new vscode.Selection(cursorEnd, cursorEnd);
  Object.assign(vscode.window, {
    showQuickPick: async (items: { label: string }[]) => items.find(({ label }) => label === "Vibrations des cristaux"),
  });
  try {
    await vscode.commands.executeCommand("holotyp.suggestLinks");
  } finally {
    Object.assign(vscode.window, { showQuickPick: pick });
  }
  assert.ok(host.getText().endsWith(`réseau. #note-ref("${uuid(12)}")`), host.getText());
  // Mention of the title of a note, marked in the text and linked by a quick fix.
  const replaceHost = (text: string) =>
    hostEditor.edit((edit) => edit.replace(new vscode.Range(0, 0, host.lineCount, 0), text));
  await replaceHost(`${beforeSuggestion}\nLes vibrations des cristaux.\n`);
  const mentions = () => vscode.languages.getDiagnostics(hostUri).filter((item) => item.code === "unlinked-mention");
  await eventually("mention marked", () => mentions().length === 1);
  assert.equal(host.getText(mentions()[0]!.range), "vibrations des cristaux");
  assert.equal(mentions()[0]!.severity, vscode.DiagnosticSeverity.Hint);
  const fixes = await vscode.commands.executeCommand<vscode.CodeAction[]>(
    "vscode.executeCodeActionProvider", hostUri, mentions()[0]!.range,
  );
  const fix = fixes.find(({ title }) => title === "Link to “Vibrations des cristaux”");
  assert.ok(fix?.edit && await vscode.workspace.applyEdit(fix.edit), fixes.map(({ title }) => title).join());
  assert.ok(host.getText().endsWith(`Les #note-link("${uuid(12)}")[vibrations des cristaux].\n`), host.getText());
  await eventually("mention linked", () => mentions().length === 0);
  // The same from the note mentioned, with the button of the Backlinks view.
  write("notes/mention.typ", note("Des vibrations des cristaux.", { id: `"${uuid(13)}"` }));
  await eventually("mentioning note indexed", () => base.workspace.notes.get("notes/mention.typ") !== undefined);
  const { references } = await base.workspace.suggestions.mentionedIn("notes/close.typ");
  assert.deepEqual(references.map(({ path: file }) => file), ["notes/mention.typ"]);
  await vscode.commands.executeCommand("holotyp.linkMention", {
    kind: "reference", base, reference: references[0]!, mentioned: base.workspace.notes.get("notes/close.typ")!,
  });
  assert.ok(readFileSync(path("notes/mention.typ"), "utf8").includes(`Des #note-link("${uuid(12)}")[vibrations des cristaux].`));
  assert.equal(base.workspace.links.backlinks("notes/close.typ").length, 1);
  rmSync(path("notes/mention.typ"));
  await eventually("mentioning note deleted", () => base.workspace.notes.get("notes/mention.typ") === undefined);
  await replaceHost(beforeSuggestion);
  rmSync(path("notes/close.typ"));
  await eventually("close note deleted", () => base.workspace.notes.get("notes/close.typ") === undefined);

  // Extraction of a section, whose heading stays.
  await replaceHost(`${beforeSuggestion}\n== Détail\n\nLe détail.\n`);
  const sectionStart = host.getText().indexOf("== Détail");
  hostEditor.selection = new vscode.Selection(host.positionAt(sectionStart), host.positionAt(host.getText().length));
  const choices = ["concept", "Include the new note"];
  const { showInputBox: askTitle } = vscode.window;
  Object.assign(vscode.window, {
    showInputBox: async ({ value }: vscode.InputBoxOptions) => value,
    showQuickPick: async (items: { label: string }[]) => items.find(({ label }) => label === choices[0] && choices.shift()),
  });
  try {
    await vscode.commands.executeCommand("holotyp.extractNote");
  } finally {
    Object.assign(vscode.window, { showInputBox: askTitle, showQuickPick: pick });
  }
  assert.deepEqual(choices, []);
  const extracted = base.workspace.notes.get("notes/detail.typ");
  assert.equal(extracted?.title, "Détail");
  assert.ok(readFileSync(path("notes/detail.typ"), "utf8").endsWith("\n\nLe détail.\n"));
  assert.ok(host.getText().endsWith(`== Détail\n\n#transclude("${extracted!.id}")\n`), host.getText());

  // Merging it back: refused while a note is not saved, then its content takes the place of the inclusion.
  const mergeBack = async () => {
    const { showWarningMessage: confirm, showErrorMessage: fail } = vscode.window;
    const messages: string[] = [];
    Object.assign(vscode.window, {
      showQuickPick: async (items: { note: { path: string } }[]) => items.find((item) => item.note.path === "notes/host.typ"),
      showWarningMessage: async (message: string, _: unknown, action: string) => (messages.push(message), action),
      showErrorMessage: async (message: string) => void messages.push(message),
    });
    try {
      await vscode.window.showTextDocument(vscode.Uri.file(path("notes/detail.typ")));
      await vscode.commands.executeCommand("holotyp.mergeNote");
    } finally {
      Object.assign(vscode.window, { showQuickPick: pick, showWarningMessage: confirm, showErrorMessage: fail });
    }
    return messages;
  };
  const refused = await mergeBack();
  assert.equal(refused.length, 1);
  assert.match(refused[0]!, /Save these notes first: notes\/host\.typ/);
  assert.ok(existsSync(path("notes/detail.typ")));
  await host.save();
  await base.refresh(["notes/host.typ"]);
  assert.match((await mergeBack()).join(), /^Merge “Détail” into/);
  assert.ok(!existsSync(path("notes/detail.typ")), "the merged note is deleted");
  assert.equal(base.workspace.notes.get("notes/detail.typ"), undefined);
  const mergedHost = readFileSync(path("notes/host.typ"), "utf8");
  assert.ok(mergedHost.endsWith('#anchor("detail")\n== Détail\n\nLe détail.\n'), mergedHost);
  assert.ok(!host.isDirty);
  assert.equal(vscode.window.activeTextEditor!.document.uri.fsPath, path("notes/host.typ"));
  // The merge may have opened another editor.
  await vscode.window.activeTextEditor!.edit((edit) =>
    edit.replace(new vscode.Range(0, 0, host.lineCount, 0), beforeSuggestion));

  // Export, which saves the document and waits for the manifest.
  const pdf = vscode.Uri.file(path("notes/host.pdf"));
  const { showSaveDialog, showErrorMessage, showWarningMessage: warn } = vscode.window;
  const problems: string[] = [];
  Object.assign(vscode.window, {
    showQuickPick: async (items: unknown[]) => items[0],
    showSaveDialog: async () => pdf,
    showErrorMessage: async (message: string) => void problems.push(message),
    showWarningMessage: async (message: string) => void problems.push(message),
  });
  try {
    await vscode.commands.executeCommand("holotyp.exportPdf");
  } finally {
    Object.assign(vscode.window, { showQuickPick: pick, showSaveDialog, showErrorMessage, showWarningMessage: warn });
  }
  if (existsSync(pdf.fsPath)) {
    assert.deepEqual(problems, []);
    assert.ok(!host.isDirty);
    assert.deepEqual(codes("notes/host.typ"), []);
    const compiled = readFileSync(pdf.fsPath, "latin1");
    assert.ok(!compiled.includes("vscode://"), "links to notes removed");
    console.log("PDF exported.");
  } else {
    // Neither Tinymist nor `typst` on this computer.
    assert.match(problems.join(), /Tinymist/);
    await host.save();
  }
  await eventually("inclusion indexed", () => base.workspace.composition.includes("notes/host.typ").length === 1);
  assert.equal(base.workspace.composition.includedIn("notes/part.typ")[0]?.part, "Méthode");
  await vscode.commands.executeCommand("holotyp.dependencies.focus");

  // Review of a composite document, without Git and with it, then a change in what it includes.
  const includedItem = async () => {
    const [group] = await dependencies.getChildren();
    assert.ok(group);
    return { group, item: (await dependencies.getChildren(group))[0]! };
  };
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false", ...args], { cwd: folder.fsPath });
  const reviewsFile = path(".pkm/reviews.json");
  await vscode.window.showTextDocument(vscode.Uri.file(path("notes/host.typ")));
  await vscode.commands.executeCommand("holotyp.markReviewed");
  assert.ok(existsSync(reviewsFile));
  const upToDate = await includedItem();
  assert.equal(dependencies.getTreeItem(upToDate.group).description, "1");
  assert.equal(dependencies.getTreeItem(upToDate.item).contextValue, undefined);
  git("init", "--quiet");
  git("add", "--all");
  git("commit", "--quiet", "--message", "Test", "--date", "2020-01-01T12:00:00Z");
  const { review } = await base.workspace.dashboard.summary();
  assert.ok(review.drafts.some(({ note: { path }, modified }) => path === "notes/part.typ" && modified === "2020-01-01"), "date of the commit");
  // The Git extension only looks for repositories when a folder or a file is opened.
  await vscode.commands.executeCommand("git.openRepository", folder.fsPath);
  await vscode.commands.executeCommand("holotyp.markReviewed");
  const stored = JSON.parse(readFileSync(reviewsFile, "utf8")) as { documents: Record<string, { commit?: string }> };
  const { commit } = Object.values(stored.documents)[0]!;
  assert.equal(commit, git("rev-parse", "HEAD").toString().trim());
  const partSource = readFileSync(path("notes/part.typ"), "utf8");
  write("notes/part.typ", `${partSource}\nNew sentence.\n`);
  let changedItem = (await includedItem()).item;
  for (let i = 0; i < 400 && !changedItem.review?.outdated.length; i++) {
    await new Promise((resolve) => setTimeout(resolve, 50));
    changedItem = (await includedItem()).item;
  }
  assert.equal(changedItem.review?.outdated[0]?.state, "changed");
  assert.equal(dependencies.getTreeItem(changedItem).contextValue, "changed");
  await vscode.commands.executeCommand("holotyp.compareReviewed", changedItem);
  const compared = vscode.window.tabGroups.activeTabGroup.activeTab!.input;
  assert.ok(compared instanceof vscode.TabInputTextDiff, "comparison opened");
  assert.equal((await vscode.workspace.openTextDocument(compared.original)).getText(), partSource);
  // With a change that is not committed, only the fingerprints are recorded.
  await vscode.window.showTextDocument(vscode.Uri.file(path("notes/host.typ")));
  await vscode.commands.executeCommand("holotyp.markReviewed");
  assert.ok(!readFileSync(reviewsFile, "utf8").includes('"commit"'));
  assert.deepEqual((await includedItem()).item.review?.outdated, []);
  // Before its folder disappears.
  await vscode.commands.executeCommand("git.close");
  rmSync(path(".git"), { recursive: true, maxRetries: 10, retryDelay: 200 });
  rmSync(reviewsFile);

  await vscode.commands.executeCommand("workbench.action.closeAllEditors");
  for (const file of ["notes/host.typ", "notes/part.typ"]) rmSync(path(file));
  await eventually("composition deleted", () => base.workspace.notes.list().length === 2);
  await vscode.window.showTextDocument(vscode.Uri.file(path("notes/a.typ")));

  // Tasks: from the view, which saves the note, and at the cursor, which does not.
  write("notes/tasks.typ", note('- [ ] One #due("2020-01-01")\n- [ ] Two', { id: `"${uuid(7)}"` }));
  await eventually("tasks indexed", () => base.workspace.tasks.list().length === 2);
  await vscode.commands.executeCommand("holotyp.tasks.focus");
  const [group] = await tasks.getChildren();
  assert.ok(group?.kind === "group" && group.group.name === "overdue");
  const [one] = await tasks.getChildren(group);
  assert.equal(tasks.getTreeItem(one!).checkboxState, vscode.TreeItemCheckboxState.Unchecked);
  await tasks.toggle([one!]);
  const text = readFileSync(path("notes/tasks.typ"), "utf8");
  assert.match(text, /- \[x\] One #due\("2020-01-01"\) #done\("\d{4}-\d{2}-\d{2}"\)\n- \[ \] Two/);
  assert.equal(base.workspace.tasks.list()[0]!.done, true);
  const taskFile = await vscode.workspace.openTextDocument(path("notes/tasks.typ"));
  const taskEditor = await vscode.window.showTextDocument(taskFile, { viewColumn: vscode.ViewColumn.One });
  const lineOf = (found: string) => taskFile.getText().split("\n").findIndex((line) => line.includes(found));
  taskEditor.selection = new vscode.Selection(lineOf("One"), 0, lineOf("One"), 0);
  await vscode.commands.executeCommand("holotyp.toggleTask");
  assert.ok(taskFile.getText().includes('- [ ] One #due("2020-01-01")\n- [ ] Two'), taskFile.getText());
  assert.ok(taskFile.isDirty);
  await taskFile.save();

  // Daily note, capture and its processing.
  await vscode.commands.executeCommand("holotyp.openDailyNote");
  const daily = vscode.window.activeTextEditor!.document.uri.fsPath;
  assert.match(daily, /daily.\d{4}-\d{2}-\d{2}\.typ$/);
  await vscode.commands.executeCommand("holotyp.openDailyNote");
  assert.equal(vscode.window.activeTextEditor!.document.uri.fsPath, daily);
  const { showInputBox: input, showInformationMessage } = vscode.window;
  const wantedTypes = ["concept", "Other...", "research"];
  Object.assign(vscode.window, {
    showInputBox: async () => "Piste",
    showInformationMessage: async () => undefined,
    showQuickPick: async (items: { label: string }[]) => {
      const wanted = wantedTypes.shift();
      return items.find(({ label }) => label === wanted);
    },
  });
  try {
    await vscode.commands.executeCommand("holotyp.capture");
    const captured = base.workspace.notes.get("inbox/piste.typ");
    assert.equal(captured?.type, "capture");
    await vscode.window.showTextDocument(vscode.Uri.file(path("inbox/piste.typ")));
    await vscode.commands.executeCommand("holotyp.processCapture");
    // A second one becomes a note of a type that is not standard.
    await vscode.commands.executeCommand("holotyp.capture");
    await vscode.window.showTextDocument(vscode.Uri.file(path("inbox/piste.typ")));
    await vscode.commands.executeCommand("holotyp.processCapture");
    assert.equal(base.workspace.notes.get("notes/piste-2.typ")?.type, "research");
    await vscode.window.showTextDocument(vscode.Uri.file(path("notes/piste.typ")));
  } finally {
    Object.assign(vscode.window, { showInputBox: input, showInformationMessage, showQuickPick: pick });
  }
  assert.equal(vscode.window.activeTextEditor!.document.uri.fsPath, path("notes/piste.typ"));
  assert.ok(!existsSync(path("inbox/piste.typ")));
  assert.equal(base.workspace.notes.get("notes/piste.typ")?.type, "concept");
  assert.equal(base.workspace.notes.get("inbox/piste.typ"), undefined);
  await vscode.commands.executeCommand("workbench.action.closeAllEditors");
  await new Promise((resolve) => setTimeout(resolve, 1500));
  for (const file of ["notes/piste.typ", "notes/piste-2.typ", "notes/tasks.typ", "daily"]) rmSync(path(file), { recursive: true });
  await eventually("tasks and captures deleted", () => base.workspace.notes.list().length === 2);
  await vscode.window.showTextDocument(vscode.Uri.file(path("notes/a.typ")));

  // Bibliography: definition of a citation, and reading note.
  write("bibliography/refs.bib", "@book{zed, title = {Last}}\n@book{gp, title = {Processes}, author = {Doe, J.}}");
  write("notes/cite.typ", note('#citation("gp")', { id: `"${uuid(8)}"` }));
  await eventually("reference indexed", () => base.workspace.bibliography.list()[0]?.citedBy === 1);
  const citing = await vscode.workspace.openTextDocument(path("notes/cite.typ"));
  const [entry] = await vscode.commands.executeCommand<vscode.LocationLink[]>(
    "vscode.executeDefinitionProvider", citing.uri, citing.positionAt(citing.getText().indexOf('"gp"') + 1),
  );
  assert.equal(entry!.targetUri.fsPath, path("bibliography/refs.bib"));
  assert.equal(entry!.targetRange.start.line, 1);
  // The same with a Hayagriva file in another folder, watched like the BibTeX ones.
  write("notes/assets/more.yml", "# References\nhay:\n  type: article\n  title: Hayagriva\n");
  write("notes/cite.typ", note('#citation("gp") #citation("hay")', { id: `"${uuid(8)}"` }));
  await eventually("Hayagriva entry indexed", () =>
    base.workspace.bibliography.list().some(({ key, citedBy }) => key === "hay" && citedBy === 1));
  const both = await vscode.workspace.openTextDocument(path("notes/cite.typ"));
  const [yaml] = await vscode.commands.executeCommand<vscode.LocationLink[]>(
    "vscode.executeDefinitionProvider", both.uri, both.positionAt(both.getText().indexOf('"hay"') + 1),
  );
  assert.equal(yaml!.targetUri.fsPath, path("notes/assets/more.yml"));
  assert.equal(yaml!.targetRange.start.line, 1);
  // The view of the citations: `zed` is not cited.
  write("notes/cite.typ", note('See #citation("gp", supplement: [p. 7]). #citation("hay")', { id: `"${uuid(8)}"` }));
  await eventually("page indexed", () =>
    base.workspace.notes.get("notes/cite.typ")!.references.some((item) => item.kind === "citation" && item.supplement === "p. 7"));
  await vscode.commands.executeCommand("holotyp.citations.focus");
  const cited = await citations.getChildren();
  assert.deepEqual(cited.map((item) => citations.getTreeItem(item).label), ["Processes", "Hayagriva"]);
  const passages = await citations.getChildren(cited[0]);
  const passage = citations.getTreeItem(passages[0]!);
  assert.equal(passages.length, 1);
  assert.ok(String(passage.description).startsWith("p. 7 · See [gp]."), String(passage.description));
  await vscode.commands.executeCommand(passage.command!.command, ...(passage.command!.arguments as unknown[]));
  const shownPassage = vscode.window.activeTextEditor!;
  assert.equal(shownPassage.document.getText(shownPassage.selection), 'citation("gp", supplement: [p. 7])');
  // Its button creates the reading note, without a list to choose from. The command then opens the same one.
  await vscode.commands.executeCommand("holotyp.openReadingNote", cited[0]);
  assert.equal(vscode.window.activeTextEditor!.document.uri.fsPath, path("notes/processes.typ"));
  await vscode.window.showTextDocument(vscode.Uri.file(path("notes/a.typ")));
  Object.assign(vscode.window, {
    showQuickPick: async (items: { label: string }[]) => items.find(({ label }) => label === "Processes"),
  });
  try {
    await vscode.commands.executeCommand("holotyp.openReadingNote");
  } finally {
    Object.assign(vscode.window, { showQuickPick: pick });
  }
  assert.equal(vscode.window.activeTextEditor!.document.uri.fsPath, path("notes/processes.typ"));

  // Modification date, written in the editor without saving.
  await vscode.commands.executeCommand("holotyp.markModified");
  const reading = vscode.window.activeTextEditor!.document;
  assert.match(reading.getText(), /\n {2}modified: datetime\(year: \d+/);
  assert.ok(reading.isDirty);
  await reading.save();

  // Dashboard, whose page answers once it is displayed.
  write("notes/cite.typ", note('- [ ] Task #due("2020-01-01")\n#citation("none")', { id: `"${uuid(8)}"`, type: '"project"' }));
  await eventually("task indexed", () => base.workspace.tasks.list().length === 1);
  await vscode.commands.executeCommand("holotyp.showDashboard");
  await eventually("dashboard displayed", () => dashboard.rendered?.tasks === 1);
  assert.equal(dashboard.rendered!["tasks:timeline"], 1);
  assert.equal(dashboard.rendered!.projects, 1);
  assert.equal(dashboard.rendered!.recent, 4);
  assert.equal(dashboard.rendered!.review, 2, "the project and the reading note are orphans");
  assert.ok(dashboard.rendered!.problems! >= 1);
  const [shown] = base.workspace.tasks.list();
  await tasks.toggle([{ kind: "task", base, task: shown! }]);
  await eventually("dashboard updated", () => dashboard.rendered?.tasks === 0);
  await vscode.commands.executeCommand("workbench.action.closeAllEditors");
  await eventually("dashboard closed", () => dashboard.rendered === undefined);
  for (const file of ["notes/cite.typ", "notes/processes.typ", "bibliography", "notes/assets"]) {
    rmSync(path(file), { recursive: true });
  }
  await eventually("reading note deleted", () => base.workspace.notes.list().length === 2);
  await vscode.window.showTextDocument(vscode.Uri.file(path("notes/a.typ")));

  // Graph: the webview answers once its script has run.
  await vscode.commands.executeCommand("holotyp.showGraph");
  await eventually("graph displayed", () => graph.rendered?.nodes === 2 && graph.rendered.edges === 1);
  write("notes/d.typ", note("", { id: `"${uuid(4)}"` }));
  await eventually("graph updated", () => graph.rendered?.nodes === 3);
  await vscode.window.showTextDocument(vscode.Uri.file(path("notes/a.typ")), { viewColumn: vscode.ViewColumn.One });
  await vscode.commands.executeCommand("holotyp.showLocalGraph");
  await eventually("local graph displayed", () => graph.rendered?.nodes === 2);
  rmSync(path("notes/d.typ"));
  await eventually("note deleted", () => base.workspace.notes.list().length === 2);

  // Update of an older package.
  const toml = readFileSync(path("packages/pkm/typst.toml"), "utf8");
  write("packages/pkm/typst.toml", toml.replace(/version = ".*"/, 'version = "0.0.1"'));
  await vscode.commands.executeCommand("holotyp.updatePackage");
  assert.equal(readFileSync(path("packages/pkm/typst.toml"), "utf8"), toml);
  assert.ok(existsSync(path(".pkm/backup/pkm-0.0.1/packages/pkm/lib.typ")));

  renameSync(path("notes"), path("renamed"));
  await eventually("folder renamed", () => base.workspace.notes.get("renamed/b.typ") !== undefined);
  await base.settled();
  assert.equal(base.workspace.notes.list().length, 2);

  rmSync(path("renamed/b.typ"));
  await eventually("deleted target reported", () => codes("renamed/a.typ").includes("PKM401"));

  await vscode.commands.executeCommand("holotyp.rebuildIndex");
  assert.deepEqual(codes("renamed/a.typ"), ["PKM401"]);
  console.log(`Extension tests passed (VSCode ${vscode.version}, ${vscode.env.language}, Node.js ${process.versions.node}).`);
}
