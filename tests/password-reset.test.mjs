import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import Module, { createRequire } from "node:module";
import ts from "typescript";

const require = createRequire(import.meta.url);
let backendResponse = new Response(null, { status: 204 });
let calls = [];
const cookieWrites = [];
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
  instance.require = (name) => name === "@/app/api/_backend"
    ? { publicFetch: async (endpoint, options) => { calls.push({ endpoint, options }); return backendResponse; } }
    : name === "next/server" ? { NextResponse: class extends Response {
      static json(body, init = {}) { return new this(JSON.stringify(body), init); }
      cookies = { set: (...args) => cookieWrites.push(args) };
    } }
    : name === "next/headers" ? { cookies: async () => ({ get: () => ({ value: "old-token" }) }) }
    : name === "next/navigation" ? { redirect: (destination) => { throw new Error(`REDIRECT:${destination}`); } }
    : name === "@/lib/auth" ? { getAuthInfo: async () => ({ isAdmin: false, isAdminLimit: false, isEditor: true }) }
    : name === "@/components/AdminSidebarClient" ? { __esModule: true, default: () => null }
    : name === "@/components/admin/SessionStatusGuard" ? { __esModule: true, default: () => null }
    : name.startsWith("@/") ? load(`src/${name.slice(2)}.ts`)
    : require(name);
  instance._compile(compiled, filename);
  cache.set(filename, instance.exports);
  return instance.exports;
}

const { passwordResetTokenFromFragment, passwordResetUnavailableMessage, validNewPassword } = load("src/lib/password-reset.ts");
const { signedPasswordResetClientHeaders } = load("src/lib/password-reset-client-ip.ts");
const requestRoute = load("src/app/api/auth/password-reset/request/route.ts");
const confirmRoute = load("src/app/api/auth/password-reset/confirm/route.ts");
const availabilityRoute = load("src/app/api/auth/password-reset/availability/route.ts");
const sessionRoute = load("src/app/api/auth/session/route.ts");
const adminLayout = load("src/app/admin/layout.tsx").default;

test("el token solo se acepta desde un fragmento con la longitud y el alfabeto esperados", () => {
  const token = "a".repeat(43);
  assert.equal(passwordResetTokenFromFragment(`#token=${token}`), token);
  assert.equal(passwordResetTokenFromFragment("#token=bad"), null);
  assert.equal(passwordResetTokenFromFragment(""), null);
  assert.equal(validNewPassword("contraseña2026"), true);
  assert.equal(validNewPassword("corta"), false);
  assert.equal(validNewPassword("á".repeat(40)), false);
});

test("la ausencia de token y el rechazo confirmado del backend muestran mensajes distintos", async () => {
  assert.equal(passwordResetUnavailableMessage(false),
    "El enlace no está disponible en esta página. Abrí nuevamente el correo recibido o solicitá otro enlace.");
  assert.equal(passwordResetUnavailableMessage(true),
    "Este enlace de recuperación ya fue utilizado, venció o no es válido. Solicitá uno nuevo para recuperar tu contraseña.");
  backendResponse = new Response(null, { status: 400 });
  const response = await confirmRoute.POST(new Request("http://localhost/confirm", {
    method: "POST", body: JSON.stringify({ token: "a".repeat(43), password: "nuevaClave2026" }),
  }));
  assert.equal(response.status, 400);
});

test("la IP reenviada solo se firma dentro de Vercel y sin exponer la clave", () => {
  const oldVercel = process.env.VERCEL;
  const oldKey = process.env.PASSWORD_RESET_IP_SIGNING_KEY;
  try {
    process.env.PASSWORD_RESET_IP_SIGNING_KEY = "test-signing-key-with-at-least-32-chars";
    const request = new Request("http://localhost/api/auth/password-reset/request", {
      method: "POST", headers: { "x-vercel-forwarded-for": "198.51.100.8" },
    });
    delete process.env.VERCEL;
    assert.deepEqual(signedPasswordResetClientHeaders(request, "/api/auth/password-reset/request"), {});
    process.env.VERCEL = "1";
    const headers = signedPasswordResetClientHeaders(request, "/api/auth/password-reset/request");
    assert.equal(headers["X-Password-Reset-Client-IP"], "198.51.100.8");
    assert.match(headers["X-Password-Reset-Signature"], /^[a-f0-9]{64}$/);
    assert.equal(JSON.stringify(headers).includes(process.env.PASSWORD_RESET_IP_SIGNING_KEY), false);
  } finally {
    if (oldVercel === undefined) delete process.env.VERCEL; else process.env.VERCEL = oldVercel;
    if (oldKey === undefined) delete process.env.PASSWORD_RESET_IP_SIGNING_KEY;
    else process.env.PASSWORD_RESET_IP_SIGNING_KEY = oldKey;
  }
});

test("la solicitud conserva el 202 genérico y no envía credenciales de sesión", async () => {
  calls = [];
  backendResponse = new Response(null, { status: 202 });
  const response = await requestRoute.POST(new Request("http://localhost/api/auth/password-reset/request", {
    method: "POST", body: JSON.stringify({ email: "editor@example.test" }),
  }));
  assert.equal(response.status, 202);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal(calls[0].endpoint, "/api/auth/password-reset/request");
  assert.equal(calls[0].options.headers.Authorization, undefined);
});

test("solo una confirmación exitosa elimina la cookie anterior", async () => {
  calls = []; cookieWrites.length = 0;
  backendResponse = new Response(null, { status: 400 });
  const body = JSON.stringify({ token: "a".repeat(43), password: "nuevaClave2026" });
  assert.equal((await confirmRoute.POST(new Request("http://localhost/confirm", { method: "POST", body }))).status, 400);
  assert.equal(cookieWrites.length, 0);
  backendResponse = new Response(null, { status: 204 });
  const response = await confirmRoute.POST(new Request("http://localhost/confirm", { method: "POST", body }));
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal(cookieWrites.length, 1);
  assert.equal(cookieWrites[0][0], "auth_token");
  assert.equal(cookieWrites[0][2].maxAge, 0);
  assert.equal(calls[1].options.headers.Authorization, undefined);
});

test("la disponibilidad se consulta sin caché y no expone un servicio caído", async () => {
  backendResponse = Response.json({ enabled: false });
  const response = await availabilityRoute.GET();
  assert.deepEqual(await response.json(), { enabled: false });
  assert.equal(response.headers.get("Cache-Control"), "no-store");
});

test("JWT invalidado redirige; indisponibilidad transitoria no cierra la sesión", async () => {
  const previous = global.fetch;
  try {
    global.fetch = async () => new Response(null, { status: 401 });
    await assert.rejects(() => adminLayout({ children: "panel" }), /REDIRECT:\/login\?session=expired/);
    global.fetch = async () => { throw new Error("network unavailable"); };
    assert.ok((await adminLayout({ children: "panel" })).props.children);
  } finally { global.fetch = previous; }
});

test("el proxy de sesión borra la cookie solo ante 401 confirmado, nunca por 502", async () => {
  cookieWrites.length = 0;
  backendResponse = new Response(null, { status: 401 });
  assert.equal((await sessionRoute.GET()).status, 401);
  assert.equal(cookieWrites.length, 1);
  assert.equal(cookieWrites[0][0], "auth_token");
  cookieWrites.length = 0;
  backendResponse = new Response(null, { status: 502 });
  assert.equal((await sessionRoute.GET()).status, 502);
  assert.equal(cookieWrites.length, 0);
});
