"use client";
import React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { dismissRestrictedAccess } from "@/lib/access-notice";

function AccessNotice() {
    const router = useRouter();
    const pathname = usePathname();
    const params = useSearchParams();
    const search = params.toString();
    const [dismissed, setDismissed] = React.useState(false);
    React.useEffect(() => setDismissed(false), [pathname, search]);
    if (params.get("acceso") !== "restringido" || dismissed) return null;
    return <div role="status" className="mx-2 mt-4 flex flex-col gap-3 rounded-xl border border-amber-800 bg-neutral-950 p-4 text-sm text-amber-100 sm:flex-row sm:items-center sm:justify-between">
        <span>No tenés permiso para acceder a esa sección. Te llevamos a una sección disponible para tu rol.</span>
        <button type="button" className="self-end rounded-lg border border-amber-700 px-3 py-1.5 hover:bg-neutral-800 sm:shrink-0" onClick={() => {
            setDismissed(true);
            router.replace(dismissRestrictedAccess(pathname, search), { scroll: false });
        }}>Aceptar</button>
    </div>;
}

export default function AdminSidebarClient({
    isAdmin,
    isAdminLimit,
    isEditor,
    children,
}: {
    isAdmin: boolean;
    isAdminLimit: boolean;
    isEditor: boolean;
    children: React.ReactNode;
}) {
    const [open, setOpen] = React.useState(false);
    const [hasScrolled, setHasScrolled] = React.useState(false);
    const pathname = usePathname();

    React.useEffect(() => {
        setOpen(false);
    }, [pathname]);

    React.useEffect(() => {
        const updateScrollState = () => setHasScrolled(window.scrollY > 0);
        updateScrollState();
        window.addEventListener("scroll", updateScrollState, { passive: true });
        return () => window.removeEventListener("scroll", updateScrollState);
    }, [pathname]);

    React.useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") setOpen(false);
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, []);

    const canManageProjects = isAdmin || isAdminLimit || isEditor;
    const canManageNews = isAdmin || isAdminLimit || isEditor;
    const canManagePreserve = isAdmin || isAdminLimit;
    const canManageHome = isAdmin || isAdminLimit;
    const isNewsPath = pathname === "/admin/novedades" || pathname.startsWith("/admin/novedades/") || pathname === "/admin/novedades-ia";
    const isPreservePath = pathname === "/admin/preservar";

    return (
        <>
            <div className="min-h-screen w-full overflow-x-clip bg-gray-800 text-neutral-100">
                {/* Topbar solo mobile: título + hamburguesa */}
                {/* <div className="xl:hidden sticky top-0 z-30 bg-gray-900/80 backdrop-blur border-b border-neutral-800"> */}
                <div className="lg:hidden sticky z-40 bg-gray-900/80 backdrop-blur border-b border-neutral-800" style={{ top: hasScrolled ? "var(--public-navbar-height, 0px)" : "0px" }}>
                    <div className="mx-auto max-w-screen-2xl px-4 h-12 flex items-center justify-between">
                        {/* Título: lo sobreescribe cada página si quiere (ver ReservasPage) */}
                        <h1 className="text-base font-medium">Secciones</h1>
                        <button
                            aria-label="Abrir menú"
                            onClick={() => setOpen(true)}
                            className="inline-flex items-center gap-2 rounded-lg border border-neutral-700 px-3 py-1.5 hover:bg-neutral-800"
                        >
                            <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current">
                                <rect x="3" y="6" width="18" height="2" rx="1" />
                                <rect x="3" y="11" width="18" height="2" rx="1" />
                                <rect x="3" y="16" width="18" height="2" rx="1" />
                            </svg>
                        </button>
                    </div>
                </div>

                {/* grid principal */}
                <div className="mx-auto max-w-screen-2xl grid grid-cols-12 gap-6">
                    {/* <div className="hidden xl:flex bg-gray-900 items-center mx-auto px-8 justify-between w-[100vw]"> */}
                   <div className="hidden lg:flex lg:sticky col-span-12 z-40 bg-gray-900 items-center px-8 w-full" style={{ top: hasScrolled ? "var(--public-navbar-height, 0px)" : "0px" }}>

                        <h1 className="text-base font-medium">Secciones</h1>
                        <div className="h-12 flex items-center gap-x-6  ml-auto">

                            {!isEditor && <Link href="/admin/reservas"
                                className={`px-3 py-2 rounded-lg text-sm hover:bg-neutral-800 ${pathname === "/admin/reservas" ? "bg-neutral-800 text-white" : "text-neutral-300"}`}>
                                Reservas
                            </Link>}

                            {!isEditor && <Link href="/admin/calendario"
                                className={`px-3 py-2 rounded-lg text-sm hover:bg-neutral-800 ${pathname === "/admin/calendario" ? "bg-neutral-800 text-white" : "text-neutral-300"}`}>
                                Calendario
                            </Link>}
                            {isAdmin && (
                                <Link href="/admin/usuarios"
                                    className={`px-3 py-2 rounded-lg text-sm hover:bg-neutral-800 ${pathname === "/admin/usuarios" ? "bg-neutral-800 text-white" : "text-neutral-300"}`}>
                                    Usuarios
                                </Link>
                            )}
                            {canManageProjects && (
                                <Link href="/admin/proyectos"
                                    className={`px-3 py-2 rounded-lg text-sm hover:bg-neutral-800 ${pathname === "/admin/proyectos" || pathname.startsWith("/admin/proyectos/") ? "bg-neutral-800 text-white" : "text-neutral-300"}`}>
                                    Proyectos
                                </Link>
                            )}
                            {canManageNews && (
                                <Link href="/admin/novedades"
                                    className={`px-3 py-2 rounded-lg text-sm hover:bg-neutral-800 ${isNewsPath ? "bg-neutral-800 text-white" : "text-neutral-300"}`}>
                                    Novedades
                                </Link>
                            )}
                            {(isAdmin || isAdminLimit || isEditor) && (
                                <Link href="/admin/propuestas"
                                    className={`px-3 py-2 rounded-lg text-sm hover:bg-neutral-800 ${pathname.startsWith("/admin/propuestas") ? "bg-neutral-800 text-white" : "text-neutral-300"}`}>
                                    Propuestas
                                </Link>
                            )}
                            {!isEditor && canManageHome && (
                                <Link href="/admin/home"
                                    className={`px-3 py-2 rounded-lg text-sm hover:bg-neutral-800 ${pathname === "/admin/home" ? "bg-neutral-800 text-white" : "text-neutral-300"}`}>
                                    Home
                                </Link>
                            )}
                            {!isEditor && canManagePreserve && (
                                <Link href="/admin/preservar"
                                    className={`px-3 py-2 rounded-lg text-sm hover:bg-neutral-800 ${isPreservePath ? "bg-neutral-800 text-white" : "text-neutral-300"}`}>
                                    Conservar
                                </Link>
                            )}

                        </div>
                    </div>
                    {/* <main className="col-span-12 px-4 min-w-0"> */}
                    <main className="col-span-12 px-0 md:px-2 min-w-0">
                        <React.Suspense fallback={null}><AccessNotice /></React.Suspense>
                        {children}
                    </main>
                </div>


                {/* Drawer mobile (overlay + panel) con animación */}
                {/* Overlay con fade */}
                <div
                    onClick={() => setOpen(false)}
                    className={`fixed inset-0 z-40 bg-black/50 lg:hidden transition-opacity duration-300 ${open ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"}`}
                />

                {/* Panel lateral con slide-in / slide-out */}
                <div
                    className={`fixed z-50 inset-y-0 left-0 w-72 max-w-[80vw] bg-neutral-950/90 border-r border-neutral-800 p-4 shadow-2xl lg:hidden transform transition-transform duration-300 ease-out ${open ? "translate-x-0" : "-translate-x-full"}`}
                >
                    <div className="flex items-center justify-between mb-3">
                        <p className="text-xs uppercase tracking-wide text-neutral-400">
                            Secciones
                        </p>
                        <button
                            onClick={() => setOpen(false)}
                            aria-label="Cerrar"
                            className="rounded-md px-2 py-1 hover:bg-neutral-900 text-neutral-300"
                        >
                            ✕
                        </button>
                    </div>

                    <nav>
                        <ul className="space-y-1 text-neutral-200 text-sm">
                            {!isEditor && <li>
                                <Link
                                    href="/admin/reservas"
                                    className={`block rounded-xl px-3 py-2 hover:bg-neutral-800 ${pathname === "/admin/reservas" ? "bg-neutral-900" : ""}`}
                                >
                                    Reservas
                                </Link>
                            </li>}

                            {!isEditor && <li>
                                <Link
                                    href="/admin/calendario"
                                    className={`block rounded-xl px-3 py-2 hover:bg-neutral-800 ${pathname === "/admin/calendario" ? "bg-neutral-900" : ""}`}
                                >
                                    Calendario
                                </Link>
                            </li>}

                            <li>
                                <Link
                                    href={isEditor ? "/admin/novedades" : "/admin"}
                                    className={`block rounded-xl px-3 py-2 hover:bg-neutral-800 ${pathname === "/admin" ? "bg-neutral-900" : ""}`}
                                >
                                    Panel de Administración
                                </Link>
                            </li>

                            {isAdmin && (
                                <li>
                                    <Link
                                        href="/admin/usuarios"
                                        className={`block rounded-xl px-3 py-2 hover:bg-neutral-800 ${pathname === "/admin/usuarios" ? "bg-neutral-900" : ""}`}
                                    >
                                        Usuarios
                                    </Link>
                                </li>
                            )}
                            {canManageProjects && (
                                <li>
                                    <Link
                                        href="/admin/proyectos"
                                        className={`block rounded-xl px-3 py-2 hover:bg-neutral-800 ${pathname === "/admin/proyectos" || pathname.startsWith("/admin/proyectos/") ? "bg-neutral-900" : ""}`}
                                    >
                                        Proyectos
                                    </Link>
                                </li>
                            )}
                            {canManageNews && (
                                <li>
                                    <Link
                                        href="/admin/novedades"
                                        className={`block rounded-xl px-3 py-2 hover:bg-neutral-800 ${isNewsPath ? "bg-neutral-900" : ""}`}
                                    >
                                        Novedades
                                    </Link>
                                </li>
                            )}
                            {(isAdmin || isAdminLimit || isEditor) && (
                                <li>
                                    <Link href="/admin/propuestas" className={`block rounded-xl px-3 py-2 hover:bg-neutral-800 ${pathname.startsWith("/admin/propuestas") ? "bg-neutral-900" : ""}`}>
                                        Propuestas
                                    </Link>
                                </li>
                            )}
                            {!isEditor && canManageHome && (
                                <li>
                                    <Link
                                        href="/admin/home"
                                        className={`block rounded-xl px-3 py-2 hover:bg-neutral-800 ${pathname === "/admin/home" ? "bg-neutral-900" : ""}`}
                                    >
                                        Home
                                    </Link>
                                </li>
                            )}
                            {!isEditor && canManagePreserve && (
                                <li>
                                    <Link
                                        href="/admin/preservar"
                                        className={`block rounded-xl px-3 py-2 hover:bg-neutral-800 ${isPreservePath ? "bg-neutral-900" : ""}`}
                                    >
                                        Conservar
                                    </Link>
                                </li>
                            )}
                        </ul>
                    </nav>
                </div>
            </div>
        </>
    );
}
