/** Versions are non-negative integers. Absence is never revision zero. */
export function requireEditorialVersion(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new Error("Falta una versión editorial válida. Recargá explícitamente los datos antes de continuar.");
  }
  return value;
}

export function readEditorialRevision(headers: Headers): number | null {
  const raw = headers.get("X-Editorial-Revision");
  if (raw === null) return null;
  if (!/^\d+$/.test(raw)) throw new Error("La respuesta contiene una revisión editorial inválida.");
  return requireEditorialVersion(Number(raw));
}

export type ConflictKind = "version" | "editorial-lock" | "resolved-proposal" | "conflict";

export class EditorialHttpError extends Error {
  readonly conflictKind?: ConflictKind;
  constructor(readonly status: number, message: string, readonly body: unknown) {
    super(message);
    this.name = "EditorialHttpError";
    if (status === 409) {
      // Backend currently exposes messages, not stable machine-readable codes.
      this.conflictKind = /propuesta.*(?:resuelta|no est[aá] pendiente)/i.test(message) ? "resolved-proposal"
        : /propuesta.*pendiente|bloquead.*propuesta/i.test(message) ? "editorial-lock"
        : /(?:modificad|versi[oó]n|revisi[oó]n|cambi[oó].*desde)/i.test(message) ? "version" : "conflict";
    }
  }
}

export async function parseEditorialResponse<T>(res: Response): Promise<T> {
  const text = res.status === 204 ? "" : await res.text();
  let data: unknown = null;
  if (text) { try { data = JSON.parse(text); } catch { data = text; } }
  if (!res.ok) {
    const fields = data && typeof data === "object" ? data as Record<string, unknown> : {};
    const message = [fields.detail, fields.message, fields.error].find((v) => typeof v === "string");
    throw new EditorialHttpError(res.status, typeof message === "string" ? message : `Error ${res.status}`, data);
  }
  return data as T;
}

export type MutationConfirmation = { version: number | null; terminal?: boolean };
export type EditingIdentity =
  | { mode: "direct" | "own-draft"; contentType: "PROJECT" | "NEWS"; contentId: string }
  | { mode: "proposal"; contentType: "PROJECT" | "NEWS"; contentId: string; proposalId: string };
export type MutationObserver = { identity?: EditingIdentity; onConfirmed?: (confirmation: MutationConfirmation) => void };
export type RevisionOptions = MutationObserver & { expectedRevision: number };

export function assertDirectScope(observer: MutationObserver | undefined, type: "PROJECT" | "NEWS", contentId: string) {
  const scope = observer?.identity;
  if (scope && (scope.mode === "proposal" || scope.contentType !== type || scope.contentId !== contentId)) {
    throw new Error("La versión pertenece a otro contenido o a una propuesta. No se envió la operación.");
  }
}

export function assertProposalScope(observer: MutationObserver | undefined, proposalId: string) {
  const scope = observer?.identity;
  if (scope && (scope.mode !== "proposal" || scope.proposalId !== proposalId)) {
    throw new Error("La versión pertenece al original o a otra propuesta. No se envió la operación.");
  }
}

export function revisionUrl(path: string, revision: unknown): string {
  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}expectedRevision=${requireEditorialVersion(revision)}`;
}

export async function parseDirectMutation<T>(res: Response, observer?: MutationObserver, terminal = false): Promise<T> {
  const data = await parseEditorialResponse<T>(res);
  const revision = readEditorialRevision(res.headers);
  const bodyRevision = data && typeof data === "object" && "editorialRevision" in data
    ? requireEditorialVersion(data.editorialRevision) : null;
  if (revision !== null && bodyRevision !== null && revision !== bodyRevision) {
    throw new Error("El cuerpo y la cabecera no confirman la misma revisión. Recargá explícitamente los datos.");
  }
  observer?.onConfirmed?.({ version: revision ?? bodyRevision, terminal });
  return data;
}

export function editorialErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof EditorialHttpError && error.status === 409) {
    return `${error.message} Tus cambios locales se conservan. Podés consultar el contenido o recargarlo explícitamente; no se reintentó la operación.`;
  }
  return error instanceof Error ? error.message : fallback;
}
