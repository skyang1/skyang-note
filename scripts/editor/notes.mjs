import { createHash, randomUUID } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import YAML from "./vendor/yaml.cjs";

export function check(condition, message, status = 400) {
  if (!condition) throw Object.assign(new Error(message), {status});
}

function text(value, limit) {
  check(typeof value === "string" && value.length <= limit && !/[\r\n\0]/.test(value), "请检查笔记信息的长度和格式。");
  return value.trim();
}
function list(value) {
  check(Array.isArray(value) && value.length <= 40, "请检查分类、标签和系列。");
  return [...new Set(value.map(v => text(v, 100)).filter(Boolean))];
}
function dateNow() {
  return new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 19) + "+08:00";
}
export function parse(raw) {
  const match = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)^---[ \t]*(?:\r?\n|$)(?:\r?\n)?/m.exec(raw);
  check(match?.index === 0, "这篇笔记没有 YAML 文件头，请用文本编辑器检查。", 422);
  const doc = YAML.parseDocument(match[1], {schema:"core"});
  check(!doc.errors.length && YAML.isMap(doc.contents), "文件头的 YAML 格式有误，请先检查原文件。", 422);
  const fields = doc.toJS({maxAliasCount: 20});
  const values = v => v == null ? [] : (Array.isArray(v) ? v : [v]).map(String);
  return {
    doc, prefix:match[0], body:raw.slice(match[0].length).replaceAll("\r\n","\n"),
    version:createHash("sha256").update(raw).digest("hex"),
    meta:{
      title:String(fields.title ?? ""), date:String(fields.date ?? ""), draft:fields.draft === true,
      categories:values(fields.categories), tags:values(fields.tags), topics:values(fields.topics),
      topicOrder:String(fields.topicOrder ?? "")
    }
  };
}

function serialize(previous, input) {
  const doc = previous?.doc || new YAML.Document({});
  const title = text(input.title, 250);
  check(title, "请先填写标题。");
  check(typeof input.draft === "boolean" && typeof input.body === "string" && input.body.length <= 1500000, "请检查正文和草稿状态，正文上限为 150 万字符。");
  const fields = { title, ...(!previous && {date:dateNow()}), draft:input.draft,
    categories:list(input.categories), tags:list(input.tags), topics:list(input.topics),
    topicOrder:text(input.topicOrder, 8) };
  check(!fields.topicOrder || /^\d+$/.test(fields.topicOrder), "系列序号应为非负整数。");
  let changed = false;
  for (const [key,value] of Object.entries(fields)) {
    if (JSON.stringify(value) === JSON.stringify(previous?.meta[key])) continue;
    if ((key === "topicOrder" && !value) || (key === "topics" && !value.length)) {
      doc.delete(key);
    } else {
      const node = doc.createNode(key === "topicOrder" ? Number(value) : value);
      if (Array.isArray(value)) node.flow = true;
      doc.set(key,node);
    }
    changed = true;
  }
  const header = changed ? "---\n" + doc.toString({lineWidth:0}) + "---\n\n" : previous.prefix;
  return header + input.body.replaceAll("\r\n","\n");
}

function attachment(image) {
  check(image && /^img-[a-f0-9-]{36}\.(png|jpg|webp|gif)$/.test(image.name) && typeof image.data === "string", "附件文件名有误。");
  const bytes = Buffer.from(image.data,"base64");
  const type = image.name.split(".").pop();
  const signatures = {png:"89504e470d0a1a0a", jpg:"ffd8ff", gif:"47494638", webp:"52494646"};
  check(bytes.length <= 8 * 1024 * 1024 && bytes.subarray(0,8).toString("hex").startsWith(signatures[type])
    && (type !== "webp" || bytes.toString("ascii",8,12) === "WEBP"), "文件须为 8 MB 以内的 PNG、JPEG、WebP 或 GIF 图片。");
  return {name:image.name,bytes};
}

export function noteStore(root) {
  const trashRoot = join(root,"..","..",".note-trash");
  // Existing files are selected from disk. A browser never supplies an absolute write path.
  function files(base = root) {
    check(lstatSync(base).isDirectory(), "笔记目录不可用。");
    const found = new Map();
    function walk(dir, prefix) {
      for (const item of readdirSync(dir, {withFileTypes:true})) {
        if (item.isSymbolicLink() || item.name.startsWith(".")) continue;
        const file = join(dir,item.name);
        if (item.isDirectory()) walk(file, prefix + item.name + "/");
        else if (item.isFile() && /\.md$/i.test(item.name) && !/^_index\.md$/i.test(item.name)) {
          found.set(prefix + item.name, file);
        }
      }
    }
    walk(base,"");
    return found;
  }
  function open(id) {
    const file = files().get(id);
    check(file, "找不到笔记，文件可能已被移走。", 404);
    return parse(readFileSync(file,"utf8"));
  }
  function get(id) {
    const {meta,body,version} = open(id);
    return {id, ...meta, body, version};
  }
  function index() {
    const notes = [];
    for (const [id,file] of files()) {
      try {
        const {meta} = parse(readFileSync(file,"utf8"));
        notes.push({id,...meta});
      } catch {
        notes.push({id,title:id,date:"",categories:[],tags:[],topics:[],invalid:true});
      }
    }
    return notes.sort((a,b) => b.date.localeCompare(a.date));
  }

  // A shared folder must stay in place. Only move a complete leaf bundle
  // when it contains no other Markdown, hidden entries or links.
  function standalone(dir, indexFile) {
    return readdirSync(dir,{withFileTypes:true}).every(item=>{
      if (item.name.startsWith(".") || item.isSymbolicLink()) return false;
      const path = join(dir,item.name);
      if (item.isDirectory()) return standalone(path,indexFile);
      return item.isFile() && (path === indexFile || !/\.md$/i.test(item.name));
    });
  }
  function trashEntries() {
    const entries = new Map();
    const stat = lstatSync(trashRoot,{throwIfNoEntry:false});
    if (!stat) return entries;
    check(stat.isDirectory(),"本地回收站目录不可用。");
    for (const item of readdirSync(trashRoot,{withFileTypes:true})) {
      const match = /^(\d{13})-(bundle|file)-[a-f0-9-]{36}$/.exec(item.name);
      if (!match || !item.isDirectory() || item.isSymbolicLink()) continue;
      entries.set(item.name,{key:item.name,deletedAt:Number(match[1]),bundle:match[2]==="bundle"});
    }
    return entries;
  }
  function archived(entry) {
    const dir = join(trashRoot,entry.key);
    const found = files(dir);
    check(found.size===1,"回收站中的笔记文件已变动，请检查备份目录。",409);
    const [[id,file]] = found;
    check(!entry.bundle || id.endsWith("/index.md"),"笔记目录不匹配。",409);
    const {meta} = parse(readFileSync(file,"utf8"));
    return {id,file,title:meta.title};
  }
  function trash() {
    const items = [];
    for (const entry of trashEntries().values()) {
      try {
        const {id,title} = archived(entry);
        items.push({...entry,id,title});
      } catch {
        items.push({...entry,invalid:true,title:"备份文件已变动，请检查 .note-trash 目录"});
      }
    }
    return items.sort((a,b)=>b.deletedAt-a.deletedAt);
  }
  function removeEmptyParents(dir) {
    while (dir.startsWith(trashRoot+sep)) {
      try { rmdirSync(dir); } catch { break; }
      dir = dirname(dir);
    }
  }
  function remove({id,version}) {
    const file = files().get(id);
    check(file,"找不到笔记，文件可能已被移走。",404);
    const note = parse(readFileSync(file,"utf8"));
    check(note.version===version,"笔记已在别处修改，请重新打开后再删除。",409);
    const bundle = id.endsWith("/index.md") && standalone(dirname(file),file);
    const key = Date.now()+"-"+(bundle ? "bundle" : "file")+"-"+randomUUID();
    const source = bundle ? dirname(file) : file;
    const destination = join(trashRoot,key,bundle ? dirname(id) : id);
    mkdirSync(trashRoot,{recursive:true});
    check(lstatSync(trashRoot).isDirectory(),"本地回收站目录不可用。");
    mkdirSync(dirname(destination),{recursive:true});
    try {
      renameSync(source,destination);
    } catch (err) {
      removeEmptyParents(dirname(destination));
      throw err;
    }
    return {key,id,title:note.meta.title};
  }
  function restore(key) {
    const entry = trashEntries().get(key);
    check(entry,"笔记已恢复或不在回收站中。",404);
    const {id,file} = archived(entry);
    const source = entry.bundle ? dirname(file) : file;
    const path = entry.bundle ? dirname(id) : id;
    const destination = join(root,path);
    let parent = root;
    check(lstatSync(parent).isDirectory(),"笔记目录不可用。");
    for (const part of path.split(/[\\/]/).slice(0,-1)) {
      parent = join(parent,part);
      const stat = lstatSync(parent,{throwIfNoEntry:false});
      if (!stat) mkdirSync(parent);
      else check(stat.isDirectory(),"原目录已变动，无法安全恢复。",409);
    }
    const slug = name => name.replace(/(?:\/index)?\.md$/i,"").toLowerCase();
    const collision = [...files().keys()].some(name=>slug(name)===slug(id));
    check(!collision && !lstatSync(destination,{throwIfNoEntry:false}),
      "原位置已有同名笔记或目录，请先移开同名内容再恢复。",409);
    renameSync(source,destination);
    removeEmptyParents(dirname(source));
    return get(id);
  }
  function save(input) {
    const existing = input.id ? open(input.id) : null;
    check(!existing || existing.version === input.version, "文件已在别处更改。请先保留当前内容，再重新打开笔记。", 409);
    let id = input.id;
    if (!existing) {
      check(lstatSync(root).isDirectory(), "笔记目录不可用。");
      const slug = text(input.slug,80);
      check(/^[\p{L}\p{N}][\p{L}\p{N}_-]*$/u.test(slug) &&
        !/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(slug), "目录名请以汉字、字母或数字开头，可使用短横线和下划线。");
      check(!existsSync(join(root,slug)) && !existsSync(join(root,slug+".md")), "目录名已存在。请换一个名称，或从列表打开原笔记。",409);
      id = slug + "/index.md";
    }
    const raw = serialize(existing,input);
    const file = join(root,id);
    const folder = dirname(file);
    const images = input.images ?? [];
    check(Array.isArray(images) && (!images.length || id.endsWith("/index.md")), "仅独立目录笔记支持上传配图。");
    const pending = images.map(attachment);
    const created = [];
    if (!existing) mkdirSync(folder);
    try {
      for (const {name,bytes} of pending) {
        const location = join(folder,name);
        writeFileSync(location,bytes,{flag:"wx"});
        created.push(location);
      }
      // Stage the whole file on the same volume so Hugo never reads half a note.
      const tmp = join(folder,".note-" + randomUUID() + ".tmp");
      writeFileSync(tmp,raw,{flag:"wx"});
      created.push(tmp);
      if (existing) check(open(id).version === input.version, "保存期间文件被修改，请重新打开。",409);
      renameSync(tmp,file);
    } catch (error) {
      for (const item of created) { try { unlinkSync(item); } catch {} }
      if (!existing) { try { rmdirSync(folder); } catch {} }
      throw error;
    }
    return get(id);
  }
  return {index,get,save,remove,trash,restore};
}
