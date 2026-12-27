import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { publisher } from "./publish.mjs";
import { trackPages, target } from "./pages.mjs";
import { noteStore } from "./notes.mjs";

const project = fileURLToPath(new URL("../../",import.meta.url));
const localHugo = join(project,".tools/hugo/hugo.exe");
const hugo = process.env.HUGO_BIN || (existsSync(localHugo) ? localHugo : "hugo");

test("publish only the requested note to an isolated bare Git repository",async t=>{
  const base = mkdtempSync(join(tmpdir(),"note-remote-test-"));
  t.after(()=>rmSync(base,{recursive:true,force:true}));
  const root = join(base,"work"), remote = join(base,"test.git");
  for (const name of [".github/workflows/pages.yml",".gitignore","README.md","blog.cmd","hugo.toml",
    "archetypes","assets","layouts","static","data","docs","scripts","content/_index.md","content/posts/_index.md",
    "content/about.md","content/archives.md","content/categories/_index.md","content/topics/_index.md","content/tags/_index.md"]) {
    cpSync(join(project,name),join(root,name),{recursive:true});
  }
  const git = (...args)=>execFileSync("git",args,{cwd:root,windowsHide:true,encoding:"utf8"}).trim();
  git("init","--bare","-b","main",remote);
  git("init","-b","main");
  git("remote","add","origin",remote);
  git("config","user.email","tests@example.invalid");
  git("config","user.name","Test");
  const store = noteStore(join(root,"content/posts"));
  const data = {slug:"note-one",title:"发布测试",draft:false,body:"一篇测试笔记",categories:["测试"],tags:[],topics:[],topicOrder:""};
  const one = store.save(data);
  store.save({...data,slug:"private",draft:true});
  store.save({...data,slug:"second",title:"另一篇"});
  writeFileSync(join(root,".env"),"PRIVATE=yes");
  const attempts = [];
  const publish = publisher(root,hugo,{remote,pages:async (commit,pushed)=>{
    attempts.push(pushed);
    assert.equal(git("--git-dir="+remote,"rev-parse","main"),commit);
    return {state:"online"};
  }});
  const result = await publish(one);
  assert.equal(result.url,target.site+"posts/note-one/");
  const files = git("--git-dir="+remote,"ls-tree","-r","--name-only","main").split("\n");
  assert.ok(files.includes("content/posts/note-one/index.md"));
  assert.ok(files.includes(".github/workflows/pages.yml"));
  assert.ok(!files.some(p=>/private|second|\.env|^public\/|^\.tools\/|^assets\/tikz\//.test(p)));
  assert.equal((await publish(one)).commit,result.commit);
  const edited = store.save({...one,body:"新版本"});
  await assert.rejects(publish(one),{status:409});
  git("add",".env");
  await assert.rejects(publish(edited),/暂存区/);
  assert.equal(git("diff","--cached","--name-only"),".env");
  git("restore","--staged",".env");
  const updated = await publish(edited);
  assert.notEqual(updated.commit,result.commit);
  assert.deepEqual(attempts,[true,false,true]);
  assert.equal(git("--git-dir="+remote,"rev-list","--count","main"),"2");
  assert.match(git("--git-dir="+remote,"show","main:content/posts/note-one/index.md"),/新版本/);
  const broken = store.save({...edited,body:"![配图](missing.webp)"});
  await assert.rejects(publish(broken),/图片没有进入/);
  assert.equal(git("diff","--cached","--name-only"),"");
  assert.equal(git("rev-parse","HEAD"),updated.commit);
  const retry = store.save({...broken,body:"推送重试"});
  git("config","remote.origin.receivepack","git-receive-pack-missing");
  await assert.rejects(publish(retry),/推送未成功/);
  const local = git("rev-parse","HEAD");
  git("config","--unset","remote.origin.receivepack");
  assert.equal((await publish(retry)).commit,local);
  git("--git-dir="+remote,"update-ref","refs/heads/main",result.commit);
  await assert.rejects(publish(retry),/历史不一致/);
});

test("Pages activation and tracking only report success for the pushed SHA",async ()=>{
  const calls = [];
  const responses = [
    {status:404,data:{}}, {ok:true},
    {ok:true,data:{workflow_runs:[{head_sha:"other",status:"completed",conclusion:"success"}]}},
    {ok:true,data:{workflow_runs:[{head_sha:"abc",id:4,status:"in_progress"}]}},
    {ok:true,data:{workflow_runs:[{head_sha:"abc",id:4,status:"completed",conclusion:"success"}]}}
  ];
  const result = await trackPages("abc",true,()=>{},async (...args)=>{
    calls.push(args);
    return responses.shift();
  },async()=>{});
  assert.deepEqual(calls[1],["/pages","POST",{build_type:"workflow"}]);
  assert.equal(result.state,"online");
  assert.equal(calls.length,5);
  const denied = await trackPages("abc",true,()=>{},async()=>({ok:false,status:404,data:{}}));
  assert.equal(denied.state,"attention");
  assert.equal(denied.settings,true);
});
