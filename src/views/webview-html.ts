import * as vscode from "vscode";

/** Page `<name>.html` of a folder, with its placeholders replaced. */
export async function webviewHtml(
  webview: vscode.Webview,
  files: vscode.Uri,
  name: string,
  values: Record<string, string>,
): Promise<string> {
  const file = (extension: string) => vscode.Uri.joinPath(files, `${name}.${extension}`);
  const all: Record<string, string> = {
    ...values,
    language: vscode.env.language,
    source: webview.cspSource,
    style: webview.asWebviewUri(file("css")).toString(),
    script: webview.asWebviewUri(file("js")).toString(),
  };
  const html = new TextDecoder().decode(await vscode.workspace.fs.readFile(file("html")));
  return html.replace(/\{\{(\w+)\}\}/g, (_, key: string) => escapeHtml(all[key] ?? ""));
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (character) => `&#${character.charCodeAt(0)};`);
}
