/** Part of the beginning of a note, as plain text. */
export interface PreviewBlock {
  kind: "heading" | "text" | "item" | "code";
  text: string;
}

/** What is displayed of a note, a section or a fragment without opening it. */
export interface NotePreview {
  path: string;
  /** With that of the section, or the name of the fragment. */
  title: string;
  type?: string;
  status?: string;
  tags: string[];
  /** Absent for a section or a fragment. */
  description?: string;
  /** The first ones. Empty if the file cannot be read. */
  blocks: PreviewBlock[];
}
