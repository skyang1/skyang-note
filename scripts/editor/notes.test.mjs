import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { noteStore } from "./notes.mjs";
import { startEditor } from "./server.mjs";

function fixture(t) {
  const project = mkdtempSync(join(tmpdir(),"local-notes-test-"));
  t.after(()=>rmSync(project,{recursive:true,force:true}));
  const root = join(project,"content/posts");
  mkdirSync(root,{recursive:true});
  return {project,root,db:noteStore(root)};
}
const example = {
  title:"笔记 #1: 计算",slug:"笔记-1",draft:true,body:"## 正文\n\n$x^2$\n",categories:["数学"],
  tags:["代数","LaTeX"],topics:[],topicOrder:""
};

test("a new note owns one folder and keeps it when retitled",t=>{
  const {root,db} = fixture(t);
  const first = db.save(example);
  assert.equal(first.id,"笔记-1/index.md");
  assert.equal(first.draft,true);
  assert.equal(first.title,example.title);
  assert.match(first.date,/T.*\+08:00$/);
  assert.throws(()=>db.save(example),{status:409});
  const second = db.save({...first, title:"修改", draft:false});
  assert.equal(second.date,first.date);
  assert.equal(second.id,first.id);
  assert.deepEqual(readdirSync(root),["笔记-1"]);
  assert.throws(()=>db.save({...first,body:"旧窗口"}),{status:409});
  assert.equal(db.get(first.id).body,example.body);
});

test("keep existing single-file YAML, extra fields and comments", t=>{
  const {root,db} = fixture(t);
  const file = join(root,"test.md");
  const header = "---\ntitle: 原题\ndate: 2020-01-01\ntopics: [原系列]\ntopicOrder: 4\ndescription: 描述 # 注释\n---\n\n";
  writeFileSync(file,header+"旧正文");
  writeFileSync(join(root,"_index.md"),"section");
  assert.equal(db.index().length,1);
  const note = db.get("test.md");
  const saved = db.save({...note,body:"新正文"});
  assert.equal(readFileSync(file,"utf8"),header+"新正文");
  db.save({...saved,title:"题目修改",tags:["读书"]});
  assert.match(readFileSync(file,"utf8"),/description: 描述 # 注释/);
  assert.equal(db.get(note.id).topicOrder,"4");
  assert.equal(db.get(note.id).draft,false);
});

test("reject invalid filenames and attachments without writing partial notes", t=>{
  const {root,db} = fixture(t);
  for (const slug of ["../hello","a/b","a\\b","NUL",".hidden","",":"]) {
    assert.throws(()=>db.save({...example,slug}),{status:400});
  }
  assert.throws(()=>db.get("../hello.md"),{status:404});
  assert.throws(()=>db.save({...example,images:[{name:"file.md",data:"bad"}]}),{status:400});
  assert.deepEqual(readdirSync(root),[]);
});

test("trash and restore a complete note bundle, including images, across restarts", t=>{
  const {root,db} = fixture(t);
  const note = db.save(example);
  const folder = join(root,example.slug);
  mkdirSync(join(folder,"images"));
  const image = join(folder,"images","chart.svg");
  writeFileSync(image,"<svg/>");
  const item = db.remove(note);
  assert.equal(existsSync(folder),false);
  assert.deepEqual(db.index(),[]);
  const reopened = noteStore(root);
  assert.equal(reopened.trash()[0].key,item.key);
  assert.deepEqual(reopened.restore(item.key),note);
  assert.equal(readFileSync(image,"utf8"),"<svg/>");
  assert.deepEqual(db.trash(),[]);
  assert.throws(()=>db.restore(item.key),{status:404});
});

test("remove only the requested Markdown file in a shared folder", t=>{
  const {root,db} = fixture(t);
  const note = db.save(example);
  const folder = join(root,example.slug);
  const other = example.slug+"/other.md";
  writeFileSync(join(root,other),"---\ntitle: 另一篇\n---\n");
  writeFileSync(join(folder,"shared.png"),"shared");
  const first = db.remove(note);
  assert.equal(db.index()[0].id,other);
  const second = db.remove(db.get(other));
  assert.equal(readFileSync(join(folder,"shared.png"),"utf8"),"shared");
  assert.equal(db.restore(first.key).version,note.version);
  assert.equal(db.restore(second.key).id,other);
});

test("refuse stale deletes, arbitrary paths, and restore collisions", t=>{
  const {root,db} = fixture(t);
  const note = db.save(example);
  const changed = db.save({...note,body:"新版"});
  assert.throws(()=>db.remove(note),{status:409});
  assert.throws(()=>db.remove({id:note.id}),{status:409});
  assert.throws(()=>db.remove({...note,id:"../other.md"}),{status:404});
  assert.throws(()=>db.restore("../other"),{status:404});
  const item = db.remove(changed);
  const replacement = db.save({...example,body:"同名笔记"});
  assert.throws(()=>db.restore(item.key),{status:409});
  assert.equal(db.get(note.id).version,replacement.version);
  assert.equal(db.trash().length,1);
  assert.equal(readdirSync(root).length,1);
});

test("restore refuses a replacement symbolic link at a parent directory", t=>{
  const {root,project,db} = fixture(t);
  const sub = join(root,"sub");
  mkdirSync(sub);
  writeFileSync(join(sub,"test.md"),"---\ntitle: 测试\n---\n");
  const item = db.remove(db.get("sub/test.md"));
  rmdirSync(sub);
  const outside = join(project,"outside");
  mkdirSync(outside);
  symlinkSync(outside,sub,"junction");
  assert.throws(()=>db.restore(item.key),{status:409});
  assert.equal(existsSync(join(outside,"test.md")),false);
});

test("local API requires same-origin JSON requests",async t=>{
  const {project,root} = fixture(t);
  const server = await startEditor(project,"hugo",0);
  t.after(()=>server.close());
  const origin = "http://127.0.0.1:"+server.address().port;
  const send = (headers)=>fetch(origin+"/api/save",{
    method:"POST",headers:{"Content-Type":"application/json","X-Note-Editor":"1",...headers},
    body:JSON.stringify(example)
  });
  assert.equal((await send({})).status,403);
  assert.equal((await send({origin:"https://example.org"})).status,403);
  assert.equal((await send({origin,"X-Note-Editor":"0"})).status,403);
  assert.deepEqual(readdirSync(root),[]);
  assert.equal((await send({origin})).status,200);
  assert.equal(readdirSync(root).length,1);
});

test("local delete and restore refresh the preview and wait for publishing to finish",async t=>{
  const {project,db} = fixture(t);
  const note = db.save({...example,draft:false});
  const publishing = Promise.withResolvers();
  let refreshed = 0;
  const server = await startEditor(project,"hugo",0,()=>refreshed++,()=>publishing.promise);
  t.after(()=>server.close());
  const origin = "http://127.0.0.1:"+server.address().port;
  const send = (route,data,from=origin)=>fetch(origin+"/api/"+route,{
    method:"POST",headers:{origin:from,"Content-Type":"application/json","X-Note-Editor":"1"},
    body:JSON.stringify(data)
  });
  assert.equal((await send("delete",note,"https://example.org")).status,403);
  assert.equal((await send("publish",note)).status,202);
  assert.equal((await send("delete",note)).status,409);
  assert.deepEqual(db.get(note.id),note);
  assert.equal(refreshed,0);
  publishing.resolve({state:"online"});
  const {key} = await (await send("delete",note)).json();
  assert.equal((await (await send("trash",{})).json())[0].key,key);
  assert.deepEqual(db.index(),[]);
  assert.equal((await send("restore",{key},"https://example.org")).status,403);
  assert.deepEqual(await (await send("restore",{key})).json(),note);
  assert.deepEqual(db.trash(),[]);
  assert.equal(refreshed,2);
});

test("only an explicit withdrawal of the confirmed version can run the remote operation",async t=>{
  const {project,db} = fixture(t);
  const note = db.save(example);
  const commit = "b".repeat(40);
  const calls = [];
  const publish = async request=>{
    calls.push(request);
    return {state:"attention",message:"测试"};
  };
  publish.deletionStatus = async ()=>({published:true,commit});
  const server = await startEditor(project,"hugo",0,()=>{},publish);
  t.after(()=>server.close());
  const origin = "http://127.0.0.1:"+server.address().port;
  const send = (route,data,from=origin)=>fetch(origin+"/api/"+route,{
    method:"POST",headers:{origin:from,"Content-Type":"application/json","X-Note-Editor":"1"},
    body:JSON.stringify(data)
  });
  const confirmed = {...note,commit};
  assert.deepEqual(await (await send("delete-status",note)).json(),{published:true,commit});
  assert.equal((await send("withdraw",confirmed,"https://example.org")).status,403);
  assert.equal((await send("withdraw",note)).status,400);
  assert.equal((await send("withdraw",{...confirmed,version:"stale"})).status,409);
  const local = await (await send("delete",confirmed)).json();
  assert.deepEqual(db.restore(local.key),note);
  assert.deepEqual(calls,[]);
  assert.equal((await send("withdraw",confirmed)).status,202);
  assert.deepEqual(calls,[{id:note.id,version:note.version,withdrawFrom:commit}]);
});
