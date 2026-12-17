import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {dirname, resolve} from "node:path";
import test from "node:test";

const root=fileURLToPath(new URL("../",import.meta.url));
const read=file=>readFileSync(resolve(root,file),"utf8");
const {name, version, displayName}=JSON.parse(read("plugin.json"));

test("GGFlow manifest, package metadata, server, and UI versions agree",()=>{
  assert.equal(name, "ggflow");
  assert.equal(displayName, "GGFlow");
  assert.match(version, /^\d+\.\d+\.\d+$/);
  for (const file of ["package.json","package-lock.json"]) {
    const pkg=JSON.parse(read(file));
    assert.equal(pkg.name, name, file);
    assert.equal(pkg.version, version, file);
  }
  assert.equal(JSON.parse(read("package-lock.json")).packages[""].version, version);
  for (const file of ["src/server.mjs","src/ui/app.ts"]) {
    assert.ok(read(file).includes('version: "'+version+'"'), file);
  }
});

test("GGFlow README local markdown links resolve cleanly",()=>{
  const guide="README.md";
  const body=read(guide);
  assert.match(body, /GGFlow/);
  assert.match(body, /flow_credits_generate/);
  assert.ok(body.includes("~/.gemini/config/plugins/ggflow"));
  for (const [,link] of body.matchAll(/\]\(([^)]+)\)/g)) {
    if (/^https?:|^#/i.test(link)) continue;
    assert.ok(existsSync(resolve(root,dirname(guide),link.split("#")[0])), guide+" → "+link);
  }
});
