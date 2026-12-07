import Link from "next/link";

export default function ContentUnavailable({ type, status }: { type: "proyecto" | "novedad"; status?: number }) {
  const list = type === "proyecto" ? "/admin/proyectos" : "/admin/novedades";
  return <div className="mx-auto max-w-3xl px-4 py-8">
    <section role="alert" className="rounded-xl border border-neutral-800 bg-neutral-950 p-6 text-neutral-200">
      <h1 className="text-xl font-semibold text-white">{status === 404 ? "Contenido no encontrado" : "Contenido no disponible"}</h1>
      <p className="mt-2 text-sm text-neutral-400">
        {status === 403 ? `No tenés permiso para consultar este ${type}.` : status === 404 ? `No se encontró este ${type}.` : `No se pudo cargar este ${type}. Intentá nuevamente desde el listado.`}
      </p>
      <Link href={list} className="mt-4 inline-flex rounded-lg border border-primary px-4 py-2 text-sm font-semibold text-primary-light transition hover:bg-primary/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-light">Volver al listado</Link>
    </section>
  </div>;
}
