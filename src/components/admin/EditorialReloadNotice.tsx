"use client";

export default function EditorialReloadNotice({ blocked, busy, onReload, href }: { blocked: boolean; busy: boolean; onReload: () => void; href: string }) {
  if (!blocked) return null;
  return <div role="alert" className="space-y-3 rounded-xl border border-amber-800 bg-neutral-950 p-4 text-sm text-amber-100">
    <p>Otro usuario modificó este contenido. Para continuar, consultá la versión actual o recargá los datos. Los cambios locales siguen en el formulario y se reemplazarán si recargás.</p>
    <div className="flex flex-wrap gap-3">
      <a href={href} target="_blank" rel="noreferrer" className="rounded-lg border border-amber-700 px-3 py-2 font-semibold text-primary-light underline underline-offset-2 hover:bg-amber-900/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-light">Consultar en otra pestaña</a>
      <button type="button" disabled={busy} onClick={onReload} className="rounded-lg border border-amber-800 px-3 py-2 hover:bg-amber-900/40 disabled:opacity-50">Recargar datos</button>
    </div>
  </div>;
}
