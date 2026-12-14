import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import Module, { createRequire } from "node:module";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const require = createRequire(import.meta.url);
let currentRole = null;
const moduleCache = new Map();
function load(relative) {
  const filename = path.resolve(relative);
  if (moduleCache.has(filename)) return moduleCache.get(filename);
  const compiled = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const instance = new Module(filename);
  instance.filename = filename;
  instance.paths = Module._nodeModulePaths(path.dirname(filename));
  instance.require = (name) => name === "next/navigation"
    ? { redirect: (destination) => { throw new Error(`REDIRECT:${destination}`); }, useRouter: () => ({ push: () => {} }), usePathname: () => "/admin/novedades", useSearchParams: () => new URLSearchParams() }
    : name === "next/link" ? ({ href, children, ...props }) => React.createElement("a", { href, ...props }, children)
    : name === "@/lib/auth" ? { getAuthInfo: async () => ({ role: currentRole, isAdmin: currentRole === "ROLE_ADMIN", isAdminLimit: currentRole === "ROLE_MANAGER", isEditor: currentRole === "ROLE_EDITOR" }) }
    : name === "@/components/admin/projects/ProjectEditForm" || name === "@/components/admin/news/NewsEditForm" ? { __esModule: true, default: () => null }
    : name.startsWith("@/") ? load(`src/${name.slice(2)}${fs.existsSync(path.resolve(`src/${name.slice(2)}.ts`)) ? ".ts" : ".tsx"}`)
    : name.startsWith(".") ? load(`${path.resolve(path.dirname(filename), name)}${fs.existsSync(path.resolve(path.dirname(filename), name + ".ts")) ? ".ts" : ".tsx"}`)
    : require(name);
  instance._compile(compiled, filename);
  moduleCache.set(filename, instance.exports);
  return instance.exports;
}

const { USER_ROLE_LABELS, adminLanding, canViewAdminPage, safeLoginDestination } = load("src/lib/admin-access.ts");
const { requireAdminPage } = load("src/lib/require-admin-page.ts");
const AdminSidebarClient = load("src/components/AdminSidebarClient.tsx").default;
const { createSubmissionGate } = load("src/lib/submission-gate.ts");
const { canCreateUser, canSaveUserChanges } = load("src/lib/user-form-state.ts");
const { dismissRestrictedAccess } = load("src/lib/access-notice.ts");
const homeLayout = load("src/app/admin/home/layout.tsx").default;
const preserveLayout = load("src/app/admin/preservar/layout.tsx").default;
const { listingEditAction, listingMutationError, pendingProposalFor } = load("src/lib/editorial-listing.ts");
const { EditorialHttpError } = load("src/lib/editorial-http.ts");
const consultProjectPage = load("src/app/admin/proyectos/[id]/consultar/page.tsx").default;
const consultNewsPage = load("src/app/admin/novedades/[id]/consultar/page.tsx").default;
const { default: MediaGalleryManager, mediaGalleryMetadataChanged, uploadGalleryImages } = load("src/components/admin/media/MediaGalleryManager.tsx");
const ActionIconButton = load("src/components/admin/ActionIconButton.tsx").default;
const { formatAdminDateTime } = load("src/lib/admin-date-time.ts");
const { proposalStatusLabel, validProposalText } = load("src/lib/editorial-review-ui.ts");

test("una carga rechazada muestra acceso no disponible sin montar formularios ni revelar el contenido", () => {
  const ContentUnavailable = load("src/components/admin/ContentUnavailable.tsx").default;
  for (const type of ["proyecto", "novedad"]) {
    for (const status of [403, 404]) {
      const html = renderToStaticMarkup(React.createElement(ContentUnavailable, { type, status }));
      assert.match(html, /Volver al listado/);
      assert.match(html, status === 403 ? /No tenés permiso/ : /no encontrado/i);
      assert.doesNotMatch(html, /galer[ií]a|documento|Avances del proyecto/);
    }
  }
});

test("la vista previa de novedades contiene texto completo y usa la denominación acordada", () => {
  const Preview = load("src/components/admin/news/NewsWebPreview.tsx").default;
  const ending = "CIERRE DEL CONTENIDO GENERADO";
  const html = renderToStaticMarkup(React.createElement(Preview, { title: "Novedad", summary: "Resumen", content: "Texto ".repeat(150) + ending, slug: "novedad" }));
  assert.match(html, /Vista previa web/);
  assert.match(html, new RegExp(ending));
  assert.doesNotMatch(html, /max-h-40|overflow-hidden whitespace-pre-wrap/);
});

test("editar una imagen solo requiere guardar cuando difieren sus metadatos confirmados", () => {
  const confirmed = { id: "image-1", caption: null, altText: null, mediaAssetId: "asset-1" };
  assert.equal(mediaGalleryMetadataChanged(confirmed, confirmed), false);
  assert.equal(mediaGalleryMetadataChanged({ ...confirmed }, confirmed), false);
  assert.equal(mediaGalleryMetadataChanged({ ...confirmed, mediaAssetId: "asset-2" }, confirmed), false); // reemplazo ya persistido por separado
  assert.equal(mediaGalleryMetadataChanged({ ...confirmed, caption: "Nuevo epígrafe" }, confirmed), true);
  assert.equal(mediaGalleryMetadataChanged({ ...confirmed, altText: "Descripción" }, confirmed), true);
});

test("los formularios abiertos solo desplazan cuando quedan fuera del área visible", () => {
  const { shouldScrollToOpenedForm } = load("src/components/admin/useScrollToOpenedForm.ts");
  assert.equal(shouldScrollToOpenedForm(300, 900), false);
  assert.equal(shouldScrollToOpenedForm(80, 900), true); // encabezado fijo
  assert.equal(shouldScrollToOpenedForm(850, 900), true);
});

test("las páginas de IA transmiten el rol MANAGER a los formularios de creación", async () => {
  const projectPage = load("src/app/admin/proyectos-ia/page.tsx").default;
  const newsPage = load("src/app/admin/novedades-ia/page.tsx").default;
  currentRole = "ROLE_MANAGER";
  try {
    for (const page of [projectPage, newsPage]) {
      const tree = await page();
      const form = tree.props.children[1];
      assert.equal(form.props.isManager, true);
      assert.equal(form.props.isEditor, false);
    }
  } finally { currentRole = null; }
});

test("administrative timestamps use Argentina time without shifting date-only editorial fields", () => {
  assert.equal(formatAdminDateTime("2026-12-02T20:37:00Z"), "02/12/2026, 17:37 hs");
  assert.equal(formatAdminDateTime("2026-12-03T02:05:00+00:00"), "02/12/2026, 23:05 hs");
  assert.equal(formatAdminDateTime("2026-12-02"), "-");
  assert.equal(formatAdminDateTime("2026-12-02T20:37:00"), "-");
});

test("proposal text can be saved only with valid field values and resolved statuses stay explicit", () => {
  const fields = { title: "Proyecto", summary: "Resumen", content: "Contenido", slug: "proyecto" };
  assert.equal(validProposalText("PROJECT", fields), true);
  assert.equal(validProposalText("PROJECT", { ...fields, title: " ".repeat(2) }), false);
  assert.equal(validProposalText("PROJECT", { ...fields, title: "x".repeat(141) }), false);
  assert.equal(validProposalText("NEWS", { ...fields, editorialDate: "2026-12-02" }), true);
  assert.equal(validProposalText("NEWS", { ...fields, editorialDate: "02/12/2026" }), false);
  assert.deepEqual(["PENDING", "APPROVED", "DISCARDED", "WITHDRAWN"].map(proposalStatusLabel), ["Pendiente", "Aprobada", "Descartada", "Retirada"]);
});

test("action icon explains its operation on hover and keyboard focus", () => {
  const html = renderToStaticMarkup(React.createElement(ActionIconButton, {
    label: "Retomar propuesta",
    children: React.createElement("svg", { "aria-hidden": "true" }),
  }));
  assert.match(html, /aria-label="Retomar propuesta"/);
  assert.match(html, /role="tooltip"/);
  assert.match(html, /group-hover:opacity-100/);
  assert.match(html, /group-focus-within:opacity-100/);
  assert.match(html, />Retomar propuesta<\/span>/);

  const blocked = renderToStaticMarkup(React.createElement(ActionIconButton, {
    label: "Publicar", disabled: true, disabledReason: "Propuesta editorial pendiente", children: "icono",
  }));
  assert.match(blocked, /aria-label="Publicar: Propuesta editorial pendiente"/);
  assert.match(blocked, /disabled=""/);
});

test("visible roles and default landings match the approved matrix", () => {
  assert.deepEqual(USER_ROLE_LABELS, {
    ADMIN: "Administrador total", MANAGER: "Administrador limitado", EDITOR: "Editor de contenidos",
  });
  assert.equal(adminLanding("ROLE_EDITOR"), "/admin/novedades");
  assert.equal(adminLanding("ROLE_MANAGER"), "/admin");
  assert.equal(safeLoginDestination("/admin/reservas", "ROLE_EDITOR"), "/admin/novedades");
  assert.equal(safeLoginDestination("/admin/reservas", "ROLE_MANAGER"), "/admin/reservas");
  assert.equal(safeLoginDestination("//external.example", "ROLE_ADMIN"), "/admin");
});

test("server guard blocks direct URL render by role and redirects to an allowed section", async () => {
  for (const role of ["ROLE_ADMIN", "ROLE_MANAGER", "ROLE_EDITOR"]) {
    currentRole = role;
    for (const page of ["dashboard", "users", "calendar", "reservations", "home", "preserve"]) {
      const allowed = role === "ROLE_ADMIN" || (role === "ROLE_MANAGER" && page !== "users")
        || (role === "ROLE_EDITOR" && (page === "calendar" || page === "reservations"));
      assert.equal(canViewAdminPage(role, page), allowed);
      if (allowed) await assert.doesNotReject(requireAdminPage(page));
      else await assert.rejects(requireAdminPage(page), new RegExp(`REDIRECT:${adminLanding(role)}\\?acceso=restringido`));
    }
  }
  currentRole = null;
  await assert.rejects(requireAdminPage("users"), /REDIRECT:\/login/);
});

test("editor navigation shows reservations and calendar on desktop and mobile without other restricted sections", () => {
  const html = renderToStaticMarkup(React.createElement(AdminSidebarClient, {
    isAdmin: false, isAdminLimit: false, isEditor: true, children: React.createElement("div"),
  }));
  assert.equal((html.match(/href="\/admin\/reservas"/g) ?? []).length, 2);
  assert.equal((html.match(/href="\/admin\/calendario"/g) ?? []).length, 2);
  assert.doesNotMatch(html, /href="\/admin\/(usuarios|home|preservar)"/);
});

test("Home and Conservar layouts refuse to render for Editor but allow Admin and Manager", async () => {
  for (const layout of [homeLayout, preserveLayout]) {
    currentRole = "ROLE_EDITOR";
    await assert.rejects(layout({ children: "form" }), /REDIRECT:\/admin\/novedades\?acceso=restringido/);
    for (const role of ["ROLE_ADMIN", "ROLE_MANAGER"]) {
      currentRole = role;
      assert.equal(await layout({ children: "form" }), "form");
    }
  }
});

test("user buttons require valid fields and editing requires a pending change", () => {
  const original = { firstName: "Maria", lastName: "Perez", email: "maria@example.com", phone: null, role: "EDITOR" };
  assert.equal(canCreateUser(original, "password8"), true);
  assert.equal(canCreateUser({ ...original, firstName: "" }, "password8"), false);
  assert.equal(canCreateUser(original, "short"), false);
  assert.equal(canCreateUser({ ...original, email: "invalid" }, "password8"), false);
  assert.equal(canCreateUser({ ...original, phone: "123" }, "password8"), false);
  assert.equal(canSaveUserChanges(original, original), false);
  assert.equal(canSaveUserChanges({ ...original, email: "Maria@Example.com" }, original), false);
  assert.equal(canSaveUserChanges(original, { ...original, firstName: "Mariana" }), true);
  assert.equal(canSaveUserChanges(original, { ...original, firstName: "M" }), false);
  assert.equal(canSaveUserChanges(original, { ...original, role: "MANAGER" }), true);
  assert.equal(canSaveUserChanges({ ...original, phone: "1234567890" }, { ...original, phone: "" }), true);
});

test("accepting a restricted-access notice removes only its query parameter", () => {
  assert.equal(dismissRestrictedAccess("/admin/novedades", "acceso=restringido"), "/admin/novedades");
  assert.equal(dismissRestrictedAccess("/admin/novedades", "filtro=propias&acceso=restringido&pagina=2"), "/admin/novedades?filtro=propias&pagina=2");
  assert.equal(dismissRestrictedAccess("/admin/novedades", "acceso=restringido&acceso=otro&tag=a&tag=b"), "/admin/novedades?acceso=otro&tag=a&tag=b");
});

test("list action distinguishes consultation, first proposal, own proposal and a foreign lock", () => {
  const own = { id: "proposal-1", contentType: "PROJECT", contentId: "project-1", status: "PENDING" };
  assert.equal(pendingProposalFor([own], "PROJECT", "project-1"), own);
  assert.equal(pendingProposalFor([own], "NEWS", "project-1"), undefined);
  assert.equal(listingEditAction(false, "PUBLISHED", false), "edit");
  assert.equal(listingEditAction(true, "PUBLISHED", false), "propose");
  assert.equal(listingEditAction(true, "DRAFT", false), "edit");
  assert.equal(listingEditAction(true, "ARCHIVED", false), "consult");
  assert.equal(listingEditAction(true, "PUBLISHED", true, own.id), "resume");
  assert.equal(listingEditAction(true, "PUBLISHED", true), "blocked");
  assert.equal(listingEditAction(false, "PUBLISHED", true, own.id), "blocked");
});

test("dedicated consultation routes pass read-only mode for all three roles", async () => {
  for (const role of ["ROLE_ADMIN", "ROLE_MANAGER", "ROLE_EDITOR"]) {
    currentRole = role;
    const project = await consultProjectPage({ params: Promise.resolve({ id: "project-1" }) });
    const news = await consultNewsPage({ params: Promise.resolve({ id: "news-1" }) });
    assert.equal(project.props.readOnly, true);
    assert.equal(project.props.projectId, "project-1");
    assert.equal(news.props.readOnly, true);
    assert.equal(news.props.newsId, "news-1");
  }
  currentRole = null;
  await assert.rejects(consultProjectPage({ params: Promise.resolve({ id: "project-1" }) }), /REDIRECT:\/login/);
  await assert.rejects(consultNewsPage({ params: Promise.resolve({ id: "news-1" }) }), /REDIRECT:\/login/);
});

test("the reused gallery omits mutation controls in consultation mode", () => {
  const props = {
    title: "Galería", description: "Administrar multimedia", emptyMessage: "Sin multimedia",
    loadItems: async () => [], createItem: async () => ({}), updateItem: async () => ({}),
    deleteItem: async () => {}, uploadImage: async () => ({}), batch: async () => {},
    reorderItem: async () => ({}), replaceImage: async () => ({}),
  };
  const editable = renderToStaticMarkup(React.createElement(MediaGalleryManager, props));
  const consultation = renderToStaticMarkup(React.createElement(MediaGalleryManager, { ...props, readOnly: true }));
  assert.match(editable, /Agregar imagenes/);
  assert.doesNotMatch(consultation, /Agregar imagenes|Agregar video de YouTube/);
  assert.match(consultation, /Imágenes y videos de YouTube asociados/);
});

test("list conflicts explain the operation without claiming unsaved form changes", () => {
  const locked = new EditorialHttpError(409, "El contenido tiene una propuesta editorial pendiente", {});
  assert.equal(listingMutationError(locked, "proyecto", "fallback"), "No podés modificar este proyecto hasta que se resuelva la propuesta editorial.");
  assert.equal(listingMutationError(locked, "novedad", "fallback"), "No podés modificar esta novedad hasta que se resuelva la propuesta editorial.");
  const stale = new EditorialHttpError(409, "El proyecto fue modificado por otro usuario", {});
  assert.match(listingMutationError(stale, "proyecto", "fallback"), /Actualizá el listado/);
  assert.doesNotMatch(listingMutationError(stale, "proyecto", "fallback"), /cambios locales/);
});

test("submission lock resets after success, rejection and an early validation return", async () => {
  const gate = createSubmissionGate();
  const pending = [];
  const setPending = (value) => pending.push(value);
  let release;
  const first = gate(setPending, () => new Promise((resolve) => { release = resolve; }));
  assert.equal(await gate(setPending, async () => { throw new Error("duplicate request"); }), false);
  release();
  assert.equal(await first, true);
  await assert.rejects(gate(setPending, async () => { throw new Error("server failure"); }), /server failure/);
  assert.equal(await gate(setPending, async () => {}), true);
  assert.deepEqual(pending, [true, false, true, false, true, false]);
});

test("gallery upload shows pending state, serializes multiple images and rejects a duplicate selection", async () => {
  const gate = createSubmissionGate();
  const pending = [];
  const createdStates = [];
  const uploaded = [];
  let releaseFirst;
  const files = [{ name: "first.jpg" }, { name: "second.jpg" }];
  const operations = {
    uploadImage: async (file) => {
      uploaded.push(file.name);
      if (file === files[0]) await new Promise((resolve) => { releaseFirst = resolve; });
      return { id: `asset-${uploaded.length}` };
    },
    createItem: async (input) => ({ ...input, id: `item-${input.sortOrder}` }),
  };
  const first = gate((value) => pending.push(value), () => uploadGalleryImages(files, [], operations, (items) => createdStates.push(items.map((item) => item.id))));
  assert.deepEqual(pending, [true]);
  assert.equal(await gate((value) => pending.push(value), () => uploadGalleryImages(files, [], operations, () => {})), false);
  releaseFirst();
  assert.equal(await first, true);
  assert.deepEqual(uploaded, ["first.jpg", "second.jpg"]);
  assert.deepEqual(createdStates, [["item-0"], ["item-0", "item-1"]]);
  assert.deepEqual(pending, [true, false]);
  await assert.rejects(gate((value) => pending.push(value), () => uploadGalleryImages([files[0]], [], {
    ...operations, uploadImage: async () => { throw new Error("upload failed"); },
  }, () => {})), /upload failed/);
  assert.deepEqual(pending, [true, false, true, false]);
});
