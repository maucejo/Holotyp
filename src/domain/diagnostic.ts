/** UTF-16 offsets in a source, end excluded. */
export interface Range {
  start: number;
  end: number;
}

export type Severity = "error" | "warning" | "information";

/** Published codes are never reassigned. See § 9 of the document format specification. */
export const severities = {
  PKM001: "error",
  PKM101: "information",
  PKM102: "error",
  PKM103: "error",
  PKM104: "error",
  PKM105: "error",
  PKM106: "error",
  PKM107: "warning",
  PKM108: "warning",
  PKM201: "error",
  PKM301: "error",
  PKM302: "error",
  PKM303: "error",
  PKM401: "error",
  PKM402: "error",
  PKM403: "warning",
  PKM404: "warning",
  PKM405: "error",
  PKM406: "error",
  PKM407: "warning",
  PKM408: "warning",
  PKM409: "warning",
  PKM410: "warning",
  PKM501: "warning",
  PKM502: "warning",
  PKM601: "error",
  PKM602: "warning",
} as const satisfies Record<string, Severity>;

export type DiagnosticCode = keyof typeof severities;

export interface Diagnostic {
  code: DiagnosticCode;
  severity: Severity;
  message: string;
  range: Range;
}

export function diagnostic(code: DiagnosticCode, message: string, range: Range): Diagnostic {
  return {
    code,
    severity: severities[code],
    message,
    range: { start: range.start, end: range.end },
  };
}
