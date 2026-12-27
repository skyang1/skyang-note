import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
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
