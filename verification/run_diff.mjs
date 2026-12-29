#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const vectorsPath = path.join(__dirname, "vectors", "swift_golden.json");
const vectors = JSON.parse(fs.readFileSync(vectorsPath, "utf8"));

function runJsonCli(cmd, args, cwd, inputObj) {
  const res = spawnSync(cmd, args, {
    cwd,
    input: JSON.stringify(inputObj),
    encoding: "utf8",
    maxBuffer: 10 * 1024 * 1024,
  });
  if (res.status !== 0) {
    console.error(`Command failed: ${cmd} ${args.join(" ")}\nstderr:\n${res.stderr}`);
    process.exit(1);
  }
  return JSON.parse(res.stdout);
}

const payload = {
  codeFences: vectors.codeFences.map(({ line, testClose }) => ({ line, testClose })),
  rfc3339Parse: vectors.rfc3339Parse,
  rfc3339Format: vectors.rfc3339Format,
  screenGeometry: vectors.screenGeometry.map(({ displayBounds, backingScale, maxLongEdge, points, contains }) => ({
    displayBounds,
    backingScale,
    maxLongEdge,
    points,
    contains,
  })),
  keyCombos: vectors.keyCombos,
  keySequences: vectors.keySequences,
  tangramShapes: vectors.tangramShapes.map(({ named, seed, colors }) => ({ named, seed, colors: colors ?? [] })),
  serverProofs: vectors.serverProofs,
  commands: vectors.commands.map(({ action, params }) => ({ action, params })),
  windowPicks: vectors.windowPicks.map(({ app, windowRef, windows }) => ({ app, windowRef, windows })),
};

console.log("Running Rust acorn-core diff_cli...");
const rust = runJsonCli(
  "cargo",
  ["run", "--quiet", "-p", "acorn-core", "--bin", "diff_cli"],
  root,
  payload
);

console.log("Running TypeScript apps/web diff-cli...");
const ts = runJsonCli(
  "node",
  ["--experimental-strip-types", "scripts/diff-cli.ts"],
  path.join(root, "apps", "web"),
  payload
);

let failures = 0;
let checks = 0;

function stableStringify(v) {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return "[" + v.map(stableStringify).join(",") + "]";
  const keys = Object.keys(v).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + stableStringify(v[k])).join(",") + "}";
}

function assertEq(label, a, b) {
  checks++;
  const ja = stableStringify(a);
  const jb = stableStringify(b);
  if (ja !== jb) {
    failures++;
    console.error(`FAIL [${label}]:\n  got:      ${ja}\n  expected: ${jb}`);
  }
}

function assertNear(label, a, b, eps = 1e-6) {
  checks++;
  if (Math.abs(a - b) > eps) {
    failures++;
    console.error(`FAIL [${label}]: got ${a}, expected ${b} (eps=${eps})`);
  }
}

// 1. CodeFence (Swift golden == Rust == TS)
for (let i = 0; i < vectors.codeFences.length; i++) {
  const exp = vectors.codeFences[i].expect;
  assertEq(`codeFence[${i}] swift==rust`, rust.codeFences[i], exp);
  assertEq(`codeFence[${i}] rust==ts`, ts.codeFences[i], rust.codeFences[i]);
}

// 2. RFC3339 parse & format
for (let i = 0; i < vectors.rfc3339Parse.length; i++) {
  const exp = vectors.rfc3339ParseExpect[i];
  assertEq(`rfc3339Parse[${i}] swift==rust`, rust.rfc3339Parse[i], exp);
  assertEq(`rfc3339Parse[${i}] rust==ts`, ts.rfc3339Parse[i], rust.rfc3339Parse[i]);
}
for (let i = 0; i < vectors.rfc3339Format.length; i++) {
  const exp = vectors.rfc3339FormatExpect[i];
  assertEq(`rfc3339Format[${i}] swift==rust`, rust.rfc3339Format[i], exp);
  assertEq(`rfc3339Format[${i}] rust==ts`, ts.rfc3339Format[i], rust.rfc3339Format[i]);
}

// 3. ScreenGeometry
for (let i = 0; i < vectors.screenGeometry.length; i++) {
  const sg = vectors.screenGeometry[i];
  assertEq(`screenGeometry[${i}].native swift==rust`, rust.screenGeometry[i].nativePixelSize, sg.expectNative);
  assertEq(`screenGeometry[${i}].image swift==rust`, rust.screenGeometry[i].imageSize, sg.expectImage);
  assertEq(`screenGeometry[${i}].native rust==ts`, ts.screenGeometry[i].nativePixelSize, rust.screenGeometry[i].nativePixelSize);
  assertEq(`screenGeometry[${i}].image rust==ts`, ts.screenGeometry[i].imageSize, rust.screenGeometry[i].imageSize);
  assertNear(`screenGeometry[${i}].ppp rust==ts`, ts.screenGeometry[i].imagePixelsPerPoint, rust.screenGeometry[i].imagePixelsPerPoint, 1e-9);
  for (let p = 0; p < rust.screenGeometry[i].points.length; p++) {
    assertNear(`screenGeometry[${i}].pt[${p}].x`, ts.screenGeometry[i].points[p][0], rust.screenGeometry[i].points[p][0]);
    assertNear(`screenGeometry[${i}].pt[${p}].y`, ts.screenGeometry[i].points[p][1], rust.screenGeometry[i].points[p][1]);
  }
  assertEq(`screenGeometry[${i}].contains rust==ts`, ts.screenGeometry[i].contains, rust.screenGeometry[i].contains);
}

// 4. KeyCombo & KeySequence
for (let i = 0; i < vectors.keyCombos.length; i++) {
  const exp = vectors.keyCombosExpect[i];
  assertEq(`keyCombo[${i}] ok swift==rust`, rust.keyCombos[i].ok, exp.ok);
  assertEq(`keyCombo[${i}] ok rust==ts`, ts.keyCombos[i].ok, rust.keyCombos[i].ok);
  if (exp.ok) {
    assertEq(`keyCombo[${i}] keyCode swift==rust`, rust.keyCombos[i].keyCode, exp.keyCode);
    assertEq(`keyCombo[${i}] mods swift==rust`, rust.keyCombos[i].modifiers, exp.modifiers);
    assertEq(`keyCombo[${i}] keyCode rust==ts`, ts.keyCombos[i].keyCode, rust.keyCombos[i].keyCode);
    assertEq(`keyCombo[${i}] mods rust==ts`, ts.keyCombos[i].modifiers, rust.keyCombos[i].modifiers);
    assertEq(`keyCombo[${i}] desc rust==ts`, ts.keyCombos[i].description, rust.keyCombos[i].description);
  } else {
    assertEq(`keyCombo[${i}] errorCode swift==rust`, rust.keyCombos[i].errorCode, exp.errorCode);
    assertEq(`keyCombo[${i}] errorCode rust==ts`, ts.keyCombos[i].errorCode, rust.keyCombos[i].errorCode);
  }
}
for (let i = 0; i < vectors.keySequences.length; i++) {
  const exp = vectors.keySequencesExpect[i];
  assertEq(`keySeq[${i}] swift==rust`, rust.keySequences[i], exp);
  assertEq(`keySeq[${i}] rust==ts`, ts.keySequences[i], rust.keySequences[i]);
}

// 5. Tangram shapes & shades
for (let i = 0; i < vectors.tangramShapes.length; i++) {
  const exp = vectors.tangramShapes[i].expect;
  assertEq(`tangram[${i}].shape swift==rust`, rust.tangramShapes[i].shape, exp);
  assertEq(`tangram[${i}].shape rust==ts`, ts.tangramShapes[i].shape, rust.tangramShapes[i].shape);
  if (rust.tangramShapes[i].shades) {
    assertEq(`tangram[${i}].shades rust==ts`, ts.tangramShapes[i].shades, rust.tangramShapes[i].shades);
  }
}

// 6. Server HMAC-SHA256 proof
for (let i = 0; i < vectors.serverProofs.length; i++) {
  assertEq(`serverProof[${i}] rust==ts`, ts.serverProofs[i], rust.serverProofs[i]);
}

// 7. ComputerCommand & AppWindow.pick (Rust vs Swift golden)
for (let i = 0; i < vectors.commands.length; i++) {
  const exp = vectors.commands[i];
  assertEq(`command[${i}].ok`, rust.commands[i].ok, exp.expectOk);
  if (exp.expectOk) {
    assertEq(`command[${i}].summary`, rust.commands[i].summary, exp.expectSummary);
  } else {
    assertEq(`command[${i}].code`, rust.commands[i].code, exp.expectCode);
  }
}
for (let i = 0; i < vectors.windowPicks.length; i++) {
  const exp = vectors.windowPicks[i];
  assertEq(`windowPick[${i}].ok`, rust.windowPicks[i].ok, exp.expectOk);
  if (exp.expectOk) {
    assertEq(`windowPick[${i}].index`, rust.windowPicks[i].index, exp.expectIndex);
  } else {
    assertEq(`windowPick[${i}].code`, rust.windowPicks[i].code, exp.expectCode);
  }
}

if (failures > 0) {
  console.error(`\nDifferential verification FAILED: ${failures}/${checks} checks failed.`);
  process.exit(1);
}
console.log(`\nDifferential verification PASSED: ${checks}/${checks} checks matched (Swift golden == Rust == TypeScript).`);
