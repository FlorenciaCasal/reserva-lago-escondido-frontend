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
  instance.require = (name) => name.startsWith("@/")
    ? load(`src/${name.slice(2)}${fs.existsSync(path.resolve(`src/${name.slice(2)}.ts`)) ? ".ts" : ".tsx"}`)
    : require(name);
  instance._compile(compiled, filename);
  cache.set(filename, instance.exports);
  return instance.exports;
}

const { default: PublicMediaCarousel, getYouTubePlayback } = load("src/components/media/PublicMediaCarousel.tsx");
const video = (url, overrides = {}) => ({
  id: "video-1", ownerId: "news-1", kind: "VIDEO", sourceType: "EXTERNAL_YOUTUBE",
  url, sortOrder: 0, caption: "Epígrafe del video", ...overrides,
});
const render = (items) => renderToStaticMarkup(React.createElement(PublicMediaCarousel, {
  items, imageAltFallback: "Novedad",
}));

test("integra el video de producción aunque falten externalVideoId, embedUrl y miniatura", () => {
  const item = video("https://www.youtube.com/watch?v=ca1cRUNxRlE", {
    externalVideoId: null, embedUrl: null, thumbnailUrl: null,
  });
  assert.deepEqual(getYouTubePlayback(item), {
    embedUrl: "https://www.youtube-nocookie.com/embed/ca1cRUNxRlE",
    thumbnailUrl: "https://img.youtube.com/vi/ca1cRUNxRlE/hqdefault.jpg",
  });
  const html = render([item]);
  assert.match(html, /aria-label="Reproducir video"/);
  assert.match(html, /img\.youtube\.com\/vi\/ca1cRUNxRlE\/hqdefault\.jpg/);
  assert.match(html, /Epígrafe del video/);
  assert.doesNotMatch(html, /Ver video relacionado/);
});

test("admite enlaces antiguos MEDIA_ASSET solo si la URL identifica inequívocamente YouTube", () => {
  for (const url of [
    "https://youtu.be/ca1cRUNxRlE?t=12",
    "https://www.youtu.be/ca1cRUNxRlE?si=share",
    "https://m.youtube.com/shorts/ca1cRUNxRlE?feature=share",
    "https://youtube.com/watch?feature=share&v=ca1cRUNxRlE&t=12",
  ]) {
    const item = video(url, { sourceType: "MEDIA_ASSET", externalVideoId: null, embedUrl: null });
    assert.equal(getYouTubePlayback(item)?.embedUrl, "https://www.youtube-nocookie.com/embed/ca1cRUNxRlE");
    assert.match(render([item]), /aria-label="Reproducir video"/);
  }
  for (const url of [
    "https://youtube.com.ejemplo.com/watch?v=ca1cRUNxRlE",
    "ftp://youtube.com/watch?v=ca1cRUNxRlE",
    "https://www.youtube.com/watch?v=incorrecto",
    "/api/media/123",
  ]) {
    assert.equal(getYouTubePlayback(video(url, { sourceType: "MEDIA_ASSET" })), null);
  }
});

test("conserva videos válidos, archivos históricos, enlace alternativo e imágenes", () => {
  const valid = video("https://www.youtube.com/watch?v=ca1cRUNxRlE", {
    embedUrl: "https://www.youtube-nocookie.com/embed/ca1cRUNxRlE",
    thumbnailUrl: "https://img.youtube.com/vi/ca1cRUNxRlE/hqdefault.jpg",
  });
  assert.match(render([valid]), /aria-label="Reproducir video"/);
  assert.equal(getYouTubePlayback(video("/api/media/123", { sourceType: "MEDIA_ASSET" })), null);
  assert.match(render([video("/api/media/123", { sourceType: "MEDIA_ASSET" })]), /<video/);
  assert.match(render([video("https://videos.ejemplo.com/clip", { embedUrl: null })]), /Ver video relacionado/);
  const image = { id: "image-1", ownerId: "news-1", kind: "IMAGE", sourceType: "MEDIA_ASSET", url: "/api/media/image-1", sortOrder: 0, caption: "Epígrafe de imagen" };
  assert.equal(getYouTubePlayback(image), null);
  const html = render([image, { ...valid, sortOrder: 1 }]);
  assert.match(html, /Epígrafe de imagen/);
  assert.match(html, /aria-label="Medio siguiente"/);
  assert.match(html, /aria-label="Ver medio 2"/);
});
