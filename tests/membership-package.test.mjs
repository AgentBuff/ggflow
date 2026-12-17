import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import {createHash} from "node:crypto";
import path from "node:path";
import {execFileSync,spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";

const root=fileURLToPath(new URL("../",import.meta.url));
const supported=["bash","zip","unzip"].every(name=>spawnSync(name,["--version"],{stdio:"ignore"}).error===undefined);

test("Mac release is reproducible, works in a clean home, excludes local files and keeps the last good ZIP", {skip:!supported}, t=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"cf-package-"));
  t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
  const cwd=path.join(tmp,"checkout");
  const dest=path.join(tmp,"发行包 for Mac");
  const home=path.join(tmp,"empty-home");
  fs.mkdirSync(home);
  fs.mkdirSync(cwd);
  const env={HOME:home,PATH:process.env.PATH};
  const run=(cmd,args)=>execFileSync(cmd,args,{env,cwd,stdio:"pipe",encoding:"utf8"});
  for(const name of ["plugin.json","package.json","mcp_config.json","LICENSE","assets","dist","skills",
    "docs/FLOW_QUICKSTART.md","docs/FLOW_PACK_AUTHORING.md","scripts/package-membership.sh","scripts/verify-membership.sh"]){
    fs.cpSync(path.join(root,name),path.join(cwd,name),{recursive:true});
  }
  const packageKit=()=>run("/bin/bash",["scripts/package-membership.sh",dest]).trim();
  const pack=path.join(cwd,"dist/plaza/packs/ecommerce-studio");
  fs.writeFileSync(path.join(pack,"scratch.json"),"local");
  fs.writeFileSync(path.join(cwd,"dist/workflows/.DS_Store"),"local");
  fs.mkdirSync(path.join(cwd,"dist/windows"),{recursive:true});
  fs.writeFileSync(path.join(cwd,"dist/windows/test-helper.exe"),"local");
  const archive=packageKit();
  const {version}=JSON.parse(fs.readFileSync(path.join(cwd,"plugin.json"),"utf8"));
  const filename=`GGFlow-${version}-Mac.zip`;
  assert.equal(archive,path.join(dest,filename));
  assert.deepEqual(fs.readdirSync(dest),[filename]);
  const bytes=fs.readFileSync(archive);
  const defaultDir=path.join(cwd,".tmp/member-kit");
  fs.mkdirSync(defaultDir,{recursive:true});
  fs.copyFileSync(archive,path.join(defaultDir,filename));
  assert.ok(run("/bin/bash",["scripts/verify-membership.sh"]).includes("Verified GGFlow "+version));
  const entries=run("unzip",["-Z1",archive]).trim().split("\n");
  assert.ok(entries.every(s=>s.startsWith("ggflow/")));
  assert.ok(entries.includes("ggflow/00-START-HERE.txt"));
  assert.ok(!entries.some(s=>/scratch|DS_Store|flow-link|node_modules|\.env|windows\/|\.exe$/i.test(s)));
  const guide=run("unzip",["-p",archive,"ggflow/README.md"]);
  assert.equal(run("unzip",["-p",archive,"ggflow/00-START-HERE.txt"]),guide);
  for (const target of ["~/.gemini/config/plugins/","~/.gemini/config/plugins/ggflow/plugin.json"]) {
    assert.equal(guide.split("\n").filter(line=>line.trim()===target).length,2,"Copyable standalone path in both languages: "+target);
  }
  assert.equal(JSON.parse(run("unzip",["-p",archive,"ggflow/mcp_config.json"])).mcpServers.studio.command,"node");
  assert.throws(()=>execFileSync("/bin/bash",["scripts/verify-membership.sh",archive],{
    cwd,env:{...env,CRAFT_FLOW_REQUIRE_BUNDLED_NODE:"1"},stdio:"pipe"
  }),/bundled agy-node is required/);
  fs.utimesSync(path.join(pack,"flow.json"),1,1);
  assert.ok(fs.readFileSync(packageKit()).equals(bytes),"Input timestamps affected the ZIP");

  const profile=path.join(cwd,"plugin.json");
  const original=fs.readFileSync(profile);
  fs.writeFileSync(profile,JSON.stringify({...JSON.parse(original),version:"../other"}));
  assert.throws(packageKit,/Invalid Mac release version/);
  assert.deepEqual(fs.readdirSync(dest),[filename]);
  fs.writeFileSync(profile,JSON.stringify({...JSON.parse(original),description:"Local /Users/test-only/path"}));
  assert.throws(packageKit,/private content/);
  assert.ok(fs.readFileSync(archive).equals(bytes),"Rejected release replaced the previous one");
  fs.writeFileSync(profile,original);
  fs.renameSync(profile,profile+".bak");
  fs.symlinkSync(profile+".bak",profile);
  assert.throws(packageKit,/symlink/);
  assert.ok(fs.readFileSync(archive).equals(bytes));
  assert.ok(!fs.existsSync(path.join(home,".gemini")), "Verifier used its caller's home");

  const extra="scratch.json";
  fs.writeFileSync(path.join(cwd,extra),"not distributable");
  run("zip",["-q",archive,extra]);
  assert.throws(()=>run("/bin/bash",["scripts/verify-membership.sh",archive]),/Unexpected ZIP contents/);
});

const wrapper="Library/Application Support/Antigravity/bin/agy-node";
const hostNode=path.join(os.homedir(),wrapper);
test("Mac release serves its tools and UI using only Antigravity's Node runtime", {
  skip:process.platform!=="darwin" || !fs.existsSync(hostNode)
},t=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"cf-bundled-"));
  t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
  const home=path.join(tmp,"empty home");
  fs.mkdirSync(path.dirname(path.join(home,wrapper)),{recursive:true});
  fs.symlinkSync(hostNode,path.join(home,wrapper));
  const env={HOME:home,TMPDIR:tmp,PATH:"/usr/bin:/bin:/usr/sbin:/sbin",CRAFT_FLOW_REQUIRE_BUNDLED_NODE:"1"};
  assert.equal(spawnSync("node",["--version"],{env,cwd:tmp}).error?.code,"ENOENT");
  const result=spawnSync("/bin/bash",["scripts/package-membership.sh",path.join(tmp,"kit")],{
    cwd:root,env,encoding:"utf8",timeout:60_000
  });
  assert.equal(result.status,0,result.stderr);
  assert.match(result.stderr,/Antigravity bundled Node .* passed with no node on PATH/);
  assert.match(result.stderr,/isolated install and startup/);
  assert.ok(!fs.existsSync(path.join(home,".gemini")));
});

test("Stable release rejects mismatched preview channel and preserves destination", {skip:!supported},t=>{
  const dest=fs.mkdtempSync(path.join(os.tmpdir(),"ggflow-release-"));
  t.after(()=>fs.rmSync(dest,{recursive:true,force:true}));
  const run=(...args)=>execFileSync(process.execPath,["scripts/package-release.mjs",...args],{
    cwd:root,encoding:"utf8",stdio:"pipe",timeout:60_000
  });
  assert.throws(()=>run("--preview",dest),/Choose the release channel/);
  assert.deepEqual(fs.readdirSync(dest),[]);
});
