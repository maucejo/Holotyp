import * as vscode from "vscode";
import type { GraphTexts } from "../webview/messages.ts";

/** Texts of the graph view, which has no access to the translations. */
export function graphTexts(): GraphTexts {
  return {
    title: vscode.l10n.t("Graph"),
    scope: vscode.l10n.t("Scope"),
    wholeBase: vscode.l10n.t("Whole base"),
    aroundNote: vscode.l10n.t("Around the note"),
    distance: vscode.l10n.t("Distance"),
    findNote: vscode.l10n.t("Find a note"),
    rearrange: vscode.l10n.t("Rearrange"),
    rearrangeHelp: vscode.l10n.t("Compute new positions"),
    fit: vscode.l10n.t("Fit"),
    fitHelp: vscode.l10n.t("Display the whole graph"),
    filters: vscode.l10n.t("Filters"),
    graphHelp: vscode.l10n.t(
      "Graph of the notes. The Notes and Backlinks views give the same information as lists.",
    ),
    notes: vscode.l10n.t("Notes"),
    connections: vscode.l10n.t("Connections"),
    status: vscode.l10n.t("Status"),
    tag: vscode.l10n.t("Tag"),
    project: vscode.l10n.t("Project"),
    orphansOnly: vscode.l10n.t("Orphan notes only"),
    relations: vscode.l10n.t("Relations"),
    links: vscode.l10n.t("Links"),
    inclusions: vscode.l10n.t("Inclusions"),
    projects: vscode.l10n.t("Projects"),
    anyStatus: vscode.l10n.t("Any status"),
    anyTag: vscode.l10n.t("Any tag"),
    anyProject: vscode.l10n.t("Any project"),
    noType: vscode.l10n.t("no type"),
    count: vscode.l10n.t("Notes: {0} of {1} · Connections: {2}"),
    countOrphans: vscode.l10n.t("Notes: {0} of {1} · Connections: {2} · Orphans: {3}"),
    emptyBase: vscode.l10n.t("This knowledge base has no notes yet."),
    noActiveNote: vscode.l10n.t("Open a note to see what surrounds it."),
    noMatch: vscode.l10n.t("No note matches these filters."),
    orphan: vscode.l10n.t("Orphan: no connection with another note"),
    linksTo: vscode.l10n.t("links to"),
    includes: vscode.l10n.t("includes"),
    belongsTo: vscode.l10n.t("belongs to the project"),
    times: vscode.l10n.t("{0} ({1} times)"),
  };
}
