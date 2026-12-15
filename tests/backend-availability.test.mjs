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
  instance.require = (name) => name === "next/server"
    ? { NextResponse: { json: Response.json } }
    : name === "@/services/mediaUpload"
      ? { uploadMediaAsset: async () => null }
    : name === "next/image"
      ? ({ fill, priority, fetchPriority, unoptimized, ...props }) => React.createElement("img", props)
      : name.startsWith("@/")
        ? load(`src/${name.slice(2)}${fs.existsSync(path.resolve(`src/${name.slice(2)}.ts`)) ? ".ts" : ".tsx"}`)
        : require(name);
  instance._compile(compiled, filename);
  cache.set(filename, instance.exports);
  return instance.exports;
}

const availability = load("src/lib/backend-availability.ts");
const availabilityRoute = load("src/app/api/backend-availability/route.ts");
const hero = load("src/components/home/HomeHero.tsx");
const home = load("src/services/home.ts");
const MaintenancePage = load("src/components/MaintenancePage.tsx").default;

test("la salud general distingue caídas de errores específicos y confirma antes de ocultar el sitio", async () => {
  assert.equal(availability.classifyHealthResponse(200), "healthy");
  for (const status of [500, 502, 503, 504]) assert.equal(availability.classifyHealthResponse(status), "unavailable");
  for (const status of [400, 401, 403, 404, 429]) assert.equal(availability.classifyHealthResponse(status), "unknown");

  let calls = 0;
  const down = await availability.confirmBackendAvailability("https://backend.example", async (url, init) => {
    calls++;
    assert.equal(url, "https://backend.example/actuator/health");
    assert.equal(init.cache, "no-store");
    assert.ok(init.signal);
    return new Response(null, { status: 503 });
  }, async () => {});
  assert.equal(down, "unavailable");
  assert.equal(calls, 2);

  calls = 0;
  const transient = await availability.confirmBackendAvailability("https://backend.example", async () => {
    calls++;
    return calls === 1 ? new Response(null, { status: 503 }) : Response.json({ status: "UP" });
  }, async () => {});
  assert.equal(transient, "healthy");

  calls = 0;
  assert.equal(await availability.confirmBackendAvailability("https://backend.example", async () => {
    calls++;
    return new Response(null, { status: 404 });
  }), "unknown");
  assert.equal(calls, 1);

  assert.equal(await availability.probeBackendHealth("https://backend.example", async () => new Response("Maintenance", { status: 200 })), "unknown");

  assert.equal(await availability.confirmBackendAvailability("https://backend.example", async () => {
    throw new Error("timeout");
  }, async () => {}), "unavailable");
});

test("la recuperación refresca contenido; la protección manual y las rutas administrativas permanecen independientes", () => {
  assert.deepEqual(availability.availabilityDecision(false, "unavailable"), { showMaintenance: true, refreshContent: false });
  assert.deepEqual(availability.availabilityDecision(true, "healthy"), { showMaintenance: false, refreshContent: true });
  assert.deepEqual(availability.availabilityDecision(false, "unknown"), { showMaintenance: false, refreshContent: false });
  assert.equal(availability.isPublicSitePath("/"), true);
  assert.equal(availability.isPublicSitePath("/novedades"), true);
  for (const route of ["/admin", "/admin/proyectos", "/login", "/recuperar-contrasena"]) {
    assert.equal(availability.isPublicSitePath(route), false);
  }
  const automatic = renderToStaticMarkup(React.createElement(MaintenancePage, { temporary: true }));
  const manual = renderToStaticMarkup(React.createElement(MaintenancePage));
  assert.match(automatic, /temporalmente no disponible/);
  assert.match(manual, /tareas de mantenimiento/);
  assert.match(fs.readFileSync("src/app/layout.tsx", "utf8"), /if \(MAINTENANCE\)/);
});

test("la ruta de salud comunica indisponibilidad confirmada sin alterar otras API", async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response(null, { status: 503 });
    const down = await availabilityRoute.GET();
    assert.equal(down.status, 200);
    assert.deepEqual(await down.json(), { availability: "unavailable" });
    assert.match(down.headers.get("Cache-Control"), /s-maxage=10/);

    globalThis.fetch = async () => Response.json({ status: "UP" });
    const up = await availabilityRoute.GET();
    assert.deepEqual(await up.json(), { availability: "healthy" });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("el Hero conserva la imagen remota y usa la local ante error sin bucle", () => {
  const original = "https://backend.example/media/hero.jpg";
  assert.equal(hero.heroImageAfterError(original), "/img/home.jpg");
  assert.equal(hero.heroImageAfterError("/img/home.jpg"), "/img/home.jpg");
  assert.ok(fs.existsSync("public/img/home.jpg"));
  const html = renderToStaticMarkup(React.createElement(hero.default, {
    content: { heroImageUrl: original, heroTitle: "Título", heroSubtitle: "Subtítulo" },
  }));
  assert.match(html, /backend.example\/media\/hero.jpg/);
  const fallbackHtml = renderToStaticMarkup(React.createElement(hero.default, {
    content: { heroImageUrl: "", heroTitle: "Título", heroSubtitle: "Subtítulo" },
  }));
  assert.match(fallbackHtml, /\/img\/home.jpg/);
});

test("la consulta de Home usa el respaldo si falla o si no hay imagen configurada", async () => {
  const previousFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => { throw new Error("backend unavailable"); };
    assert.equal((await home.getPublicHomeContent()).heroImageUrl, "/img/home.jpg");
    globalThis.fetch = async () => Response.json({ heroImageUrl: "  " });
    assert.equal((await home.getPublicHomeContent()).heroImageUrl, "/img/home.jpg");
  } finally {
    globalThis.fetch = previousFetch;
  }
});
