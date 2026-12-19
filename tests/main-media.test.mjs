import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import Module, { createRequire } from "node:module";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const require = createRequire(import.meta.url);
const cache = new Map();
function load(relative) {
  const filename = path.resolve(relative);
  if (cache.has(filename)) return cache.get(filename);
  const compiled = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const instance = new Module(filename);
  instance.filename = filename;
  instance.paths = Module._nodeModulePaths(path.dirname(filename));
  instance.require = (name) => {
    if (name === "next/link") return ({ children, ...props }) => React.createElement("a", props, children);
    if (name === "@/components/ui/RevealOnView") return { __esModule: true, default: ({ children, ...props }) => React.createElement("div", { className: props.className }, children) };
    if (name === "@/components/projects/ProjectDetailTabs") return { __esModule: true, default: () => null };
    if (name === "@/services/news") return { newsDate: (value) => value ? new Date(value) : null, newsDisplayDate: (news) => news.editorialDate ?? news.publishedAt };
    if (name.startsWith("@/")) {
      const base = `src/${name.slice(2)}`;
      return load(`${base}${fs.existsSync(path.resolve(`${base}.ts`)) ? ".ts" : ".tsx"}`);
    }
    return require(name);
  };
  instance._compile(compiled, filename);
  cache.set(filename, instance.exports);
  return instance.exports;
}

const render = (Component, props) => renderToStaticMarkup(React.createElement(Component, props));
const { default: PublicNewsDetail } = load("src/components/news/PublicNewsDetail.tsx");
const { default: PublicProjectDetail, advanceMediaItems } = load("src/components/projects/PublicProjectDetail.tsx");
const { default: PublicProjectsListing } = load("src/components/projects/PublicProjectsListing.tsx");
const { default: NewsWebPreview } = load("src/components/admin/news/NewsWebPreview.tsx");
const { default: MainMediaGuidance } = load("src/components/admin/media/MainMediaGuidance.tsx");
const { default: MainMediaRemoveButton } = load("src/components/admin/media/MainMediaRemoveButton.tsx");
const { default: AdminContentThumbnail, contentThumbnailUrl } = load("src/components/admin/AdminContentThumbnail.tsx");
const youtube = "https://www.youtube.com/watch?v=ca1cRUNxRlE";
const image = "/api/media/main-image";
const news = { id: "news-1", title: "Novedad de prueba", summary: "Resumen", content: "Contenido", slug: "prueba", status: "PUBLISHED", gallery: [] };
const project = { id: "project-1", title: "Proyecto de prueba", summary: "Resumen", content: "Contenido", slug: "prueba", status: "PUBLISHED", featured: false, gallery: [], documents: [] };
const galleryVideo = { id: "video-1", ownerId: "news-1", kind: "VIDEO", sourceType: "EXTERNAL_YOUTUBE", url: youtube, sortOrder: 0, caption: "Epígrafe" };

test("Los listados administrativos priorizan imagen, muestran miniatura de YouTube y recuperan el respaldo tras un fallo", () => {
  const thumbnail = "https://img.youtube.com/vi/ca1cRUNxRlE/hqdefault.jpg";
  assert.equal(contentThumbnailUrl(image, youtube), image);
  assert.equal(contentThumbnailUrl(null, youtube), thumbnail);
  assert.equal(contentThumbnailUrl(null, "https://example.com/video"), "/img/home.jpg");
  assert.equal(contentThumbnailUrl(null, null), "/img/home.jpg");
  assert.equal(contentThumbnailUrl(null, youtube, new Set([thumbnail])), "/img/home.jpg");
  assert.equal(contentThumbnailUrl(null, youtube, new Set([thumbnail, "/img/home.jpg"])), null);
  assert.equal(contentThumbnailUrl(image, youtube, new Set([thumbnail])), image);
  assert.match(render(AdminContentThumbnail, { videoUrl: youtube, title: "Proyecto", className: "h-12 w-12" }), /img\.youtube\.com/);
  assert.match(render(AdminContentThumbnail, { title: "Proyecto", className: "h-12 w-12" }), /src="\/img\/home.jpg"/);
  for (const file of ["src/components/admin/projects/ProjectAdminList.tsx", "src/components/admin/news/NewsAdminList.tsx"]) {
    const list = fs.readFileSync(file, "utf8");
    assert.equal((list.match(/<AdminContentThumbnail\b/g) ?? []).length, 2, `${file}: móvil y escritorio deben usar la misma miniatura`);
  }
});

test("Quitar imagen es un control independiente del selector de archivos en edición, IA y propuestas", () => {
  const forms = [
    "src/components/admin/projects/ProjectEditForm.tsx",
    "src/components/admin/news/NewsEditForm.tsx",
    "src/components/admin/projects-ai/ProjectAiForm.tsx",
    "src/components/admin/news-ai/NewsAiForm.tsx",
    "src/components/admin/media/EditorialMainMedia.tsx",
  ];
  for (const file of forms) {
    const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
    const matches = [];
    const visit = (node) => {
      if (ts.isJsxElement(node) && node.openingElement.tagName.getText(source) === "MainMediaRemoveButton" && node.getText(source).includes("Quitar imagen")) matches.push(node);
      ts.forEachChild(node, visit);
    };
    visit(source);
    assert.equal(matches.length, 1, `${file}: debe existir un único control para quitar la imagen`);
    let ancestor = matches[0].parent;
    while (ancestor) {
      if (ts.isJsxElement(ancestor)) assert.notEqual(ancestor.openingElement.tagName.getText(source), "label", `${file}: el botón no debe activar el selector de archivo`);
      if (file.includes("ProjectEditForm") && ts.isJsxExpression(ancestor)) assert.doesNotMatch(ancestor.expression?.getText(source) ?? "", /mainMediaType/, "Quitar imagen debe seguir disponible en la pestaña de video");
      ancestor = ancestor.parent;
    }
  }
});

test("Los controles de retirada del medio principal comparten un botón visible y accesible", () => {
  const markup = render(MainMediaRemoveButton, { children: "Quitar imagen" });
  assert.match(markup, /type="button"/);
  assert.match(markup, /min-h-11/);
  assert.match(markup, /border-red-700/);
  assert.match(markup, /text-red-100/);
  assert.match(markup, /focus-visible:outline-red-400/);
  assert.match(markup, /aria-hidden="true"/);
  assert.match(markup, /Quitar imagen/);
  for (const file of ["src/components/admin/projects/ProjectEditForm.tsx", "src/components/admin/media/EditorialMainMedia.tsx"]) {
    assert.match(fs.readFileSync(file, "utf8"), /<MainMediaRemoveButton[\s\S]*?Quitar video<\/MainMediaRemoveButton>/);
  }
});

test("Novedades: imagen sola, video solo y ambos conservan el contenido histórico sin duplicar el video", () => {
  const onlyImage = render(PublicNewsDetail, { news: { ...news, imageUrl: image } });
  assert.match(onlyImage, /src="\/api\/media\/main-image"/);
  assert.doesNotMatch(onlyImage, /aria-label="Reproducir video"/);

  const onlyVideo = render(PublicNewsDetail, { news: { ...news, videoUrl: youtube } });
  assert.match(onlyVideo, /aria-label="Reproducir video"/);
  assert.equal((onlyVideo.match(/aria-label="Reproducir video"/g) ?? []).length, 1);

  const both = render(PublicNewsDetail, { news: { ...news, imageUrl: image, videoUrl: youtube } });
  assert.match(both, /src="\/api\/media\/main-image"/);
  assert.match(both, /aria-label="Reproducir video"/);
  assert.equal((both.match(/aria-label="Reproducir video"/g) ?? []).length, 1);
});

test("Novedades: la galería explícita permanece independiente y los MP4 históricos se reproducen", () => {
  const explicit = render(PublicNewsDetail, { news: { ...news, imageUrl: image, videoUrl: youtube, gallery: [{ ...galleryVideo, url: "https://youtu.be/ZZZZZZZZZZZ", caption: "Video de galería" }] } });
  assert.match(explicit, /Video de galería/);
  assert.doesNotMatch(explicit, /ca1cRUNxRlE/);
  const mp4 = render(PublicNewsDetail, { news: { ...news, videoUrl: "/api/media/historic.mp4", videoAssetId: "historic" } });
  assert.match(mp4, /<video/);
  assert.match(mp4, /historic\.mp4/);
});

test("Proyectos: la imagen tiene prioridad y los videos solos conservan su reproductor", () => {
  const onlyImage = render(PublicProjectDetail, { project: { ...project, imageUrl: image }, advances: [] });
  assert.match(onlyImage, /src="\/api\/media\/main-image"/);
  const onlyVideo = render(PublicProjectDetail, { project: { ...project, videoUrl: youtube }, advances: [] });
  assert.match(onlyVideo, /aria-label="Reproducir video"/);
  const both = render(PublicProjectDetail, { project: { ...project, imageUrl: image, videoUrl: youtube }, advances: [] });
  assert.doesNotMatch(both, /aria-label="Reproducir video"/);
  assert.match(both, /src="\/api\/media\/main-image"/);
  const historicalMp4 = render(PublicProjectDetail, { project: { ...project, videoUrl: "/api/media/project.mp4", videoAssetId: "historic" }, advances: [] });
  assert.match(historicalMp4, /<video/);
  const mixedGallery = render(PublicProjectDetail, { project: { ...project, imageUrl: image, gallery: [
    { ...galleryVideo, ownerId: project.id },
    { id: "gallery-image", ownerId: project.id, kind: "IMAGE", sourceType: "MEDIA_ASSET", url: "/api/media/gallery-image", sortOrder: 1, caption: "Foto de galería" },
  ] }, advances: [] });
  assert.match(mixedGallery, /aria-label="Medio siguiente"/);
  assert.match(mixedGallery, /aria-label="Ver medio 2"/);
});

test("Las tarjetas de Proyectos usan imagen o miniatura de YouTube, nunca reproductor activo", () => {
  const both = render(PublicProjectsListing, { projects: [{ ...project, imageUrl: image, videoUrl: youtube }] });
  assert.match(both, /src="\/api\/media\/main-image"/);
  assert.doesNotMatch(both, /img\.youtube\.com|<iframe|<video/);
  const onlyVideo = render(PublicProjectsListing, { projects: [{ ...project, videoUrl: youtube }] });
  assert.match(onlyVideo, /img\.youtube\.com/);
  assert.doesNotMatch(onlyVideo, /<iframe|<video/);
});

test("Avances: un medio se presenta solo; dos o más comparten carrusel sin duplicados", () => {
  const advance = { id: "advance-1", projectId: project.id, title: "Avance", description: "Descripción", advanceDate: "2026-12-01", imageUrl: image, videoUrl: youtube };
  const single = render(PublicProjectDetail, { project, advances: [{ ...advance, videoUrl: null }] });
  assert.match(single, /src="\/api\/media\/main-image"/);
  assert.doesNotMatch(single, /aria-label="Medio siguiente"/);
  const legacy = render(PublicProjectDetail, { project, advances: [advance] });
  assert.match(legacy, /src="\/api\/media\/main-image"/);
  assert.match(legacy, /aria-label="Medio siguiente"/);
  assert.deepEqual(advanceMediaItems(advance).map((item) => item.url), [image, youtube]);
  const explicitAdvance = { ...advance, videoUrl: null, gallery: [{ ...galleryVideo, ownerId: advance.id, caption: "Epígrafe del avance" }] };
  const explicit = render(PublicProjectDetail, { project, advances: [explicitAdvance] });
  assert.match(explicit, /aria-label="Medio siguiente"/);
  assert.deepEqual(advanceMediaItems(explicitAdvance).map((item) => item.url), [image, youtube]);
  assert.equal(advanceMediaItems(explicitAdvance)[1].caption, "Epígrafe del avance");
  assert.deepEqual(advanceMediaItems({ ...advance, gallery: [{ ...galleryVideo, ownerId: advance.id }] }).map((item) => item.url), [image, youtube]);
  const mixed = advanceMediaItems({ ...advance, gallery: [
    { ...galleryVideo, id: "second", url: "https://youtu.be/BBBBBBBBBBB", sortOrder: 2, caption: "Segundo video" },
    { ...galleryVideo, id: "first", url: "https://youtu.be/ca1cRUNxRlE", sortOrder: 1, caption: "Video principal en galería" },
    { ...galleryVideo, id: "historic", url: "/api/media/historic.mp4", mediaAssetId: "historic", sortOrder: 3, caption: "Video histórico" },
  ] });
  assert.deepEqual(mixed.map((item) => item.url), [image, "https://youtu.be/ca1cRUNxRlE", "https://youtu.be/BBBBBBBBBBB", "/api/media/historic.mp4"]);
  assert.deepEqual(mixed.map((item) => item.caption), [null, "Video principal en galería", "Segundo video", "Video histórico"]);
  const historicalMp4 = render(PublicProjectDetail, { project, advances: [{ ...advance, imageUrl: null, videoUrl: "/api/media/advance.mp4", videoAssetId: "historic" }] });
  assert.match(historicalMp4, /<video/);
});

test("La vista previa de Novedades y el aviso administrativo reflejan la prioridad sin alterar datos", () => {
  const preview = { title: news.title, summary: news.summary, content: news.content, slug: news.slug, videoUrl: youtube };
  assert.match(render(NewsWebPreview, preview), /aria-label="Reproducir video"/);
  assert.match(render(NewsWebPreview, { ...preview, imageUrl: image }), /src="\/api\/media\/main-image"/);
  assert.doesNotMatch(render(NewsWebPreview, { ...preview, imageUrl: image }), /aria-label="Reproducir video"/);
  assert.match(render(MainMediaGuidance, { imageUrl: image, videoUrl: youtube }), /solo se mostrará la imagen/);
  assert.match(render(MainMediaGuidance, { imageUrl: image, videoUrl: youtube, preserveAdvanceVideo: true }), /carrusel del avance/);
});
