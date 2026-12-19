import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import Module, { createRequire } from "node:module";
import ts from "typescript";

// Compile the production TypeScript in memory. Uses only Node and the installed compiler.
const require = createRequire(import.meta.url);
const root = process.cwd();
const modules = new Map();
let authToken = "local-test-token";
function load(relative) {
  let filename = path.resolve(root, relative);
  if (!path.extname(filename)) filename += fs.existsSync(filename + ".ts") ? ".ts" : ".tsx";
  if (modules.has(filename)) return modules.get(filename).exports;
  const compiled = ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  const instance = new Module(filename);
  modules.set(filename, instance);
  instance.filename = filename;
  instance.paths = Module._nodeModulePaths(path.dirname(filename));
  instance.require = (name) => name === "next/headers" ? { cookies: async () => ({ get: () => authToken ? { value: authToken } : undefined }) }
    : name.startsWith("@/") ? load("src/" + name.slice(2))
    : name.startsWith(".") ? load(path.resolve(path.dirname(filename), name)) : require(name);
  instance._compile(compiled, filename);
  return instance.exports;
}
const http = load("src/lib/editorial-http.ts");
const { EditorialVersionCoordinator } = load("src/lib/editorial-version.ts");
const { editorialProxyResponse, protectAuthenticatedMedia } = load("src/app/api/_editorial-response.ts");
const { proposalTextUpdate } = load("src/lib/editorial-contracts.ts");
const projects = load("src/services/projects.ts");
const news = load("src/services/news.ts");
const proposals = load("src/services/editorialProposals.ts");
const { EditorialManagers, relationKey, advanceKey } = load("src/lib/editorial-managers.ts");
const { proposalChangedSections } = load("src/lib/editorial-changes.ts");
const { canGenerateDraft, generationFingerprint, hasManualDraftChanges } = load("src/lib/ai-generation-state.ts");
const makeCoordinator = (mode = "direct", contentId = "project-a") => new EditorialVersionCoordinator({ mode, contentType: "PROJECT", contentId, ...(mode === "proposal" ? { proposalId: "proposal-a" } : {}) });
const initialized = (version = 0) => { const current = makeCoordinator(); current.replaceFromLoadedData(version, () => {}); return current; };
const proposalFixture = () => ({ id: "proposal-a", contentId: "project-a", contentType: "PROJECT", baseRevision: 80, proposalVersion: 0, status: "PENDING", snapshot: { contentType: "PROJECT", title: "Base", summary: "Resumen", content: "Texto", slug: "base", featured: false, advances: [{ id: "advance-a", title: "Avance", description: "Detalle", advanceDate: "2026-12-01", imageAssetId: "private-image", gallery: [] }] } });
const newsProposalFixture = () => ({ id: "social-proposal", contentId: "news-a", contentType: "NEWS", baseRevision: 4, proposalVersion: 0, status: "PENDING", snapshot: { schemaVersion: 1, contentType: "NEWS", id: "news-a", title: "Propuesta", summary: "Resumen", content: "Contenido", slug: "propuesta", status: "PUBLISHED", editorialDate: "2026-12-01", images: [], gallery: [], social: [{ id: "instagram-original", platform: "INSTAGRAM", caption: "Original" }] } });

function proposalManagers() {
  let proposal = proposalFixture();
  proposal.snapshot.gallery = []; proposal.snapshot.documents = [];
  const coordinator = makeCoordinator("proposal"); coordinator.replaceFromLoadedData(0, () => {});
  const managers = new EditorialManagers(coordinator, { get: () => proposal, confirmed: (next) => { proposal = next; } });
  return { managers, coordinator, get: () => proposal };
}
const galleryInput = { kind: "IMAGE", sourceType: "MEDIA_ASSET", mediaAssetId: "asset-a", caption: "Epígrafe", sortOrder: 0 };
const advanceInput = { title: "Nuevo", description: "Descripción", advanceDate: "2026-12-01" };

for (const kind of ["PROJECT", "NEWS"]) test(`${kind} generation locks an unchanged brief and confirms before replacing manual edits`, () => {
  const brief = kind === "PROJECT"
    ? { description: "Bosque", objective: "Conservar", targetAudience: "Escuelas", highlights: "Alerces", imageUrl: "" }
    : { brief: "Jornada", objective: "Informar", targetAudience: "Escuelas", imageUrl: "" };
  const key = generationFingerprint(brief);
  assert.equal(canGenerateDraft(true, false, key, null), true);
  assert.equal(canGenerateDraft(true, false, key, key), false);
  assert.equal(canGenerateDraft(true, false, generationFingerprint({ ...brief, targetAudience: "Comunidad" }), key), true);
  assert.equal(canGenerateDraft(false, false, key, null), false);
  assert.equal(canGenerateDraft(true, true, key, null), false);
  assert.equal(canGenerateDraft(true, false, key, null), true); // a failed generation is retryable
  assert.equal(hasManualDraftChanges({ title: "Corregido", content: "Texto" }, { title: "Original", content: "Texto" }), true);
  assert.equal(hasManualDraftChanges({ title: "Original" }, { title: "Original" }), false);
});

for (const isEditor of [true, false]) test(`a successful project POST renders the shared gallery with its confirmed ${isEditor ? "Editor" : "administrator"} context`, async (t) => {
  const React = require("react"); const { renderToStaticMarkup } = require("react-dom/server");
  const { createdProjectContext, default: CreatedProjectGallery, CreatedProjectDocuments } = load("src/components/admin/projects-ai/CreatedProjectGallery.tsx");
  const saved = { id: "new-project", title: "Nuevo", summary: "Resumen", content: "Texto", slug: "nuevo", featured: false, status: "DRAFT", editorialRevision: 1 };
  let writes = 0;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (url === "/api/admin/projects" && init.method === "POST") return Response.json(saved, { status: 201 });
    writes++;
    assert.equal(url, "/api/admin/projects/new-project/gallery?expectedRevision=2");
    return Response.json({ ...galleryInput, id: "gallery-created" }, { status: 201, headers: { "X-Editorial-Revision": "3" } });
  });
  const response = await projects.createProject({ title: saved.title, summary: saved.summary, content: saved.content, slug: saved.slug, status: "DRAFT" });
  const created = createdProjectContext(response, isEditor);
  assert.equal(created.coordinator.identity.mode, isEditor ? "own-draft" : "direct");
  assert.equal(created.coordinator.identity.contentId, response.id);
  assert.equal(created.coordinator.getSnapshot().version, 1);
  await created.coordinator.run(async (context) => {
    assert.equal(context.expectedRevision, 1);
    context.onConfirmed({ version: 2 }); // a document saved before showing the managers
  });
  assert.match(renderToStaticMarkup(React.createElement(CreatedProjectGallery, { created })), /multimedia/);
  assert.match(renderToStaticMarkup(React.createElement(CreatedProjectDocuments, { created })), /Documentos/);
  await new EditorialManagers(created.coordinator).saveGallery(galleryInput);
  assert.equal(writes, 1);
  assert.equal(created.coordinator.getSnapshot().version, 3);
});

test("the saved project step identifies the confirmed project and offers explicit next actions", () => {
  const React = require("react"); const { renderToStaticMarkup } = require("react-dom/server");
  const { SavedProjectSummary } = load("src/components/admin/projects-ai/ProjectAiForm.tsx");
  const { createdProjectContext } = load("src/components/admin/projects-ai/CreatedProjectGallery.tsx");
  const project = { id: "confirmed-project", title: "Bosque confirmado", status: "PUBLISHED", editorialRevision: 4 };
  const created = createdProjectContext(project, false);
  const html = renderToStaticMarkup(React.createElement(SavedProjectSummary, {
    created, busy: false, onEdit: () => {}, onNew: () => {}, onList: () => {},
  }));
  assert.match(html, /Paso 3/);
  assert.match(html, /Proyecto guardado correctamente/);
  assert.match(html, /Bosque confirmado/);
  assert.match(html, /Estado:.*Publicado/);
  assert.match(html, /Continuar editando proyecto/);
  assert.match(html, /Crear otro proyecto/);
  assert.match(html, /Volver al listado/);
  assert.doesNotMatch(html, /Brief del proyecto|Proyectos existentes|Slug/);
  const selected = [];
  const summary = SavedProjectSummary({
    created, busy: false,
    onEdit: () => selected.push("edit"), onNew: () => selected.push("new"), onList: () => selected.push("list"),
  });
  const actions = summary.props.children.at(-1).props.children;
  for (const action of actions) action.props.onClick();
  assert.deepEqual(selected, ["edit", "new", "list"]);
  const busyHtml = renderToStaticMarkup(React.createElement(SavedProjectSummary, {
    created, busy: true, failedDocumentCount: 1, onEdit: () => {}, onNew: () => {}, onList: () => {},
  }));
  assert.equal((busyHtml.match(/disabled=""/g) ?? []).length, 3);
  assert.match(busyHtml, /No se pudieron asociar 1 documento/);
});

test("starting a second project uses a fresh identity and cannot mutate the previous project", async (t) => {
  const { createdProjectContext } = load("src/components/admin/projects-ai/CreatedProjectGallery.tsx");
  const first = createdProjectContext({ id: "first-project", editorialRevision: 5 }, true);
  const second = createdProjectContext({ id: "second-project", editorialRevision: 0 }, true);
  assert.equal(first.coordinator.identity.contentId, "first-project");
  assert.equal(second.coordinator.identity.contentId, "second-project");
  assert.equal(second.coordinator.getSnapshot().version, 0);
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(init.method, "POST");
    assert.equal(url, "/api/admin/projects/second-project/gallery?expectedRevision=0");
    return Response.json({ ...galleryInput, id: "second-gallery" }, { status: 201, headers: { "X-Editorial-Revision": "1" } });
  });
  await new EditorialManagers(second.coordinator).saveGallery(galleryInput);
  assert.equal(first.coordinator.getSnapshot().version, 5);
  assert.equal(second.coordinator.getSnapshot().version, 1);
});

test("a rejected project creation cannot produce a saved-project context", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json({ message: "Error de guardado" }, { status: 500 }));
  await assert.rejects(projects.createProject({ title: "Sin guardar", summary: "Resumen", content: "Texto", slug: "sin-guardar", status: "DRAFT" }));
});

for (const confirmedStatus of ["DRAFT", "PUBLISHED"]) test(`news creation announces confirmed ${confirmedStatus} before navigation`, async (t) => {
  const { createNewsWithFeedback } = load("src/components/admin/news-ai/NewsAiForm.tsx");
  const events = [];
  const requestedStatus = confirmedStatus === "DRAFT" ? "PUBLISHED" : "DRAFT";
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, "/api/admin/news");
    assert.equal(init.method, "POST");
    assert.equal(JSON.parse(init.body).status, requestedStatus);
    return Response.json({ id: "confirmed-news", status: confirmedStatus }, { status: 201 });
  });
  await createNewsWithFeedback(
    { title: "Novedad", summary: "Resumen", content: "Texto", slug: "novedad", status: requestedStatus },
    (message, ttl, kind) => events.push({ type: "toast", message, ttl, kind }),
    (href) => events.push({ type: "navigate", href }),
  );
  assert.deepEqual(events, [
    { type: "toast", message: confirmedStatus === "DRAFT" ? "Novedad guardada como borrador correctamente" : "Novedad publicada correctamente", ttl: undefined, kind: "success" },
    { type: "navigate", href: "/admin/novedades/confirmed-news/editar" },
  ]);
});

test("failed news creation neither announces success nor navigates", async (t) => {
  const { createNewsWithFeedback } = load("src/components/admin/news-ai/NewsAiForm.tsx");
  const events = [];
  t.mock.method(globalThis, "fetch", async () => Response.json({ message: "Error de guardado" }, { status: 500 }));
  await assert.rejects(createNewsWithFeedback(
    { title: "Novedad", summary: "Resumen", content: "Texto", slug: "novedad", status: "DRAFT" },
    () => events.push("toast"),
    () => events.push("navigate"),
  ));
  assert.deepEqual(events, []);
});

test("proposal social save uses its own version and confirmed snapshot without changing the other platform", async (t) => {
  const proposal = newsProposalFixture();
  const coordinator = new EditorialVersionCoordinator({ mode: "proposal", contentType: "NEWS", contentId: "news-a", proposalId: proposal.id });
  coordinator.replaceFromLoadedData(0, () => {});
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, "/api/admin/editorial-proposals/social-proposal/social/FACEBOOK?expectedVersion=0");
    assert.equal(init.method, "PUT");
    assert.deepEqual(JSON.parse(init.body), { body: "Facebook nuevo" });
    return Response.json({ ...proposal, proposalVersion: 1, snapshot: { ...proposal.snapshot, social: [
      proposal.snapshot.social[0], { platform: "FACEBOOK", draftKey: "stable-key", body: "Facebook nuevo" },
    ] } });
  });
  const confirmed = await coordinator.run((context) => proposals.saveProposalSocialContent(proposal.id, "FACEBOOK", { body: "Facebook nuevo" }, context.expectedVersion, context));
  assert.equal(coordinator.getSnapshot().version, 1);
  assert.deepEqual(confirmed.snapshot.social, [proposal.snapshot.social[0], { platform: "FACEBOOK", draftKey: "stable-key", body: "Facebook nuevo" }]);
});

test("proposal social generation uses proposal scope and does not advance its version", async (t) => {
  const coordinator = new EditorialVersionCoordinator({ mode: "proposal", contentType: "NEWS", contentId: "news-a", proposalId: "social-proposal" });
  coordinator.replaceFromLoadedData(3, () => {});
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, "/api/admin/editorial-proposals/social-proposal/social/INSTAGRAM/generate?expectedVersion=3");
    assert.equal(init.method, "POST");
    return Response.json({ platform: "INSTAGRAM", caption: "Generado" });
  });
  const result = await coordinator.prepare(() => proposals.generateProposalSocialContent("social-proposal", "INSTAGRAM", {}, 3, { identity: coordinator.identity }));
  assert.equal(result.caption, "Generado");
  assert.equal(coordinator.getSnapshot().version, 3);
});

test("saved social proposal differences identify Facebook and Instagram separately", () => {
  const proposal = newsProposalFixture();
  const original = { content: { ...proposal.snapshot, title: "Propuesta" }, social: [{ platform: "INSTAGRAM", caption: "Original" }] };
  proposal.snapshot.social[0].caption = "Instagram corregido";
  proposal.snapshot.social.push({ platform: "FACEBOOK", draftKey: "new-facebook", body: "Facebook nuevo" });
  assert.deepEqual(proposalChangedSections(proposal, original).filter((label) => label.startsWith("Texto de ")), ["Texto de Instagram", "Texto de Facebook"]);
});

test("the reused social manager respects draft, proposal and consultation contexts", () => {
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const { EditorialVersionProvider } = load("src/components/admin/EditorialVersionContext.tsx");
  const { EditorialProposalAccess } = load("src/components/admin/EditorialManagersContext.tsx");
  const { default: NewsSocialManager } = load("src/components/admin/news/NewsSocialManager.tsx");
  const newsItem = { id: "news-a", title: "Novedad", summary: "Resumen", content: "Texto", slug: "novedad", status: "DRAFT" };
  const draft = new EditorialVersionCoordinator({ mode: "own-draft", contentType: "NEWS", contentId: "news-a" });
  draft.replaceFromLoadedData(0, () => {});
  const editable = renderToStaticMarkup(React.createElement(EditorialVersionProvider, { value: draft }, React.createElement(NewsSocialManager, { news: newsItem })));
  assert.match(editable, /Generar/);
  assert.match(editable, /Preparar manualmente/);
  const consulted = renderToStaticMarkup(React.createElement(EditorialVersionProvider, { value: draft }, React.createElement(NewsSocialManager, { news: newsItem, readOnly: true })));
  assert.match(consulted, />Instagram<|>Instagram<\/button>/);
  assert.match(consulted, />Facebook<|>Facebook<\/button>/);
  assert.doesNotMatch(consulted, />Generar</);
  assert.doesNotMatch(consulted, />Guardar</);
  assert.doesNotMatch(consulted, /Preparar manualmente/);
  const proposal = newsProposalFixture();
  const proposalVersion = new EditorialVersionCoordinator({ mode: "proposal", contentType: "NEWS", contentId: "news-a", proposalId: proposal.id });
  proposalVersion.replaceFromLoadedData(0, () => {});
  const proposalMarkup = renderToStaticMarkup(React.createElement(EditorialVersionProvider, { value: proposalVersion },
    React.createElement(EditorialProposalAccess.Provider, { value: { get: () => proposal, confirmed: () => {} } },
      React.createElement(NewsSocialManager, { news: newsItem, proposalId: proposal.id }))));
  assert.match(proposalMarkup, /Redes sociales/);
  assert.throws(() => renderToStaticMarkup(React.createElement(EditorialVersionProvider, { value: proposalVersion },
    React.createElement(NewsSocialManager, { news: newsItem }))), /otro contenido editorial/);
});

test("read-only news and resolved proposal leave social navigation outside disabled editing fieldsets", () => {
  for (const file of ["src/components/admin/news/NewsEditForm.tsx", "src/components/admin/EditorialProposalReview.tsx"]) {
    const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    let found = false;
    function visit(node, fieldsets = []) {
      if (ts.isJsxElement(node)) {
        const opening = node.openingElement;
        const next = opening.tagName.getText(source) === "fieldset" ? [...fieldsets, opening] : fieldsets;
        node.children.forEach((child) => visit(child, next));
        return;
      }
      if (ts.isJsxSelfClosingElement(node) && node.tagName.getText(source) === "NewsSocialManager") {
        found = true;
        for (const fieldset of fieldsets) {
          const disabled = fieldset.attributes.properties.find((attribute) => attribute.name?.text === "disabled");
          assert.ok(!disabled || disabled.initializer?.getText(source).includes("!consulting"), `${file}: social navigation is disabled in consultation`);
        }
      }
      ts.forEachChild(node, (child) => visit(child, fieldsets));
    }
    visit(source);
    assert.equal(found, true, `${file}: social manager should be mounted`);
  }
});

test("read-only social tabs switch platforms and preview copy remains available without mutation controls", () => {
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const { SocialPlatformTabs, SocialPreview } = load("src/components/admin/news/NewsSocialManager.tsx");
  const selected = [];
  const tabs = SocialPlatformTabs({ activePlatform: "INSTAGRAM", onSelect: (platform) => selected.push(platform) });
  const buttons = tabs.props.children;
  assert.deepEqual(buttons.map((button) => button.props.children), ["Instagram", "Facebook"]);
  assert.ok(buttons.every((button) => button.props.disabled !== true));
  buttons[1].props.onClick(); buttons[0].props.onClick();
  assert.deepEqual(selected, ["FACEBOOK", "INSTAGRAM"]);
  for (const [platform, content, expected] of [
    ["INSTAGRAM", { caption: "Instagram original", hashtags: "#reserva" }, "Instagram original\n\n#reserva"],
    ["FACEBOOK", { body: "Facebook original", hashtags: "#reserva" }, "Facebook original\n\n#reserva"],
  ]) {
    const copied = [];
    const preview = SocialPreview({ news: { id: "news-a", title: "Novedad" }, platform, content, onCopy: (label, value) => copied.push([label, value]) });
    const markup = renderToStaticMarkup(preview);
    assert.match(markup, new RegExp(`${platform === "INSTAGRAM" ? "Instagram" : "Facebook"} original`));
    assert.match(markup, /aria-label="Copiar contenido completo"/);
    const fullCopy = preview.props.children[0].props.children[1];
    assert.notEqual(fullCopy.props.disabled, true);
    fullCopy.props.onClick();
    assert.deepEqual(copied, [["Contenido completo", expected]]);
  }
});

test("saved proposal differences use the locked original and include related media", () => {
  const proposal = proposalFixture();
  proposal.snapshot.images = []; proposal.snapshot.gallery = []; proposal.snapshot.documents = [];
  const original = { content: { title: "Base", summary: "Resumen", content: "Texto", slug: "base", featured: false, imageUrl: null, videoUrl: null, gallery: [], documents: [] }, advances: [{ id: "advance-a", title: "Avance", description: "Detalle", advanceDate: "2026-12-01", gallery: [] }], images: [] };
  assert.deepEqual(proposalChangedSections(proposal, original), ["Avances y sus medios"]);
  proposal.snapshot.advances[0].imageAssetId = undefined;
  proposal.snapshot.gallery.push({ id: "gallery-a", kind: "IMAGE", sourceUrl: "/api/media/asset-a", sortOrder: 0 });
  assert.deepEqual(proposalChangedSections(proposal, original), ["Galería"]);
  original.content.gallery = [{ id: "gallery-a", kind: "IMAGE", url: "/api/media/asset-a", sortOrder: 0 }];
  assert.deepEqual(proposalChangedSections(proposal, original), []);
});

test("compound mutations hold the screen lock and chain each confirmed revision", async () => {
  const current = initialized(0); const seen = []; const busy = [];
  current.subscribe(() => busy.push(current.getSnapshot().busy));
  await current.sequence(async (step) => {
    for (const revision of [2, 5, 7]) {
      await assert.rejects(current.run(async () => {}), /curso/);
      await step(async (context) => { seen.push(context.expectedRevision); context.onConfirmed({ version: revision }); });
    }
    assert.equal(current.getSnapshot().busy, true);
  });
  assert.deepEqual(seen, [0, 2, 5]); assert.equal(current.getSnapshot().version, 7);
  assert.ok(busy.slice(0, -1).every(Boolean)); assert.equal(busy.at(-1), false);
});

test("compound conflict stops subsequent writes and reports confirmed partial work", async () => {
  const current = initialized(); let calls = 0;
  const local = { title: "Sin guardar" };
  await assert.rejects(current.sequence(async (step) => {
    await step(async (context) => { calls++; context.onConfirmed({ version: 1 }); });
    await step(async () => { calls++; throw new http.EditorialHttpError(409, "Versión obsoleta", {}); });
    await step(async () => { calls++; });
  }), /1 paso.*No se completó/);
  assert.equal(calls, 2); assert.equal(current.getSnapshot().version, 1);
  assert.equal(current.getSnapshot().blocked, true); assert.equal(local.title, "Sin guardar");
});

test("parallel steps in a compound operation are rejected without releasing an in-flight write", async () => {
  const current = initialized(); let finish; let calls = 0;
  const running = current.sequence((step) => Promise.all([
    step(async (context) => { calls++; await new Promise((resolve) => { finish = resolve; }); context.onConfirmed({ version: 1 }); }),
    step(async () => { calls++; }),
  ]));
  await Promise.resolve(); assert.equal(current.getSnapshot().busy, true);
  finish(); await assert.rejects(running, /consecutiva/);
  assert.equal(calls, 1); assert.equal(current.getSnapshot().version, 1);
});

for (const type of ["PROJECT", "NEWS"]) test(`direct ${type} gallery writes use the screen revision and confirmed header`, async (t) => {
  const coordinator = new EditorialVersionCoordinator({ mode: "direct", contentType: type, contentId: "content-a" }); coordinator.replaceFromLoadedData(0, () => {});
  const managers = new EditorialManagers(coordinator); const seen = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    seen.push([url, init.method]);
    assert.equal(Number(new URL(url, "http://local").searchParams.get("expectedRevision")), seen.length - 1);
    assert.match(url, new RegExp(`/api/admin/${type === "PROJECT" ? "projects" : "news"}/content-a/gallery`));
    return init.method === "DELETE" ? new Response(null, { status: 204, headers: { "X-Editorial-Revision": "3" } }) : Response.json({ ...galleryInput, id: "item-a" }, { headers: { "X-Editorial-Revision": String(seen.length) } });
  });
  await managers.saveGallery(galleryInput); await managers.saveGallery(galleryInput, "item-a"); await managers.removeGallery("item-a");
  assert.deepEqual(seen.map((item) => item[1]), ["POST", "PUT", "DELETE"]); assert.equal(coordinator.getSnapshot().version, 3);
});

test("a batch lease cannot be reused by another mutation while an upload is pending", async (t) => {
  const { managers, get } = proposalManagers(); let finish;
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.match(url, /editorial-media\/proposals/);
    await new Promise((resolve) => { finish = resolve; });
    return Response.json({ id: "asset-a" }, { status: 201 });
  });
  const running = managers.batch((scope) => scope.upload(new File(["image"], "image.png")));
  await assert.rejects(managers.saveGallery(galleryInput), /curso/);
  finish(); await running; assert.equal(get().proposalVersion, 0);
});

test("proposal gallery create consumes the transactional snapshot and canonical referenceKey without a GET", async (t) => {
  const { managers, get, coordinator } = proposalManagers(); let calls = 0;
  const localText = { title: "Texto todavía local" };
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls++; assert.equal(url, "/api/admin/editorial-proposals/proposal-a/media"); assert.equal(init.method, "PUT");
    const request = JSON.parse(init.body); assert.equal(request.expectedVersion, 0); assert.equal(request.referenceKey, "project.gallery:new");
    const next = structuredClone(get()); next.proposalVersion = 3;
    next.snapshot.gallery.push({ ...galleryInput, sourceUrl: "/api/media/asset-a", draftKey: "relation-a", referenceKey: "project.gallery:new:relation-a" });
    return Response.json(next);
  });
  const created = await managers.saveGallery(galleryInput);
  assert.equal(created.id, "project.gallery:new:relation-a"); assert.equal(created.url, "/api/media/asset-a");
  assert.equal(coordinator.getSnapshot().version, 3); assert.equal(calls, 1);
  assert.equal(get().snapshot.gallery[0].draftKey, "relation-a"); assert.equal(localText.title, "Texto todavía local");
});

test("proposal image metadata uses the existing reference without reauthorizing its original public asset", async (t) => {
  const { managers, get } = proposalManagers();
  get().snapshot.gallery.push({ ...galleryInput, id: "published-item", sourceUrl: "/api/media/asset-a" });
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.match(url, /editorial-proposals/); const input = JSON.parse(init.body);
    assert.equal(input.operation, "REORDER"); assert.equal(input.referenceKey, "project.gallery:published-item");
    assert.equal(input.mediaAssetId, undefined); assert.equal(input.caption, "Corregido");
    const next = structuredClone(get()); next.proposalVersion++; next.snapshot.gallery[0].caption = input.caption;
    return Response.json(next);
  });
  const updated = await managers.saveGallery({ ...galleryInput, caption: "Corregido" }, "project.gallery:published-item"); assert.equal(updated.caption, "Corregido");
});

test("new proposal advances omit identities once, retain backend draftKey, and preserve media on later text saves", async (t) => {
  const { managers, get } = proposalManagers(); let calls = 0;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, "/api/admin/editorial-proposals/proposal-a"); const input = JSON.parse(init.body); calls++;
    assert.equal(input.project.status, undefined); assert.equal(input.project.images, undefined);
    const advance = input.project.advances.at(-1);
    if (calls === 1) { assert.equal(advance.id, undefined); assert.equal(advance.draftKey, undefined); }
    else { assert.equal(advance.id, undefined); assert.equal(advance.draftKey, "backend-advance"); assert.equal(advance.imageAssetId, undefined); }
    const next = structuredClone(get()); next.proposalVersion++;
    if (calls === 1) next.snapshot.advances.push({ ...advance, draftKey: "backend-advance", imageAssetId: "private-image", gallery: [] });
    else Object.assign(next.snapshot.advances.at(-1), advance);
    return Response.json(next);
  });
  const created = await managers.saveAdvance(advanceInput); assert.equal(created.id, "new:backend-advance");
  const saved = await managers.saveAdvance({ ...advanceInput, title: "Corregido" }, created.id);
  assert.equal(saved.id, created.id); assert.equal(saved.imageAssetId, "private-image");
  const request = proposalTextUpdate(get(), { title: "Título local", summary: "Resumen", content: "Texto" }, 2);
  assert.equal(request.project.advances.at(-1).draftKey, "backend-advance");
  assert.equal(request.project.advances[0].id, "advance-a");
});

for (const key of ["advance-a", "new:backend-advance"]) test(`proposal advance gallery uses real canonical syntax: ${key}`, async (t) => {
  const { managers, get } = proposalManagers();
  if (key.startsWith("new:")) get().snapshot.advances.push({ ...advanceInput, draftKey: "backend-advance", gallery: [] });
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const input = JSON.parse(init.body); assert.equal(input.referenceKey, `project.advance.gallery:${key}:new`);
    const next = structuredClone(get()); next.proposalVersion++;
    const advance = next.snapshot.advances.find((a) => advanceKey(a) === key);
    advance.gallery.push({ ...galleryInput, sourceUrl: "/api/media/asset-a", referenceKey: `${input.referenceKey}:backend-relation`, draftKey: "backend-relation" });
    return Response.json(next);
  });
  const created = await managers.saveGallery(galleryInput, undefined, key);
  assert.equal(created.id, `project.advance.gallery:${key}:new:backend-relation`);
});

test("a newly created proposal advance starts without gallery and can manage its own media", async (t) => {
  const { managers, coordinator, get } = proposalManagers();
  const original = structuredClone(get().snapshot.advances[0]);
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (url.endsWith("/IMAGE")) {
      assert.equal(init.method, "POST");
      return Response.json({ id: "asset-private", url: "/api/media/asset-private" }, { status: 201 });
    }
    const input = JSON.parse(init.body);
    const next = structuredClone(get());
    requests.push(input);
    assert.equal(input.expectedVersion, next.proposalVersion);
    next.proposalVersion++;
    if (init.method === "PUT" && url === "/api/admin/editorial-proposals/proposal-a") {
      if (next.snapshot.advances.length === 1) {
        const fields = input.project.advances.at(-1);
        assert.equal(fields.id, undefined);
        assert.equal(fields.draftKey, undefined);
        next.snapshot.advances.push({ ...fields, draftKey: "00000000-0000-0000-0000-000000000001" });
      } else {
        Object.assign(next.snapshot.advances[1], input.project.advances[1]);
      }
    } else {
      const advance = next.snapshot.advances[1];
      const key = "new:00000000-0000-0000-0000-000000000001";
      assert.ok(input.referenceKey.startsWith(`project.advance.gallery:${key}:`) || input.referenceKey.startsWith(`project.advance:${key}.`));
      if (input.referenceKey.endsWith(".image")) {
        if (input.operation === "REMOVE") { delete advance.imageAssetId; delete advance.imageUrl; }
        else { advance.imageAssetId = input.mediaAssetId; advance.imageUrl = "/api/media/" + input.mediaAssetId; }
      } else if (input.referenceKey.endsWith(".video")) {
        if (input.operation === "REMOVE") delete advance.videoUrl;
        else advance.videoUrl = input.sourceUrl;
      } else {
        const gallery = advance.gallery ??= [];
        if (input.referenceKey.endsWith(":new")) {
          gallery.push({ ...galleryInput, ...input, sourceUrl: input.sourceUrl ?? "/api/media/" + input.mediaAssetId,
            draftKey: "00000000-0000-0000-0000-000000000002", referenceKey: input.referenceKey + ":00000000-0000-0000-0000-000000000002" });
        } else {
          const index = gallery.findIndex((item) => item.referenceKey === input.referenceKey);
          assert.ok(index >= 0);
          if (input.operation === "REMOVE") gallery.splice(index, 1);
          else Object.assign(gallery[index], input, input.mediaAssetId ? { sourceUrl: "/api/media/" + input.mediaAssetId } : {});
        }
      }
    }
    return Response.json(next);
  });
  const created = await managers.saveAdvance(advanceInput);
  assert.equal(created.id, "new:00000000-0000-0000-0000-000000000001");
  assert.equal(created.gallery.length, 0);
  assert.deepEqual(await managers.listGallery(created.id), []);
  const image = await managers.saveGallery(galleryInput, undefined, created.id);
  assert.equal(image.id, `project.advance.gallery:${created.id}:new:00000000-0000-0000-0000-000000000002`);
  await managers.saveGallery({ ...galleryInput, caption: "Metadatos", sortOrder: 2 }, image.id, created.id);
  assert.equal(requests.at(-1).operation, "REORDER");
  await managers.reorderGallery((await managers.listGallery(created.id))[0], 0, created.id);
  await managers.replaceGallery((await managers.listGallery(created.id))[0], new File(["replacement"], "replacement.webp", { type: "image/webp" }), created.id);
  assert.equal(requests.at(-1).operation, "ATTACH");
  const saved = await managers.saveAdvance({ ...advanceInput, title: "Nuevo corregido" }, created.id);
  assert.equal(saved.gallery[0].mediaAssetId, "asset-private");
  assert.equal(saved.gallery[0].id, image.id);
  const reloaded = structuredClone(get());
  const reloadedCoordinator = makeCoordinator("proposal");
  reloadedCoordinator.replaceFromLoadedData(reloaded.proposalVersion, () => {});
  const reopened = new EditorialManagers(reloadedCoordinator, { get: () => reloaded, confirmed: () => {} });
  assert.equal((await reopened.listGallery(created.id))[0].id, image.id);
  await managers.setMainMedia("image", new File(["image"], "advance.webp", { type: "image/webp" }), saved);
  assert.equal((await managers.listAdvances())[1].imageAssetId, "asset-private");
  await managers.setMainMedia("video", "https://www.youtube.com/watch?v=dQw4w9WgXcQ", saved);
  assert.match((await managers.listAdvances())[1].videoUrl, /youtube/);
  await managers.removeGallery(image.id, created.id);
  assert.deepEqual(await managers.listGallery(created.id), []);
  const video = await managers.saveGallery({ kind: "VIDEO", sourceType: "EXTERNAL_YOUTUBE", youtubeUrl: "https://youtu.be/dQw4w9WgXcQ", caption: "Video", sortOrder: 0 }, undefined, created.id);
  assert.equal(video.sourceType, "EXTERNAL_YOUTUBE");
  await managers.removeGallery(video.id, created.id);
  assert.deepEqual(await managers.listGallery(created.id), []);
  assert.deepEqual(get().snapshot.advances[0], original);
  assert.equal(coordinator.getSnapshot().version, requests.length);
  assert.equal(requests[1].referenceKey, `project.advance.gallery:${created.id}:new`);
  assert.equal(requests[4].referenceKey, image.id);
  assert.equal(get().snapshot.advances[1].draftKey, created.draftKey);
});

test("proposal gallery rejects an advance absent from the snapshot", async () => {
  const { managers } = proposalManagers();
  await assert.rejects(managers.listGallery("new:00000000-0000-0000-0000-000000000099"), /avance no pertenece/);
});

test("proposal document creation and later metadata editing retain its canonical identity", async (t) => {
  const { managers, get } = proposalManagers(); const requests = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const input = JSON.parse(init.body); requests.push(input);
    const next = structuredClone(get()); next.proposalVersion++;
    if (requests.length === 1) next.snapshot.documents.push({ ...input, referenceKey: "project.document:new:backend-document", draftKey: "backend-document", fileUrl: "/api/media/asset-a" });
    else Object.assign(next.snapshot.documents[0], { title: input.title });
    return Response.json(next);
  });
  const created = await managers.saveDocument({ title: "Informe", fileUrl: "/api/media/asset-a", mediaAssetId: "asset-a", sortOrder: 0 });
  await managers.saveDocument({ ...created, title: "Corregido" }, created.id);
  assert.equal(requests[1].referenceKey, created.id); assert.equal(requests[1].operation, "REORDER");
  assert.equal(requests[1].mediaAssetId, undefined);
});

test("proposal main image and YouTube mutate only the proposal and retain its returned snapshot", async (t) => {
  const { managers, get, coordinator } = proposalManagers(); const requests = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (url.includes("editorial-media")) return Response.json({ id: "private-image", url: "/api/media/private-image" }, { status: 201 });
    assert.equal(url, "/api/admin/editorial-proposals/proposal-a/media");
    const input = JSON.parse(init.body); requests.push(input); const next = structuredClone(get()); next.proposalVersion++;
    if (input.referenceKey === "project.image" && input.operation === "REMOVE") { delete next.snapshot.imageUrl; delete next.snapshot.imageAssetId; }
    else if (input.referenceKey === "project.image") next.snapshot.imageUrl = "/api/media/private-image";
    if (input.referenceKey === "project.video") next.snapshot.videoUrl = input.sourceUrl;
    return Response.json(next);
  });
  await managers.setMainMedia("image", new File(["image"], "image.png"));
  await managers.setMainMedia("video", "https://youtu.be/dQw4w9WgXcQ");
  assert.equal(get().snapshot.imageUrl, "/api/media/private-image");
  await managers.setMainMedia("image", null);
  assert.deepEqual(requests.map((input) => input.expectedVersion), [0, 1, 2]);
  assert.deepEqual(requests[2], { operation: "REMOVE", referenceKey: "project.image", expectedVersion: 2 });
  assert.equal(get().snapshot.imageUrl, undefined);
  assert.equal(get().snapshot.videoUrl, "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  assert.equal(coordinator.getSnapshot().version, 3);
});

test("own draft image upload and association use contextual endpoints and distinct confirmations", async (t) => {
  const coordinator = makeCoordinator("own-draft"); coordinator.replaceFromLoadedData(0, () => {});
  const managers = new EditorialManagers(coordinator); const seen = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    seen.push(url); assert.match(url, /editorial-media\/drafts\/PROJECT\/project-a/); assert.match(url, /expectedRevision=0/);
    if (url.includes("/IMAGE?")) return Response.json({ id: "asset-a", url: "/api/media/asset-a" }, { status: 201, headers: { "X-Editorial-Revision": "0" } });
    assert.equal(JSON.parse(init.body).referenceKey, "project.image");
    return new Response(null, { status: 204, headers: { "X-Editorial-Revision": "1" } });
  });
  await managers.setMainMedia("image", new File(["image"], "image.png"));
  assert.equal(seen.length, 2); assert.equal(coordinator.getSnapshot().version, 1);
});

test("Editor draft gallery and advance text use contextual files and confirmed direct revisions", async (t) => {
  const coordinator = makeCoordinator("own-draft"); coordinator.replaceFromLoadedData(0, () => {});
  const managers = new EditorialManagers(coordinator); const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push({ url, init });
    if (url.includes("editorial-media/drafts")) return Response.json({ id: "asset-a", url: "/api/media/asset-a" }, { status: 201, headers: { "X-Editorial-Revision": "0" } });
    const revision = calls.length - 1;
    return Response.json({ ...(JSON.parse(init.body)), id: url.includes("/advances/") ? "advance-a" : "gallery-a" }, { status: url.endsWith("/gallery?expectedRevision=0") ? 201 : 200, headers: { "X-Editorial-Revision": String(revision) } });
  });
  await managers.batch(async (scope) => {
    const file = await scope.upload(new File(["pixels"], "image.png"));
    await scope.saveGallery({ ...galleryInput, mediaAssetId: file.id });
    await scope.saveGallery({ ...galleryInput, caption: "Corregido", sortOrder: 2 }, "gallery-a");
    await scope.saveAdvance({ ...advanceInput, imageAssetId: "asset-a", imageUrl: "/api/media/asset-a" }, "advance-a");
  });
  assert.match(calls[0].url, /editorial-media\/drafts\/PROJECT\/project-a\/IMAGE\?expectedRevision=0/);
  assert.deepEqual(calls.slice(1).map(({ url }) => Number(new URL(url, "http://localhost").searchParams.get("expectedRevision"))), [0, 1, 2]);
  assert.match(calls[1].url, /\/projects\/project-a\/gallery/);
  assert.match(calls[3].url, /\/projects\/project-a\/advances\/advance-a/);
  assert.equal(JSON.parse(calls[3].init.body).imageAssetId, "asset-a");
  assert.equal(coordinator.getSnapshot().version, 3);
});

test("Editor news and advance galleries select their own draft endpoints", async (t) => {
  const draftNews = new EditorialVersionCoordinator({ mode: "own-draft", contentType: "NEWS", contentId: "news-a" });
  draftNews.replaceFromLoadedData(0, () => {});
  const draftProject = makeCoordinator("own-draft"); draftProject.replaceFromLoadedData(0, () => {});
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push({ url, input: JSON.parse(init.body) });
    return Response.json({ ...calls.at(-1).input, id: `item-${calls.length}` }, { status: 201, headers: { "X-Editorial-Revision": "1" } });
  });
  await new EditorialManagers(draftNews).saveGallery(galleryInput);
  await new EditorialManagers(draftProject).saveGallery(galleryInput, undefined, "advance-a");
  assert.match(calls[0].url, /\/news\/news-a\/gallery\?expectedRevision=0$/);
  assert.match(calls[1].url, /\/projects\/project-a\/advances\/advance-a\/gallery\?expectedRevision=0$/);
  assert.equal(calls[0].input.mediaAssetId, "asset-a");
  assert.equal(calls[1].input.mediaAssetId, "asset-a");
});

test("Editor advance media removal is explicit and does not discard another field", async (t) => {
  const coordinator = makeCoordinator("own-draft"); coordinator.replaceFromLoadedData(4, () => {});
  const advance = { id: "advance-a", ...advanceInput, imageAssetId: "asset-a", imageUrl: "/api/media/asset-a", videoUrl: "https://youtu.be/dQw4w9WgXcQ" };
  let body;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.match(url, /\/projects\/project-a\/advances\/advance-a\?expectedRevision=4$/);
    body = JSON.parse(init.body);
    return Response.json({ ...body, id: advance.id }, { headers: { "X-Editorial-Revision": "5" } });
  });
  await new EditorialManagers(coordinator).setMainMedia("image", null, advance);
  assert.equal(body.removeImage, true);
  assert.equal(body.imageAssetId, null);
  assert.equal(body.videoUrl, advance.videoUrl);
  assert.equal(coordinator.getSnapshot().version, 5);
});

test("proposal mutations cannot operate without their own snapshot or delete advances prohibited by the contract", async (t) => {
  const { managers } = proposalManagers(); let calls = 0;
  t.mock.method(globalThis, "fetch", async () => { calls++; });
  await assert.rejects(managers.removeAdvance("advance-a"), /conservar/);
  const wrong = new EditorialManagers(makeCoordinator("proposal"), { get: () => ({ ...proposalFixture(), id: "other" }), confirmed: () => {} });
  await assert.rejects(wrong.saveGallery(galleryInput), /snapshot/); assert.equal(calls, 0);
});

test("canonical keys never substitute a draft key for a persisted advance UUID", () => {
  assert.equal(advanceKey({ id: "persisted", draftKey: "ignored" }), "persisted");
  assert.equal(advanceKey({ draftKey: "backend-generated" }), "new:backend-generated");
  assert.equal(relationKey({ referenceKey: "project.gallery:new:exact", draftKey: "other" }, "project.gallery"), "project.gallery:new:exact");
  assert.throws(() => advanceKey({})); assert.throws(() => relationKey({}, "project.gallery"));
});

test("the existing gallery exposes Editor upload actions and rejects a different resource context", () => {
  const React = require("react"); const { renderToStaticMarkup } = require("react-dom/server");
  const { EditorialVersionProvider } = load("src/components/admin/EditorialVersionContext.tsx");
  const Gallery = load("src/components/admin/projects/ProjectGalleryManager.tsx").default;
  const render = (coordinator, id = "project-a") => renderToStaticMarkup(React.createElement(EditorialVersionProvider, { value: coordinator }, React.createElement(Gallery, { projectId: id })));
  const admin = initialized(); assert.match(render(admin), /type="file"/);
  const editor = makeCoordinator("own-draft"); editor.replaceFromLoadedData(0, () => {});
  assert.match(render(editor), /type="file"/); assert.doesNotMatch(render(editor), /contrato contextual/);
  assert.throws(() => render(editor, "other-project"), /otro contenido/);
});

test("draft document association reads its relation without adopting an independent newer revision", async (t) => {
  const coordinator = makeCoordinator("own-draft"); coordinator.replaceFromLoadedData(0, () => {});
  const managers = new EditorialManagers(coordinator); let reads = 0; let writes = 0;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (init?.method === "POST") {
      writes++; assert.match(url, /editorial-media\/drafts\/PROJECT\/project-a\/references\?expectedRevision=0/);
      assert.equal(JSON.parse(init.body).referenceKey, "project.document:new");
      return new Response(null, { status: 204, headers: { "X-Editorial-Revision": "1" } });
    }
    reads++; return Response.json(reads === 1 ? [] : [{ id: "backend-document", title: "Informe", mediaAssetId: "private-document", fileUrl: "/api/media/private-document", sortOrder: 0 }], { headers: { "X-Editorial-Revision": "90" } });
  });
  const created = await managers.batch((scope) => scope.saveDocument({ title: "Informe", fileUrl: "/api/media/private-document", mediaAssetId: "private-document", sortOrder: 0 }));
  assert.equal(created.id, "backend-document"); assert.equal(writes, 1); assert.equal(coordinator.getSnapshot().version, 1);
});

test("direct document and advance mutations share consecutive confirmed revisions", async (t) => {
  const coordinator = initialized(); const managers = new EditorialManagers(coordinator); const requests = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    requests.push(url); assert.match(url, new RegExp(`expectedRevision=${requests.length - 1}$`));
    return Response.json({ ...JSON.parse(init.body), id: "persisted-relation" }, { headers: { "X-Editorial-Revision": String(requests.length) } });
  });
  await managers.batch(async (scope) => {
    await scope.saveDocument({ title: "Informe", fileUrl: "/docs/informe.pdf" });
    await scope.saveDocument({ title: "Corregido", fileUrl: "/docs/informe.pdf" }, "persisted-relation");
    await scope.saveAdvance(advanceInput);
    await scope.saveAdvance({ ...advanceInput, title: "Corregido" }, "persisted-relation");
  });
  assert.equal(coordinator.getSnapshot().version, 4); assert.equal(requests.length, 4);
});

test("proposal reorders chain versions and preserve the same canonical reference keys", async (t) => {
  const { managers, get, coordinator } = proposalManagers(); const seen = [];
  get().snapshot.gallery = ["a", "b"].map((key, sortOrder) => ({ ...galleryInput, sourceUrl: "/api/media/asset-a", sortOrder, draftKey: key, referenceKey: `project.gallery:new:${key}` }));
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const input = JSON.parse(init.body); assert.equal(input.operation, "REORDER");
    seen.push(input); const next = structuredClone(get()); next.proposalVersion += 2;
    next.snapshot.gallery.find((node) => node.referenceKey === input.referenceKey).sortOrder = input.sortOrder;
    return Response.json(next);
  });
  const items = await managers.listGallery();
  await managers.batch(async (scope) => { await scope.reorderGallery(items[0], 1); await scope.reorderGallery(items[1], 0); });
  assert.deepEqual(seen.map((input) => input.expectedVersion), [0, 2]);
  assert.deepEqual(seen.map((input) => input.referenceKey), items.map((item) => item.id)); assert.equal(coordinator.getSnapshot().version, 4);
});

test("header parsing preserves zero and rejects absent/invalid revisions", () => {
  assert.equal(http.readEditorialRevision(new Headers({ "x-editorial-revision": "0" })), 0);
  assert.equal(http.readEditorialRevision(new Headers()), null);
  for (const value of ["", "-1", "1.2", "NaN", "1e2", "9007199254740992"]) assert.throws(() => http.readEditorialRevision(new Headers({ "X-Editorial-Revision": value })));
  for (const value of [undefined, null, -1, 0.5, "0", NaN]) assert.throws(() => http.requireEditorialVersion(value));
  assert.match(http.revisionUrl("/resource", 0), /expectedRevision=0$/);
});

for (const status of [400, 403, 404, 409]) test(`proxy and parser preserve HTTP ${status} and its cause`, async () => {
  const response = editorialProxyResponse(Response.json({ error: "El contenido fue modificado" }, { status, headers: { "X-Editorial-Revision": "0" } }));
  assert.equal(response.status, status);
  assert.equal(response.headers.get("X-Editorial-Revision"), "0");
  await assert.rejects(http.parseEditorialResponse(response), (error) => error instanceof http.EditorialHttpError && error.status === status && error.body.error === "El contenido fue modificado");
});

test("204 proxy responses keep headers and have no body", async () => {
  const response = editorialProxyResponse(new Response(null, { status: 204, headers: { "X-Editorial-Revision": "0" } }));
  assert.equal(response.status, 204); assert.equal(response.body, null);
  assert.equal(response.headers.get("X-Editorial-Revision"), "0");
  assert.equal(await http.parseEditorialResponse(response), null);
});

test("own confirmed mutations advance only the version and preserve local text", async () => {
  const current = initialized(); const form = { title: "Cambios locales" };
  await current.run(async (context) => { assert.equal(context.expectedRevision, 0); context.onConfirmed({ version: 1 }); });
  assert.equal(current.getSnapshot().version, 1); assert.equal(form.title, "Cambios locales");
  await current.run(async (context) => { assert.equal(context.expectedRevision, 1); context.onConfirmed({ version: 2 }); });
  assert.equal(current.getSnapshot().version, 2);
});

test("a second simultaneous mutation is rejected synchronously, including a reload", async () => {
  const current = initialized(); let finish;
  const first = current.run(async (context) => { await new Promise((resolve) => { finish = resolve; }); context.onConfirmed({ version: 1 }); });
  let calls = 0;
  await assert.rejects(current.run(async () => { calls++; }), /operación en curso/);
  assert.throws(() => current.replaceFromLoadedData(5, () => {}), /operación en curso/);
  assert.equal(calls, 0); finish(); await first;
});

test("409 preserves version and text, performs no retry and requires an explicit reload", async () => {
  const current = initialized(4); let calls = 0; let text = "Texto local";
  await assert.rejects(current.run(async () => { calls++; throw new http.EditorialHttpError(409, "La propuesta fue modificada por otro usuario", {}); }));
  assert.equal(current.getSnapshot().version, 4); assert.equal(text, "Texto local"); assert.equal(calls, 1);
  await assert.rejects(current.run(async () => { calls++; })); assert.equal(calls, 1);
  current.replaceFromLoadedData(8, () => { text = "Texto recargado explícitamente"; });
  assert.equal(current.getSnapshot().version, 8); assert.equal(current.getSnapshot().blocked, false);
});

test("late responses cannot move versions backward or clear an unresolved conflict", async () => {
  const current = initialized(5);
  await assert.rejects(current.run(async (context) => context.onConfirmed({ version: 4 })), /anterior/);
  let applied = false;
  assert.throws(() => current.replaceFromLoadedData(3, () => { applied = true; }), /anterior/);
  assert.equal(applied, false); assert.equal(current.getSnapshot().version, 5); assert.equal(current.getSnapshot().blocked, true);
});

test("original, own draft, proposal and different resources have isolated versions", async () => {
  const contexts = [makeCoordinator(), makeCoordinator("own-draft"), makeCoordinator("proposal"), makeCoordinator("direct", "project-b")];
  contexts.forEach((current, index) => current.replaceFromLoadedData(index, () => {}));
  await contexts[2].run(async (context) => { assert.equal(context.expectedVersion, 2); context.onConfirmed({ version: 3 }); });
  assert.deepEqual(contexts.map((current) => current.getSnapshot().version), [0, 1, 3, 3]);
});

test("services reject accidental reuse of a proposal/original/other-resource context before sending", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => { calls++; return Response.json({}); });
  const proposal = makeCoordinator("proposal"); proposal.replaceFromLoadedData(0, () => {});
  await assert.rejects(proposal.run((context) => projects.publishProject("project-a", context)), /otro contenido o a una propuesta/);
  const original = initialized();
  await assert.rejects(original.run((context) => proposals.discardEditorialProposal("proposal-a", context.expectedVersion, context)), /original o a otra propuesta/);
  const other = initialized();
  await assert.rejects(other.run((context) => projects.archiveProject("project-b", context)), /otro contenido/);
  assert.equal(calls, 0);
});

test("a successful upload/generation can keep the confirmed aggregate revision unchanged", async () => {
  const current = initialized(9);
  await current.run(async (context) => context.onConfirmed({ version: 9 }));
  assert.equal(current.getSnapshot().version, 9);
});

test("body/header mismatch never confirms a revision", async () => {
  const current = initialized();
  await assert.rejects(current.run((context) => http.parseDirectMutation(Response.json({ editorialRevision: 1 }, { headers: { "X-Editorial-Revision": "2" } }), context)), /misma revisión/);
  assert.equal(current.getSnapshot().version, 0); assert.equal(current.getSnapshot().blocked, true);
});

test("missing confirmation and uncertain network results block further edits without guessing", async () => {
  const current = initialized(2);
  await assert.rejects(current.run(async () => {}), /confirmada/);
  assert.equal(current.getSnapshot().version, 2); assert.equal(current.getSnapshot().blocked, true);
  const network = initialized();
  await assert.rejects(network.run(async () => { throw new TypeError("Connection lost after commit"); }));
  assert.equal(network.getSnapshot().blocked, true);
});

test("validation errors keep the current version available for a corrected request", async () => {
  const current = initialized();
  await assert.rejects(current.run(async () => { throw new http.EditorialHttpError(400, "Datos inválidos", {}); }));
  assert.equal(current.getSnapshot().blocked, false); assert.equal(current.getSnapshot().version, 0);
});

test("deletion is terminal and does not create a new persisted revision", async () => {
  const current = initialized(7);
  await current.run(async (context) => http.parseDirectMutation(new Response(null, { status: 204, headers: { "X-Editorial-Revision": "7" } }), context, true));
  assert.equal(current.getSnapshot().version, 7); assert.equal(current.getSnapshot().terminal, true);
  assert.throws(() => current.replaceFromLoadedData(8, () => {}));
  await assert.rejects(current.run(async () => {}));
});

test("direct service returns its body, transmits JSON revision zero and confirms its header", async (t) => {
  const current = initialized();
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, "/api/admin/projects/project-a"); assert.equal(JSON.parse(init.body).expectedRevision, 0);
    return Response.json({ id: "project-a", title: "Guardado", editorialRevision: 1 }, { headers: { "X-Editorial-Revision": "1" } });
  });
  const data = await current.run((context) => projects.updateProject("project-a", { expectedRevision: context.expectedRevision, title: "Guardado" }, context));
  assert.equal(data.title, "Guardado"); assert.equal(current.getSnapshot().version, 1);
});

test("secondary services transmit query revisions and keep bodyless confirmations", async (t) => {
  const current = initialized();
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(url, "/api/admin/projects/project-a/gallery/item-a?expectedRevision=0");
    return new Response(null, { status: 204, headers: { "X-Editorial-Revision": "1" } });
  });
  await current.run((context) => projects.deleteProjectGalleryItem("project-a", "item-a", context));
  assert.equal(current.getSnapshot().version, 1); assert.equal(current.getSnapshot().terminal, false);
});

test("services never GET a fresh revision to replace missing/stale input", async (t) => {
  let calls = 0; t.mock.method(globalThis, "fetch", async () => { calls++; return Response.json({ error: "Obsoleto" }, { status: 409 }); });
  await assert.rejects(projects.publishProject("project-a"), /versión editorial válida/); assert.equal(calls, 0);
  await assert.rejects(news.archiveNews("news-a", { expectedRevision: 0 }), (error) => error.status === 409); assert.equal(calls, 1);
});

test("proposal text uses flat snapshot and typed blocks, retaining every advance without media metadata", () => {
  const proposal = proposalFixture();
  const request = proposalTextUpdate(proposal, { title: "Local", summary: "Resumen", content: "Texto" }, 0);
  assert.equal(request.expectedVersion, 0); assert.equal(request.project.title, "Local"); assert.equal(request.project.slug, "base");
  assert.deepEqual(request.project.advances, [{ id: "advance-a", advanceDate: "2026-12-01", title: "Avance", description: "Detalle" }]);
  assert.equal(request.project.status, undefined); assert.equal(request.project.expectedRevision, undefined);
  delete proposal.snapshot.advances; assert.throws(() => proposalTextUpdate(proposal, {}, 0), /avances/);
});

test("new snapshot advances never lose draftKey/media through a textual save", () => {
  const proposal = proposalFixture();
  proposal.snapshot.advances.push({ draftKey: "new-advance", title: "Nuevo", description: "Detalle", advanceDate: "2026-12-01", imageAssetId: "private-image", gallery: [] });
  const update = proposalTextUpdate(proposal, { title: "Local", summary: "Resumen", content: "Texto" }, 0);
  assert.equal(update.project.advances[1].draftKey, "new-advance");
  assert.equal(update.project.advances[1].id, undefined);
  assert.equal(update.project.advances[1].imageAssetId, undefined);
  assert.equal(proposal.snapshot.advances[1].draftKey, "new-advance");
  assert.equal(proposal.snapshot.advances[1].imageAssetId, "private-image");
});

test("proposal 204 does not fetch/adopt another user's newer version", async (t) => {
  const current = makeCoordinator("proposal"); current.replaceFromLoadedData(0, () => {});
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (url, init) => { calls++; assert.equal(init.method, "PUT"); assert.equal(JSON.parse(init.body).expectedVersion, 0); return new Response(null, { status: 204 }); });
  await assert.rejects(current.run((context) => proposals.mutateProposalMedia("proposal-a", { expectedVersion: context.expectedVersion, operation: "REMOVE", referenceKey: "project.image" }, context)), /sin una versión confirmada/);
  assert.equal(calls, 1); assert.equal(current.getSnapshot().version, 0); assert.equal(current.getSnapshot().blocked, true);
});

test("proposal textual responses confirm proposalVersion, never baseRevision", async (t) => {
  const current = makeCoordinator("proposal"); current.replaceFromLoadedData(0, () => {});
  t.mock.method(globalThis, "fetch", async () => Response.json({ ...proposalFixture(), proposalVersion: 1 }));
  await current.run((context) => proposals.updateEditorialProposal("proposal-a", proposalTextUpdate(proposalFixture(), { title: "Guardado", summary: "Resumen", content: "Texto" }, context.expectedVersion), context));
  assert.equal(current.getSnapshot().version, 1);
});

test("conflicts distinguish backend messages with a generic fallback", () => {
  for (const [message, kind] of [["La propuesta ya fue resuelta", "resolved-proposal"], ["El contenido tiene una propuesta editorial pendiente", "editorial-lock"], ["La propuesta fue modificada por otro usuario", "version"], ["Otro conflicto", "conflict"]]) {
    assert.equal(new http.EditorialHttpError(409, message, {}).conflictKind, kind);
  }
});

test("authenticated media cannot propagate public cache policy; anonymous public files retain it", () => {
  const privateHeaders = new Headers({ "cache-control": "public, max-age=3600", "etag": "abc" });
  protectAuthenticatedMedia(privateHeaders, true, 206);
  assert.equal(privateHeaders.get("cache-control"), "private, no-store, max-age=0");
  assert.equal(privateHeaders.get("cdn-cache-control"), "no-store"); assert.match(privateHeaders.get("vary"), /Cookie/); assert.equal(privateHeaders.get("etag"), "abc");
  const publicHeaders = new Headers({ "cache-control": "public, max-age=3600" }); protectAuthenticatedMedia(publicHeaders, false, 200);
  assert.equal(publicHeaders.get("cache-control"), "public, max-age=3600");
  protectAuthenticatedMedia(publicHeaders, false, 403); assert.match(publicHeaders.get("cache-control"), /no-store/);
});

function routeFiles(folder) {
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? routeFiles(path.join(folder, entry.name)) : entry.name === "route.ts" ? [path.join(folder, entry.name)] : []);
}
const routes = ["projects", "news", "editorial-proposals", "editorial-media"].flatMap((name) => routeFiles(`src/app/api/admin/${name}`));
for (const route of routes) test(`real proxy forwards versions, auth and response headers: ${route.replaceAll("\\", "/")}`, async (t) => {
  const handler = load(route);
  const params = { id: "content-a", action: route.includes("editorial-proposals") ? "approve" : "editorial-proposal", advanceId: "advance-a", itemId: "item-a", documentId: "document-a", imageId: "image-a", assetId: "asset-a", proposalId: "proposal-a", kind: "IMAGE", type: "PROJECT", platform: "FACEBOOK" };
  for (const method of Object.keys(handler)) {
    let calls = 0;
    const expectedPath = "/" + route.replaceAll("\\", "/").replace(/^src\/app\//, "").replace(/\/route.ts$/, "").replace(/\[([^\]]+)\]/g, (_, name) => params[name]);
    const multipart = route.includes("editorial-media") && route.includes("[kind]");
    const body = ["POST", "PUT"].includes(method) ? multipart ? (() => { const data = new FormData(); data.append("file", new File(["image"], "image.png", { type: "image/png" })); return data; })() : JSON.stringify({ expectedRevision: 0, expectedVersion: 0, title: "Local" }) : undefined;
    const mock = t.mock.method(globalThis, "fetch", async (url, init) => {
      calls++; assert.equal(new URL(url).pathname, expectedPath); assert.equal(new URL(url).search, "?expectedRevision=0&expectedVersion=0&status=PENDING");
      assert.equal(init.method, method); assert.equal(new Headers(init.headers).get("authorization"), "Bearer local-test-token");
      if (multipart) { assert.ok(init.body instanceof FormData); assert.equal(init.body.get("file").name, "image.png"); assert.equal(new Headers(init.headers).has("content-type"), false); }
      else if (body) assert.equal(init.body, body);
      return new Response(null, { status: 204, headers: { "X-Editorial-Revision": "0" } });
    });
    const response = await handler[method](new Request("http://localhost" + expectedPath + "?expectedRevision=0&expectedVersion=0&status=PENDING", { method, body }), { params: Promise.resolve(params) });
    assert.equal(calls, 1); assert.equal(response.status, 204); assert.equal(response.body, null); assert.equal(response.headers.get("X-Editorial-Revision"), "0");
    mock.mock.restore();
  }
});

test("real action proxy admits editorial-proposal but retains its action allowlist and authentication", async (t) => {
  const handler = load("src/app/api/admin/projects/[id]/[action]/route.ts"); let calls = 0;
  t.mock.method(globalThis, "fetch", async () => { calls++; return Response.json({ error: "Obsoleto" }, { status: 409 }); });
  const invoke = (action) => handler.POST(new Request("http://localhost/api/admin/projects/a/" + action, { method: "POST" }), { params: Promise.resolve({ id: "a", action }) });
  assert.equal((await invoke("editorial-proposal")).status, 409); assert.equal(calls, 1);
  assert.equal((await invoke("invalid-action")).status, 400); assert.equal(calls, 1);
  authToken = null;
  try { assert.equal((await invoke("publish")).status, 401); assert.equal(calls, 1); } finally { authToken = "local-test-token"; }
});
