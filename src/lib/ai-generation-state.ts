/** Compare exactly the normalized fields submitted to the generation endpoint. */
export function generationFingerprint(input: Record<string, unknown>) {
  return JSON.stringify(Object.keys(input).sort().map((key) => [
    key,
    typeof input[key] === "string" ? input[key].trim() : input[key] ?? null,
  ]));
}

export function canGenerateDraft(valid: boolean, busy: boolean, current: string, confirmed: string | null) {
  return valid && !busy && current !== confirmed;
}

export function hasManualDraftChanges<T extends Record<string, unknown>>(draft: T | null, generated: T | null) {
  return Boolean(draft && generated && generationFingerprint(draft) !== generationFingerprint(generated));
}
