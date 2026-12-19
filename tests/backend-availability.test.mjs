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
      ? ({ fill, priority, fetchPriority, unoptimized, ...props }) => React.createElement("img", {
        ...props,
        "data-fill": fill,
        "data-priority": priority,
        "data-fetch-priority": fetchPriority,
        "data-unoptimized": unoptimized,
      })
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
const DeferredHomeImage = load("src/components/home/DeferredHomeImage.tsx").default;
const home = load("src/services/home.ts");
const homeForm = load("src/components/admin/home/HomeContentForm.tsx");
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
  assert.equal(hero.heroImageSource(original), original);
  assert.equal(hero.heroImageSource(""), "/img/home-hero-fallback.webp");
  assert.equal(hero.heroImageSource("/img/home.jpg"), "/img/home-hero-fallback.webp");
  assert.equal(hero.heroImageAfterError(original), "/img/home-hero-fallback.webp");
  assert.equal(hero.heroImageAfterError("/img/home-hero-fallback.webp"), "/img/home-hero-fallback.webp");
  assert.ok(fs.existsSync("public/img/home.jpg"));
  assert.ok(fs.existsSync("public/img/home-hero-fallback.webp"));
  const html = renderToStaticMarkup(React.createElement(hero.default, {
    content: { heroImageUrl: original, heroTitle: "Título", heroSubtitle: "Subtítulo" },
  }));
  assert.match(html, /backend.example\/media\/hero.jpg/);
  assert.match(html, /data-priority="true"/);
  assert.match(html, /data-fetch-priority="high"/);
  const fallbackHtml = renderToStaticMarkup(React.createElement(hero.default, {
    content: { heroImageUrl: "", heroTitle: "Título", heroSubtitle: "Subtítulo" },
  }));
  assert.match(fallbackHtml, /\/img\/home-hero-fallback.webp/);
});

test("el Hero incorpora en el HTML inicial solo el marcador de su propia fotografía", () => {
  const original = "/api/media/00000000-0000-0000-0000-000000000001";
  const dataUrl = "data:image/webp;base64,YWJj";
  const content = { heroImageUrl: original, heroTitle: "Hero", heroSubtitle: "Subtítulo",
    heroImagePlaceholder: { imageUrl: original, dataUrl } };
  const html = renderToStaticMarkup(React.createElement(hero.default, { content }));
  assert.match(html, /data:image\/webp;base64,YWJj/);
  assert.match(html, /data-priority="true"/);
  assert.equal((html.match(/<img /g) || []).length, 2);
  assert.match(html, /opacity-0/);
  assert.match(html, /transition-opacity/);
  assert.equal(hero.heroPlaceholderForImage(original, original, content.heroImagePlaceholder), dataUrl);
  assert.equal(hero.heroPlaceholderForImage(original, "/img/home-hero-fallback.webp", content.heroImagePlaceholder), null);
  assert.equal(hero.heroPlaceholderForImage("/api/media/other", "/api/media/other", content.heroImagePlaceholder), null);
  assert.equal(hero.heroPlaceholderForImage(original, original, null), null);
});

test("las imágenes del Home esperan a estar próximas sin perder el respaldo sin JavaScript", () => {
  const components = [
    ["HomeVisitsCTA", 1],
    ["HomeFeaturedProjects", 1],
    ["HomeNewsPreview", 3],
  ];
  for (const [name, count] of components) {
    const source = fs.readFileSync(`src/components/home/${name}.tsx`, "utf8");
    const images = [...source.matchAll(/<DeferredHomeImage\b[\s\S]*?\/>/g)];
    assert.equal(images.length, count, name);
    assert.doesNotMatch(source, /<img\b/, name);
  }
  const markup = renderToStaticMarkup(React.createElement(DeferredHomeImage, {
    src: "/api/media/public-image", alt: "Imagen pública", className: "h-full w-full",
  }));
  assert.match(markup, /<noscript><img[^>]+src="\/api\/media\/public-image"/);
  assert.match(markup, /alt="Imagen pública"/);
  assert.doesNotMatch(markup.split("<noscript>")[0], /src="\/api\/media\/public-image"/);
  const deferredSource = fs.readFileSync("src/components/home/DeferredHomeImage.tsx", "utf8");
  assert.match(deferredSource, /rootMargin: "400px"/);
  assert.match(deferredSource, /typeof IntersectionObserver === "undefined"/);
  assert.match(deferredSource, /image\.decode\(\)\.then\(reveal\)\.catch\(reveal\)/);
  assert.match(fs.readFileSync("src/components/home/HomeVisitsCTA.tsx", "utf8"), /revealWhenDecoded/);
  assert.doesNotMatch(fs.readFileSync("src/components/home/HomeFeaturedProjects.tsx", "utf8"), /revealWhenDecoded/);
  assert.doesNotMatch(fs.readFileSync("src/components/home/HomeNewsPreview.tsx", "utf8"), /revealWhenDecoded/);
  const pageSource = fs.readFileSync("src/app/page.tsx", "utf8");
  assert.doesNotMatch(pageSource, /RevealOnView/);
  assert.equal([...pageSource.matchAll(/<Suspense fallback=\{null\}>/g)].length, 2);
  assert.match(pageSource, /<Suspense fallback=\{null\}>\s*<HomeFeaturedProjects content=\{content\} \/>\s*<\/Suspense>/);
  assert.match(pageSource, /<Suspense fallback=\{null\}>\s*<HomeNewsPreview content=\{content\} \/>\s*<\/Suspense>/);
  const source = fs.readFileSync("src/components/home/HomeHero.tsx", "utf8");
  assert.match(source, /priority\s+fetchPriority="high"/);
  assert.doesNotMatch(source, /loading="lazy"/);
});

test("el favicon conserva su transparencia con dimensiones y peso adecuados", () => {
  const icon = fs.readFileSync("src/app/icon.png");
  assert.equal(icon.subarray(1, 4).toString(), "PNG");
  assert.equal(icon.readUInt32BE(16), 128);
  assert.equal(icon.readUInt32BE(20), 128);
  assert.equal(icon[25], 6); // PNG RGBA
  assert.ok(icon.length < 20_000);
});

test("Admin Home solo permite guardar cambios editables y prepara un marcador sin cambiar la fotografia", async () => {
  const original = "/api/media/00000000-0000-0000-0000-000000000001";
  const saved = { ...home.fallbackHomeContent, heroImageUrl: original, heroImagePlaceholder: null };
  assert.equal(homeForm.hasPendingHomeChanges(saved, saved), false);
  assert.equal(homeForm.hasPendingHomeChanges({ ...saved, heroImagePlaceholder: { imageUrl: original, dataUrl: "data:image/webp;base64,YWJj" } }, saved), false);
  assert.equal(homeForm.hasPendingHomeChanges({ ...saved, heroTitle: `${saved.heroTitle} actualizado` }, saved), true);
  assert.equal(homeForm.hasPendingHomeChanges({ ...saved, heroTitle: ` ${saved.heroTitle} ` }, saved), false);
  assert.equal(homeForm.hasPendingHomeChanges({ ...saved, heroImageUrl: "/api/media/other" }, saved), true);
  const previousFetch = globalThis.fetch;
  try {
    let calls = 0;
    globalThis.fetch = async (_url, options) => {
      calls++;
      assert.equal(options.method, "POST");
      return Response.json({ ...saved, heroImagePlaceholder: { imageUrl: original, dataUrl: "data:image/webp;base64,YWJj" } });
    };
    const prepared = await home.generateAdminHeroPlaceholder();
    assert.equal(calls, 1);
    assert.equal(prepared.heroImageUrl, original);
    assert.equal(prepared.heroImagePlaceholder.imageUrl, original);
    assert.equal(homeForm.hasPendingHomeChanges(prepared, saved), false);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("Home conserva el marcador válido y descarta uno obsoleto o ausente", async () => {
  const previousFetch = globalThis.fetch;
  const original = "/api/media/00000000-0000-0000-0000-000000000001";
  const placeholder = { imageUrl: original, dataUrl: "data:image/webp;base64,YWJj" };
  try {
    globalThis.fetch = async () => Response.json({ heroImageUrl: original, heroImagePlaceholder: placeholder });
    assert.deepEqual((await home.getPublicHomeContent()).heroImagePlaceholder, placeholder);
    globalThis.fetch = async () => Response.json({ heroImageUrl: "/api/media/other", heroImagePlaceholder: placeholder });
    assert.equal((await home.getPublicHomeContent()).heroImagePlaceholder, null);
    globalThis.fetch = async () => Response.json({ heroImageUrl: original });
    assert.equal((await home.getPublicHomeContent()).heroImagePlaceholder, null);
  } finally {
    globalThis.fetch = previousFetch;
  }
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
