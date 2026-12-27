"use strict";
const $ = id => document.getElementById(id);
const all = sel => [...document.querySelectorAll(sel)];
const blog = "http://127.0.0.1:1313/";
const narrow = matchMedia("(max-width:640px)");
const fields = ["title","categories","tags","topics","topicOrder","slug","body"];
const pending = new Map();
let notes = [], current = null, dirty = false, saving = false, loading = false;
let filter = "all", timer, sequence = 0, editNumber = 0;
let desktopMode = "both", phoneMode = "write";
let libraryLoad;
let publishing = false, pollTimer;
const preview = $("rendered");
const body = $("body");

function error(message = "") {
  $("error").textContent = message;
  $("error").hidden = !message;
}
async function api(action,data = {}) {
  let response;
  try {
    response = await fetch("/api/"+action,{
      method:"POST",headers:{"Content-Type":"application/json","X-Note-Editor":"1"},
      body:JSON.stringify(data)
    });
  } catch {
    throw new Error("本地服务连接中断。请保留这个页面，重新启动 blog.cmd 后再试。");
  }
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "请求失败。");
  return result;
}
function generatedSlug() {
  return $("title").value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu,"-")
    .slice(0,64).replace(/^-+|-+$/g,"");
}
function slug() { return $("slug").value.trim() || generatedSlug(); }
function postUrl() {
  const path = current?.id || (slug() || "untitled") + "/index.md";
  return blog+"posts/"+path.replace(/(?:\/index)?\.md$/i,"").toLowerCase().split("/").map(encodeURIComponent).join("/")+"/";
}
function updateHead() {
  const title = $("title").value.trim();
  const path = current?.id || (slug() || "笔记目录") + "/index.md";
  $("previewTitle").textContent = title;
  $("slug").placeholder = generatedSlug() || "根据标题生成";
  $("path").textContent = "content/posts/" + path;
  $("path").title = $("path").textContent;
  $("read").hidden = !current;
  $("read").href = postUrl();
  $("status").textContent = saving ? "保存中…" : dirty ? "未保存" : current ? "已保存" : "新笔记";
  $("status").classList.toggle("dirty",dirty && !saving);
  $("saveNote").disabled = loading || saving;
  $("publishNote").disabled = loading || saving || publishing;
  $("publishNote").querySelector("span").textContent = publishing ? "发布中…" : "一键发布";
  document.title = (dirty ? "• " : "") + (title || "写笔记") + " · 云间笔记";
}
function showLibrary(open) {
  $("library").classList.toggle("open",open);
  $("shade").hidden = !open;
  $("toggle").setAttribute("aria-expanded",String(open));
}
function settings(show) {
  $("settings").setAttribute("aria-expanded",String(show));
  $("options").hidden = !show;
}
function setMode(mode) {
  $("panes").dataset.mode = mode;
  for (const el of all("[data-mode]:is(button)")) el.setAttribute("aria-pressed",String(el.dataset.mode === mode));
  if (narrow.matches) phoneMode = mode;
  else desktopMode = mode;
}
function autoMode() { setMode(narrow.matches ? phoneMode : desktopMode); }
narrow.addEventListener("change",autoMode);
autoMode();
for (const button of all("#modes button")) button.onclick = () => setMode(button.dataset.mode);
$("settings").onclick = () => settings($("options").hidden);
$("toggle").onclick = () => showLibrary(true);
$("hide").onclick = $("shade").onclick = () => showLibrary(false);
matchMedia("(max-width:1100px)").addEventListener("change",()=>showLibrary(false));

function drawList() {
  const query = $("searchNotes").value.trim().toLowerCase();
  const list = $("noteList");
  list.replaceChildren();
  for (const b of all(".filters button")) {
    b.setAttribute("aria-pressed",String(b.dataset.filter === filter));
    b.querySelector("span").textContent = b.dataset.filter === "all" ? notes.length : notes.filter(n=>n.draft).length;
  }
  for (const note of notes) {
    if (filter === "draft" && !note.draft) continue;
    if (![note.title,note.id,...note.categories,...note.tags].join(" ").toLowerCase().includes(query)) continue;
    const b = document.createElement("button");
    const title = document.createElement("strong"), meta = document.createElement("small");
    title.textContent = note.title || note.id;
    meta.textContent = note.invalid ? "请检查 YAML 文件头" :
      [note.draft && "草稿",note.categories[0],note.date.slice(0,10)].filter(Boolean).join("  ·  ");
    b.title = note.id;
    if (note.id === current?.id) b.setAttribute("aria-current","true");
    b.append(title,meta);
    b.onclick = () => load(note.id);
    list.append(b);
  }
  if (!list.children.length) {
    const hint = document.createElement("p");
    hint.textContent = query ? "没有匹配的笔记" : "暂无笔记";
    list.append(hint);
  }
}
async function refresh() {
  notes = await api("list");
  for (const [name,id] of [["categories","categoryList"],["topics","topicList"]]) {
    const values = new Set(notes.flatMap(n=>n[name]));
    $(id).replaceChildren(...Array.from(values,x=>new Option(x,x)));
  }
  drawList();
}
$("searchNotes").oninput = drawList;
for (const b of all(".filters button")) b.onclick = () => {filter=b.dataset.filter;drawList();};

function updateLocation() {
  const id = current?.id;
  history.replaceState(null,"",id ? "/?file="+encodeURIComponent(id) : "/");
  $("slug").disabled = !!id;
  $("slug").value = id ? id.replace(/(?:\/index)?\.md$/i,"") : "";
  $("image").disabled = !!id && !id.endsWith("/index.md");
  $("image").title = $("image").disabled ? "单文件笔记可使用 Markdown 图片链接" : "插入图片，也可直接粘贴";
}
function release(name) {
  URL.revokeObjectURL(pending.get(name).url);
  pending.delete(name);
}
async function load(id) {
  if (loading || saving) return;
  if (dirty && !confirm("还有未保存的修改。确定放弃这些修改吗？")) return;
  loading = true;
  error();
  $("saveNote").disabled = true;
  try {
    const note = id ? await api("open",{id}) : null;
    current = note;
    for (const key of fields) {
      const value = note?.[key] ?? (key === "categories" ? "随笔" : "");
      $(key).value = Array.isArray(value) ? value.join("，") : value;
    }
    $("draft").checked = note?.draft ?? true;
    for (const name of pending.keys()) release(name);
    updateLocation();
    showLibrary(false);
    settings(false);
    dirty = false;
    drawList();
    if (narrow.matches) setMode("write");
    body.scrollTop = $("preview").scrollTop = 0;
    preview.replaceChildren();
    schedule(0);
    if (!note) $("title").focus();
  } catch (e) { error(e.message); }
  finally { loading=false;updateHead(); }
}
for (const button of all(".new")) button.onclick = () => load(null);

function edited() {
  editNumber++;
  dirty = true;
  error();
  updateHead();
}
for (const id of [...fields,"draft"]) $(id).addEventListener("input",()=>{
  edited();
  if (id === "body") schedule();
});
window.addEventListener("beforeunload", e=>{
  if (dirty || saving) { e.preventDefault(); e.returnValue = ""; }
});

function schedule(delay = 220) {
  const run = ++sequence;
  clearTimeout(timer);
  $("count").textContent = body.value.replace(/\s/g,"").length.toLocaleString() + " 字符";
  $("renderState").textContent = "";
  if (!body.value.trim()) { preview.replaceChildren(); return; }
  timer = setTimeout(()=>render(run),delay);
}
function followWriting() {
  const output = $("preview");
  const range = body.scrollHeight - body.clientHeight;
  if (range > 0 && $("panes").dataset.mode === "both") {
    output.scrollTop = body.scrollTop / range * (output.scrollHeight - output.clientHeight);
  }
}
body.addEventListener("scroll",followWriting,{passive:true});
function loadMermaid() {
  if (!libraryLoad) libraryLoad = new Promise((resolve,reject)=>{
    const script = document.createElement("script");
    script.src = "/mermaid.min.js";
    script.onload = () => {
      window.mermaid.initialize({startOnLoad:false,securityLevel:"strict",suppressErrorRendering:true,
        flowchart:{htmlLabels:false,useMaxWidth:true,rankSpacing:36,nodeSpacing:28},
        theme:"base",themeVariables:{primaryColor:"#eaf2ff",primaryTextColor:"#183c73",
          primaryBorderColor:"#5788d6",lineColor:"#55769e",edgeLabelBackground:"#ffffff"}});
      resolve(window.mermaid);
    };
    script.onerror = reject;
    document.head.append(script);
  });
  return libraryLoad;
}

async function showTikz(el,attempt = 0) {
  if (!el.isConnected) return;
  const img = new Image();
  img.alt = "TikZ 图";
  img.onload = () => el.replaceChildren(img);
  img.onerror = () => {
    if (current && !dirty && attempt < 6) setTimeout(()=>showTikz(el,attempt+1),2000);
    else el.textContent = dirty || !current ? "保存后自动编译 TikZ 图" : "TikZ 图尚未生成，请检查预览终端。";
  };
  img.src = "/tikz/"+el.dataset.tikz+".svg";
}
async function render(run) {
  $("renderState").textContent = "渲染中…";
  try {
    const {html} = await api("preview",{body:body.value});
    if (run !== sequence) return;
    const fragment = document.createElement("template");
    fragment.innerHTML = html;
    for (const img of fragment.content.querySelectorAll("img")) {
      const path = img.getAttribute("src");
      img.src = pending.get(path)?.url || new URL(path,postUrl()).href;
    }
    for (const a of fragment.content.querySelectorAll("a")) {
      a.href = new URL(a.getAttribute("href"),postUrl()).href;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
    }
    const scroll = $("preview").scrollTop;
    preview.replaceChildren(fragment.content);
    $("preview").scrollTop = scroll;
    if (document.activeElement === body) followWriting();
    $("renderState").textContent = "";
    for (const el of preview.querySelectorAll("[data-tikz]")) showTikz(el);
    let i = 0;
    for (const figure of preview.querySelectorAll('[data-kind="mermaid"]')) {
      if (run !== sequence) return;
      const chart = figure.querySelector(".chart");
      try {
        const lib = await loadMermaid();
        if (run !== sequence) return;
        const {svg} = await lib.render("flow-"+run+"-"+i++,figure.querySelector(".figure-copy").dataset.source);
        chart.innerHTML = svg;
      } catch (err) {
        chart.textContent = "请检查 Mermaid 语法";
        console.warn("Mermaid",err.message);
      }
    }
  } catch (e) {
    if (run === sequence) $("renderState").textContent = e.message;
  }
}

function values(name) {
  const value = $(name).value;
  if (current && current[name].join("，") === value) return current[name];
  return value.split(/[,，、]/).map(s=>s.trim()).filter(Boolean);
}
async function save(forPublication = false) {
  if (saving || loading) return;
  if (!$("title").value.trim()) { error("请先填写标题。");$("title").focus();return; }
  if (!current && !slug()) { settings(true);error("请填写目录名。");$("slug").focus();return; }
  const savingNumber = editNumber;
  const images = Array.from(pending.values()).filter(img=>!img.saved && body.value.includes(img.name)).map(({name,data})=>({name,data}));
  saving = true;
  updateHead();
  error();
  try {
    current = await api("save",{
      id:current?.id, version:current?.version, slug:slug(), title:$("title").value.trim(),
      categories:values("categories"),tags:values("tags"),topics:values("topics"),
      topicOrder:$("topicOrder").value,draft:forPublication ? false : $("draft").checked,body:body.value,images
    });
    dirty = editNumber !== savingNumber;
    if (forPublication && !dirty) $("draft").checked = false;
    updateLocation();
    if (!dirty) for (const name of pending.keys()) if (!body.value.includes(name)) release(name);
    // Keep the local blob URL until Hugo has published the attachment.
    for (const img of images) {
      const attachment = pending.get(img.name);
      attachment.saved = true;
      delete attachment.data;
    }
    await refresh();
    if (body.value.includes("tikz")) schedule(500);
    if (!dirty) return current;
    if (forPublication) error("保存期间内容有变动，请再次点击发布。");
  } catch (e) {
    error(e.message);
    if (!current) settings(true);
  } finally {
    saving = false;
    updateHead();
  }
}
$("saveNote").onclick = () => save();

function showPublish(job) {
  clearTimeout(pollTimer);
  publishing = job.state === "working";
  updateHead();
  $("publishState").hidden = job.state === "idle";
  if (job.state === "idle") return;
  $("publishState").dataset.state = job.state;
  $("publishText").textContent = "《"+job.title+"》"+job.message;
  $("actionsLink").hidden = !job.commit;
  $("actionsLink").href = job.runUrl || job.actions;
  $("pagesLink").hidden = !job.settings && job.state !== "online";
  $("pagesLink").href = job.settings ? job.settingsUrl : job.url || job.actions;
  $("pagesLink").textContent = job.settings ? "设置 Pages" : "查看线上文章";
  $("dismissPublish").hidden = publishing;
  if (publishing) pollTimer = setTimeout(()=>pollPublish(false),1600);
}
async function pollPublish(initial) {
  try {
    const job = await api("publish-status");
    if (!initial || (job.state === "working" && !publishing)) showPublish(job);
  } catch (e) {
    if (!initial) {
      $("publishText").textContent = "暂时无法获取发布结果，正在重新连接…";
      pollTimer = setTimeout(()=>pollPublish(false),4000);
    }
  }
}
$("dismissPublish").onclick = () => { $("publishState").hidden = true; };
$("publishNote").onclick = async () => {
  if (publishing || saving || loading) return;
  publishing = true;
  $("publishState").hidden = true;
  try {
    const saved = await save(true);
    if (!saved) { publishing = false; return; }
    showPublish(await api("publish",{id:saved.id,version:saved.version}));
  } catch (e) {
    publishing = false;
    error(e.message);
  } finally { updateHead(); }
};
pollPublish(true);
function insert(before,after = "",placeholder = "") {
  if ($("panes").dataset.mode === "preview") setMode(narrow.matches ? "write" : "both");
  body.focus();
  const start = body.selectionStart;
  const selected = body.value.slice(start,body.selectionEnd) || placeholder;
  const content = before + selected + after;
  if (!document.execCommand("insertText",false,content)) {
    body.setRangeText(content,start,body.selectionEnd,"end");
    body.dispatchEvent(new Event("input"));
  }
  if (after) body.setSelectionRange(start+before.length,start+before.length+selected.length);
}
const formats = {
  heading:["## ","","标题"], bold:["**","**","加粗文字"],italic:["*","*","斜体文字"],
  quote:["> ","","引用"],code:["\x60\x60\x60\n","\n\x60\x60\x60\n","代码"],math:["$","$","x^2"]
};
for (const b of all("[data-insert]")) b.onclick = () => insert(...formats[b.dataset.insert]);
document.addEventListener("keydown",e=>{
  if (e.key === "Escape") showLibrary(false);
  if (e.isComposing || !(e.ctrlKey || e.metaKey)) return;
  const key = e.key.toLowerCase();
  if (key==="s") { e.preventDefault();save(); }
  if (e.target===body && ["b","i"].includes(key)) {
    e.preventDefault();insert(...formats[key==="b"?"bold":"italic"]);
  }
});
function attach(file) {
  const ext = {"image/jpeg":"jpg","image/png":"png","image/webp":"webp","image/gif":"gif"}[file.type];
  if ($("image").disabled) return error("单文件笔记请使用 Markdown 图片链接。");
  if (!ext || file.size > 8*1024*1024) return error("请使用 8 MB 以内的 PNG、JPEG、WebP 或 GIF 图片。");
  const id = current?.id;
  const name = "img-"+crypto.randomUUID()+"."+ext;
  const reader = new FileReader();
  reader.onload = () => {
    if (current?.id !== id) return;
    pending.set(name,{name,data:reader.result.split(",")[1],url:URL.createObjectURL(file)});
    insert("\n\n![" + file.name.replace(/[\[\]\r\n]/g,"") + "]("+name+")\n\n");
  };
  reader.onerror = () => error("读取图片失败。");
  reader.readAsDataURL(file);
}
$("image").onclick = () => $("pick").click();
$("pick").onchange = e => {
  if (e.target.files[0]) attach(e.target.files[0]);
  e.target.value = "";
};
body.onpaste = e=>{
  const image = Array.from(e.clipboardData.files).find(f=>f.type.startsWith("image/"));
  if (image) { e.preventDefault(); attach(image); }
};

load(new URLSearchParams(location.search).get("file"));
refresh().catch(e=>error(e.message));
