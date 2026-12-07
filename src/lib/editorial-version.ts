import { EditorialHttpError, requireEditorialVersion } from "./editorial-http";
import type { EditingIdentity, MutationConfirmation, RevisionOptions } from "./editorial-http";
export type { EditingIdentity } from "./editorial-http";

export type VersionState = { version: number | null; busy: boolean; blocked: boolean; terminal: boolean; message: string | null };
export type MutationContext = RevisionOptions & { expectedVersion: number; identity: EditingIdentity };

/** One instance per editing screen/identity; no global version registry or automatic GET. */
export class EditorialVersionCoordinator {
  private state: VersionState = { version: null, busy: false, blocked: false, terminal: false, message: null };
  private listeners = new Set<() => void>();
  private generation = 0;
  constructor(readonly identity: EditingIdentity) {}
  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private update(patch: Partial<VersionState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((listener) => listener());
  }
  /** Call only together with initial data or an explicit, confirmed reload of ALL edited fields. */
  replaceFromLoadedData(version: unknown, applyData: () => void) {
    if (this.state.busy || this.state.terminal) throw new Error("Hay una operación en curso o el contenido fue eliminado.");
    const confirmed = requireEditorialVersion(version);
    if (this.state.version !== null && confirmed < this.state.version) throw new Error("Se descartó una respuesta anterior a la versión de esta pantalla.");
    applyData();
    this.generation++;
    this.update({ version: confirmed, blocked: false, message: null });
  }
  /** Non-persisting uploads/generation share the screen lock without changing its version. */
  async prepare<T>(operation: () => Promise<T>): Promise<T> {
    if (this.state.busy || this.state.blocked || this.state.terminal) throw new Error("Esperá o recargá explícitamente el contenido antes de continuar.");
    this.update({ busy: true });
    try { return await operation(); }
    catch (error) {
      if (error instanceof EditorialHttpError && [403, 404, 409].includes(error.status)) this.update({ blocked: true, message: error.message });
      throw error;
    } finally { this.update({ busy: false }); }
  }
  async run<T>(operation: (context: MutationContext) => Promise<T>): Promise<T> {
    if (this.state.busy) throw new Error("Esperá a que termine la operación en curso.");
    if (this.state.blocked || this.state.terminal) throw new Error(this.state.message || "Recargá explícitamente el contenido antes de continuar.");
    this.update({ busy: true });
    try { return await this.perform(operation); }
    finally { this.update({ busy: false }); }
  }
  /** Keep the screen locked across compound mutations; every step consumes its own receipt. */
  async sequence<T>(operation: (step: <R>(mutation: (context: MutationContext) => Promise<R>) => Promise<R>) => Promise<T>): Promise<T> {
    if (this.state.busy || this.state.blocked || this.state.terminal) throw new Error("Esperá o recargá explícitamente antes de continuar.");
    this.update({ busy: true });
    let completed = 0;
    let pending: Promise<unknown> | undefined;
    try {
      return await operation(async (mutation) => {
        if (pending) throw new Error("Los pasos de una secuencia deben ejecutarse de forma consecutiva.");
        if (this.state.blocked || this.state.terminal) throw new Error("La secuencia se detuvo. Recargá explícitamente.");
        pending = this.perform(mutation);
        try { const result = await pending; completed++; return result as Awaited<ReturnType<typeof mutation>>; }
        finally { pending = undefined; }
      });
    } catch (error) {
      if (pending) await pending.catch(() => undefined);
      if (completed) {
        const message = `Operación interrumpida después de ${completed} paso(s) confirmado(s). No se completó toda la operación. ${error instanceof Error ? error.message : "Recargá explícitamente."}`;
        this.update({ blocked: true, message });
        throw new Error(message, { cause: error });
      }
      throw error;
    } finally { this.update({ busy: false }); }
  }
  private async perform<T>(operation: (context: MutationContext) => Promise<T>): Promise<T> {
    const version = requireEditorialVersion(this.state.version);
    const generation = this.generation;
    let receipt: MutationConfirmation | undefined;
    this.update({ busy: true }); // synchronous: a second click cannot start another mutation
    try {
      const result = await operation({ identity: this.identity, expectedRevision: version, expectedVersion: version, onConfirmed: (value) => { receipt = value; } });
      if (generation !== this.generation) throw new Error("La respuesta pertenece a un estado anterior de la pantalla.");
      if (receipt?.terminal) {
        this.update({ terminal: true, blocked: true, message: "El contenido fue eliminado." });
      } else if (receipt?.version == null) {
        throw new Error("La operación terminó sin una versión confirmada. Tus cambios locales se conservan; recargá explícitamente antes de continuar.");
      } else {
        const confirmed = requireEditorialVersion(receipt.version);
        if (confirmed < version) throw new Error("La respuesta contiene una versión anterior. Recargá explícitamente el contenido.");
        this.update({ version: confirmed });
      }
      return result;
    } catch (error) {
      // A network/contract failure may happen AFTER commit. Never guess or retry.
      if (!(error instanceof EditorialHttpError) || [403, 404, 409].includes(error.status) || error.status >= 500) {
        this.update({ blocked: true, message: error instanceof Error ? error.message : "Recargá explícitamente el contenido." });
      }
      throw error;
    }
  }
}
