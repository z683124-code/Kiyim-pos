/**
 * Sanitizes untrusted cell values to prevent CSV / Excel Formula Injection (CWE-1236).
 * Prepends a single quote (') if the string value starts with '=', '+', '-', '@', tab, carriage return, or newline.
 * Preserves numbers, booleans, null/undefined, and normal text without alteration.
 */
export function sanitizeExcelCell(val: any): any {
  if (val === null || val === undefined) return val;
  if (typeof val === "number" || typeof val === "boolean") return val;

  if (typeof val === "string") {
    if (val.length === 0) return val;

    const firstChar = val[0];
    if (
      firstChar === "\t" ||
      firstChar === "\r" ||
      firstChar === "\n" ||
      firstChar === "=" ||
      firstChar === "+" ||
      firstChar === "-" ||
      firstChar === "@"
    ) {
      return "'" + val;
    }

    const trimmed = val.trimStart();
    if (
      trimmed.length > 0 &&
      (trimmed[0] === "=" || trimmed[0] === "+" || trimmed[0] === "-" || trimmed[0] === "@")
    ) {
      return "'" + val;
    }

    return val;
  }

  return val;
}

/**
 * Sanitizes all properties in an Excel row object before converting to sheet.
 */
export function sanitizeRow<T extends Record<string, any>>(row: T): T {
  const sanitized: Record<string, any> = {};
  for (const [key, value] of Object.entries(row)) {
    sanitized[key] = sanitizeExcelCell(value);
  }
  return sanitized as T;
}
