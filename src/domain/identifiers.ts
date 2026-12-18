export const schemaVersion = 1;

export const statuses: readonly string[] = ["draft", "stable", "archived"];

/** Canonical form: lowercase, with hyphens. Any UUID version is accepted. */
export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value);
}

export function isAnchor(value: string): boolean {
  return /^[a-z0-9][a-z0-9-]*$/.test(value);
}

/** Form of the types of notes and of relations. */
export function isTypeName(value: string): boolean {
  return /^[a-z][a-z0-9-]*$/.test(value);
}
