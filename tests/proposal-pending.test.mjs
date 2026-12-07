import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import Module, { createRequire } from "node:module";
import ts from "typescript";

const require = createRequire(import.meta.url);
function load(relative) {
  const filename = path.resolve(relative);
  const compiled = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const instance = new Module(filename);
  instance.filename = filename;
  instance.paths = Module._nodeModulePaths(path.dirname(filename));
  instance.require = (name) => name.startsWith("@/") ? load(`src/${name.slice(2)}.ts`) : require(name);
  instance._compile(compiled, filename);
  return instance.exports;
}

const { proposalTextState, hasUnsavedProposalText, shouldWarnOnProposalExit } = load("src/lib/proposal-text-state.ts");
const { toastAppearance } = load("src/components/ui/Toast.tsx");
const proposal = {
  contentType: "PROJECT", status: "PENDING", proposalVersion: 4,
  snapshot: { title: "Título", summary: "Resumen", content: "Contenido", slug: "proyecto", featured: false, gallery: [] },
};

test("a freshly loaded proposal has no unsaved text or exit warning", () => {
  const saved = proposalTextState(proposal);
  assert.equal(hasUnsavedProposalText({ ...saved }, saved), false);
  assert.equal(shouldWarnOnProposalExit(true, false, 0), false);
  assert.equal(shouldWarnOnProposalExit(false, true, 1), false);
});

test("confirmed gallery changes do not redefine unsaved text, while local edits remain protected", () => {
  const saved = proposalTextState(proposal);
  const current = { ...saved };
  const confirmedMedia = { ...proposal, proposalVersion: 5, snapshot: { ...proposal.snapshot, gallery: [{ id: "gallery-1", sourceUrl: "/api/media/asset-1" }] } };
  assert.equal(hasUnsavedProposalText(current, saved), false);
  assert.equal(shouldWarnOnProposalExit(true, hasUnsavedProposalText(current, saved), 0), false);
  assert.equal(confirmedMedia.proposalVersion, 5);

  current.title = "Título local sin guardar";
  assert.equal(hasUnsavedProposalText(current, saved), true);
  assert.equal(shouldWarnOnProposalExit(true, hasUnsavedProposalText(current, saved), 0), true);
  assert.equal(hasUnsavedProposalText(current, proposalTextState(confirmedMedia)), true);
  assert.equal(shouldWarnOnProposalExit(true, false, 1), true, "unsaved manager input also protects navigation");
  assert.equal(hasUnsavedProposalText(current, { ...saved, title: current.title }), false, "text save resets only the text baseline");
});

test("news dates and zero revisions do not create fictitious text changes", () => {
  const news = { ...proposal, contentType: "NEWS", proposalVersion: 0, snapshot: { ...proposal.snapshot, editorialDate: null } };
  const saved = proposalTextState(news);
  assert.equal(saved.editorialDate, null);
  assert.equal(hasUnsavedProposalText({ ...saved }, saved), false);
  assert.equal(shouldWarnOnProposalExit(true, false, 0), false);
});

test("shared notifications use opaque, legible, distinct severity colors", () => {
  for (const kind of ["success", "error", "warning"]) {
    assert.match(toastAppearance[kind], /bg-(emerald|red|amber)-950/);
    assert.match(toastAppearance[kind], /text-(emerald|red|amber)-50/);
    assert.doesNotMatch(toastAppearance[kind], /bg-[^ ]+\//);
  }
  assert.equal(new Set([toastAppearance.success, toastAppearance.error, toastAppearance.warning]).size, 3);
});
