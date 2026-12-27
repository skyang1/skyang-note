"use strict";
const $ = id => document.getElementById(id);
const all = sel => [...document.querySelectorAll(sel)];
const blog = "http://127.0.0.1:1313/";
const narrow = matchMedia("(max-width:640px)");
const fields = ["title","topicOrder","slug","body"];
const pending = new Map();
let notes = [], current = null, dirty = false, saving = false, loading = false;
let filter = "all", timer, sequence = 0, editNumber = 0;
let desktopMode = "both", phoneMode = "write";
let libraryLoad;
let publishing = false, pollTimer;
let moving = false, undoKey = null;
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
function hasChanges() {
  return dirty || pickers.some(picker=>picker.hasInput());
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
  const changed = hasChanges();
  $("status").textContent = saving ? "保存中…" : changed ? "未保存" : current ? "已保存" : "新笔记";
  $("status").classList.toggle("dirty",changed && !saving);
  const busy = loading || saving || moving;
  $("saveNote").disabled = busy;
  $("publishNote").disabled = busy || publishing;
  $("deleteNote").hidden = !current;
  $("deleteNote").disabled = busy || publishing;
  $("openTrash").disabled = busy || publishing;
  $("undoDelete").disabled = busy || publishing;
  $("publishNote").querySelector("span").textContent = publishing ? "发布中…" : "一键发布";
  document.title = (changed ? "• " : "") + (title || "写笔记") + " · 云间笔记";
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
function pickerIcon(name) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns,"svg");
  const use = document.createElementNS(ns,"use");
  svg.setAttribute("aria-hidden","true");
  use.setAttribute("href","#"+name);
  svg.append(use);
  return svg;
}

function createPicker(name, onChange) {
  const input = $(name);
  const field = input.closest(".picker");
  const list = $(input.getAttribute("aria-controls"));
  const multiple = list.hasAttribute("aria-multiselectable");
  const clear = field.querySelector(".picker-clear");
  const placeholder = input.placeholder;
  let selected = [], choices = [], active = -1;

  // Preserve existing arrays, including legacy notes with more than one series.
  const display = () => multiple ? "" : selected.join("，");
  const hasInput = () => input.value !== display();

  function renderValue() {
    input.value = display();
    if (clear) clear.hidden = !input.value;
    if (!multiple) return;
    const row = input.parentElement;
    for (const chip of row.querySelectorAll(".tag-chip")) chip.remove();
    for (const tag of selected) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "tag-chip";
      chip.setAttribute("aria-label","移除标签 "+tag);
      chip.title = tag;
      const text = document.createElement("span");
      text.textContent = tag;
      chip.append(text,pickerIcon("close"));
      chip.onclick = () => {
        const query = input.value;
        change(selected.filter(t=>t!==tag));
        input.value = query;
        input.focus();
        show();
      };
      input.before(chip);
    }
    input.placeholder = selected.length ? "添加标签" : placeholder;
    row.scrollTop = row.scrollHeight;
  }
  function change(next) {
    const changed = next.length !== selected.length || next.some((v,i)=>v!==selected[i]);
    selected = next;
    renderValue();
    if (changed) {
      onChange?.(next);
      edited();
    } else updateHead();
  }
  function add(parts) {
    const values = multiple ? [...selected] : [];
    for (const part of parts) {
      const value = part.trim();
      const key = value.toLowerCase();
      if (!key || values.some(x=>x.toLowerCase()===key)) continue;
      values.push(choices.find(x=>x.toLowerCase()===key) || value);
    }
    change(values);
  }
  function close() {
    list.hidden = true;
    active = -1;
    input.setAttribute("aria-expanded","false");
    input.removeAttribute("aria-activedescendant");
  }
  function finish() {
    if (hasInput()) add(input.value.split(/[,，、]/));
    close();
  }
  function choose(value) {
    if (multiple) {
      change(selected.includes(value) ? selected.filter(x=>x!==value) : [...selected,value]);
      show();
    } else {
      change([value]);
      close();
    }
  }
  function show() {
    const query = hasInput() ? input.value.trim() : "";
    const key = query.toLowerCase();
    const options = [...new Set([...choices,...selected])].filter(x=>x.toLowerCase().includes(key));
    if (key) {
      const prefix = value => value.toLowerCase().startsWith(key);
      options.sort((a,b)=>Number(prefix(b))-Number(prefix(a)));
    }
    const scroll = query || list.hidden ? 0 : list.scrollTop;
    active = -1;
    input.removeAttribute("aria-activedescendant");
    list.replaceChildren();
    function option(value, create) {
      const item = document.createElement("div");
      item.id = list.id+"-"+list.childElementCount;
      item.setAttribute("role","option");
      item.setAttribute("aria-selected",String(selected.includes(value)));
      if (create) {
        item.className = "create";
        item.append(pickerIcon("plus"),"新建「"+value+"」");
      } else {
        const mark = document.createElement("span");
        mark.className = "mark";
        mark.append(pickerIcon("check"));
        item.append(mark,value);
      }
      item.onclick = () => choose(value);
      list.append(item);
    }
    for (const value of options) option(value,false);
    if (query && !options.some(x=>x.toLowerCase()===key)) option(query,true);
    if (!list.childElementCount) {
      const hint = document.createElement("div");
      hint.className = "hint";
      hint.textContent = "输入名称，按回车新建";
      list.append(hint);
    }
    list.hidden = false;
    list.scrollTop = scroll;
    input.setAttribute("aria-expanded","true");
  }
  function search() {
    if (multiple && /[,，、]/.test(input.value)) {
      const parts = input.value.split(/[,，、]/);
      const tail = parts.pop();
      add(parts);
      input.value = tail;
    }
    if (clear) clear.hidden = !input.value;
    updateHead();
    show();
  }
  input.onfocus = () => {
    if (!multiple) input.select();
    show();
  };
  input.oninput = e => { if (!e.isComposing) search(); };
  input.oncompositionend = search;
  input.onblur = finish;
  input.onkeydown = e => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (list.hidden) show();
      const items = list.querySelectorAll('[role="option"]');
      if (!items.length) return;
      if (active >= 0) items[active].classList.remove("highlighted");
      active = e.key === "ArrowDown" ? (active+1)%items.length : active<=0 ? items.length-1 : active-1;
      items[active].classList.add("highlighted");
      input.setAttribute("aria-activedescendant",items[active].id);
      items[active].scrollIntoView({block:"nearest"});
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (active >= 0) list.children[active].click();
      else {
        finish();
        if (multiple) show();
      }
    } else if (e.key === "Escape") {
      e.stopPropagation();
      renderValue();
      updateHead();
      close();
    } else if (multiple && e.key === "Backspace" && !input.value && selected.length) {
      e.preventDefault();
      change(selected.slice(0,-1));
      show();
    }
  };
  // Let pointer selection finish before a blur can commit an incomplete query.
  field.onpointerdown = e => {
    if (e.target.closest("button,.choices")) e.preventDefault();
  };
  field.onclick = e => {
    if (e.target.closest(".choices,[role=option],.tag-chip")) return;
    if (e.target.closest(".picker-toggle") && !list.hidden) return finish();
    if (e.target.closest(".picker-clear")) {
      change([]);
      input.focus();
      show();
      return;
    }
    input.focus();
    if (list.hidden) {
      if (!multiple) input.select();
      show();
    }
  };
  return {
    name, hasInput, finish,
    values:()=>selected,
    reset(values = []) {
      selected = values;
      close();
      renderValue();
    },
    refresh() {
      choices = [...new Set(notes.flatMap(n=>n[name]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"zh-CN"));
      if (!list.hidden) show();
    }
  };
}
function updateTopicOrder(topics) {
  const order = $("topicOrder");
  if (!topics.length) {
    order.value = "";
    return;
  }
  // Switching back to a saved series should not move the note to the end.
  if (current?.topicOrder && topics.some(topic=>current.topics.includes(topic))) {
    order.value = current.topicOrder;
    return;
  }
  const series = notes.filter(note=>note.id !== current?.id && note.topics.some(topic=>topics.includes(topic)));
  let highest = -1;
  for (const note of series) {
    if (/^\d+$/.test(note.topicOrder)) highest = Math.max(highest,Number(note.topicOrder));
  }
  // Older series can have articles but no explicit sequence numbers.
  order.value = (highest < 0 ? series.length : highest) + 1;
}

const pickers = [
  createPicker("categories"),
  createPicker("tags"),
  createPicker("topics",updateTopicOrder)
];

async function refresh() {
  notes = await api("list");
  for (const picker of pickers) picker.refresh();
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
function displayNote(note) {
  current = note;
  for (const picker of pickers) picker.reset(note?.[picker.name]);
  for (const key of fields) $(key).value = note?.[key] ?? "";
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
}
async function load(id) {
  if (loading || saving || moving) return;
  if (hasChanges() && !confirm("还有未保存的修改。确定放弃这些修改吗？")) return;
  loading = true;
  error();
  updateHead();
  try {
    const note = id ? await api("open",{id}) : null;
    $("trashNotice").hidden = true;
    displayNote(note);
  } catch (e) { error(e.message); }
  finally { loading=false;updateHead(); }
}
for (const button of all(".new")) button.onclick = () => load(null);

function showTrashNotice(message,key = null) {
  undoKey = key;
  $("trashMessage").textContent = message;
  $("undoDelete").hidden = !key;
  $("trashNotice").hidden = false;
}
function movingNote(busy) {
  moving = busy;
  $("withdrawNote").disabled = busy;
  $("confirmDelete").disabled = $("cancelDelete").disabled = $("closeTrash").disabled = busy;
  $("trashList").inert = busy;
  updateHead();
}
for (const dialog of [$("deleteDialog"),$("trashDialog")]) {
  dialog.oncancel = e => { if (moving) e.preventDefault(); };
}
$("dismissTrash").onclick = () => { $("trashNotice").hidden = true; };
$("cancelDelete").onclick = () => $("deleteDialog").close();
$("closeTrash").onclick = () => $("trashDialog").close();
let deleteCheck = 0, withdrawCommit = "";
function deleteStatus(message) {
  $("deleteStatus").textContent = message;
  $("deleteStatus").hidden = !message;
}
function updateDeleteChoice() {
  const sync = $("withdrawNote").checked;
  $("confirmDelete").textContent = sync ? "同步删除并部署" : withdrawCommit ? "仅删除本地" : "移至回收站";
  deleteStatus(sync ? "恢复本地笔记后，需重新发布才能上线。" : "");
}
$("withdrawNote").onchange = updateDeleteChoice;
$("deleteNote").onclick = async () => {
  if (!current || moving || publishing || saving || loading) return;
  const check = ++deleteCheck;
  withdrawCommit = "";
  $("withdrawChoice").hidden = true;
  $("withdrawNote").checked = false;
  updateDeleteChoice();
  $("deleteTitle").textContent = current.title;
  $("deletePath").textContent = "content/posts/"+current.id;
  $("deleteWarning").hidden = !hasChanges();
  $("deleteError").hidden = true;
  deleteStatus("正在检查发布记录，可直接移至本地回收站。");
  $("deleteDialog").showModal();
  try {
    const info = await api("delete-status",{id:current.id,version:current.version});
    if (check!==deleteCheck || !$("deleteDialog").open) return;
    if (info.published) {
      withdrawCommit = info.commit;
      $("remoteTitle").hidden = info.title===current.title;
      $("remoteTitle").textContent = "GitHub 上的标题为《"+info.title+"》";
      const images = info.images ? "和 "+info.images+" 张配图" : "";
      $("withdrawDescription").textContent = "勾选后将从 skyang1/skyang-note 的 main 分支删除文章"+images+"，并重新部署 GitHub Pages。";
      $("withdrawChoice").hidden = false;
    }
    updateDeleteChoice();
  } catch (e) {
    if (check===deleteCheck && $("deleteDialog").open) deleteStatus("暂时只能在本地删除。"+e.message);
  }
};

// Keep this note locked until the push is confirmed. Pages can finish in the background.
async function withdrawNote(request) {
  deleteStatus("正在核对 GitHub 上的版本…");
  let job = await api("withdraw",{...request,commit:withdrawCommit});
  while (job.withdraw && job.id===request.id && job.state==="working" && !job.commit) {
    deleteStatus(job.message+"…");
    await new Promise(resolve=>setTimeout(resolve,800));
    job = await api("publish-status");
  }
  if (!job.withdraw || job.id!==request.id) throw new Error("任务状态已变化，请刷新后检查本地和 GitHub 上的版本。");
  if (!job.commit) throw new Error(job.message);
  showPublish(job);
  return job.item;
}
$("confirmDelete").onclick = async () => {
  if (!current || moving || !$("deleteDialog").open) return;
  deleteCheck++;
  const sync = $("withdrawNote").checked;
  $("deleteError").hidden = true;
  $("publishState").hidden = true;
  movingNote(true);
  try {
    const request = {id:current.id,version:current.version};
    const item = sync ? await withdrawNote(request) : await api("delete",request);
    $("deleteDialog").close();
    error();
    if (!item) return;
    notes = notes.filter(note=>note.id!==item.id);
    displayNote(null);
    $("undoDelete").textContent = sync ? "恢复到本地" : "撤销";
    showTrashNotice("《"+item.title+"》已移至本地回收站",item.key);
    await refresh();
  } catch (e) {
    if (!$("deleteDialog").open) return error(e.message);
    deleteStatus("");
    $("deleteError").textContent = e.message;
    $("deleteError").hidden = false;
  } finally { movingNote(false); }
};

async function restoreNote(key) {
  if (moving || publishing || saving || loading) return;
  movingNote(true);
  try {
    const note = await api("restore",{key});
    $("trashDialog").close();
    showLibrary(false);
    error();
    // Restoring from the library must not replace another note being written.
    if (!current && !hasChanges()) displayNote(note);
    showTrashNotice("已恢复《"+note.title+"》");
    await refresh();
  } catch (e) {
    if (!$("trashDialog").open) return error(e.message);
    $("restoreError").textContent = e.message;
    $("restoreError").hidden = false;
  } finally { movingNote(false); }
}
$("undoDelete").onclick = () => restoreNote(undoKey);
$("openTrash").onclick = async () => {
  const list = $("trashList");
  $("restoreError").hidden = true;
  list.textContent = "正在读取…";
  $("trashDialog").showModal();
  try {
    const items = await api("trash");
    list.replaceChildren();
    if (!items.length) {
      const empty = document.createElement("p");
      empty.textContent = "回收站是空的";
      list.append(empty);
    }
    for (const item of items) {
      const row = document.createElement("div"), meta = document.createElement("div");
      row.className = "trash-entry";
      meta.className = "trash-meta";
      const title = document.createElement("strong"), info = document.createElement("small");
      title.textContent = item.title || item.id;
      info.textContent = new Date(item.deletedAt).toLocaleString("zh-CN")+" · "+(item.id || item.key);
      meta.append(title,info);
      const restore = document.createElement("button");
      restore.textContent = "恢复";
      restore.disabled = !!item.invalid;
      restore.onclick = () => restoreNote(item.key);
      row.append(meta,restore);
      list.append(row);
    }
  } catch (e) { list.textContent = e.message; }
};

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
  if (hasChanges() || saving || moving) { e.preventDefault(); e.returnValue = ""; }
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

async function save(forPublication = false) {
  if (saving || loading || moving) return;
  for (const picker of pickers) picker.finish();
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
      ...Object.fromEntries(pickers.map(picker=>[picker.name,picker.values()])),
      topicOrder:$("topicOrder").value,draft:forPublication ? false : $("draft").checked,body:body.value,images
    });
    dirty = editNumber !== savingNumber;
    if (forPublication && !hasChanges()) $("draft").checked = false;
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
    if (!hasChanges()) return current;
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
  $("publishText").textContent = "《"+job.title+"》"+job.message+(job.localWarning ? " "+job.localWarning : "");
  $("actionsLink").hidden = !job.commit;
  $("actionsLink").href = job.runUrl || job.actions;
  $("pagesLink").hidden = !job.settings && job.state !== "online";
  $("pagesLink").href = job.settings ? job.settingsUrl : job.url || job.actions;
  $("pagesLink").textContent = job.settings ? "设置 Pages" : job.withdraw ? "查看站点" : "查看线上文章";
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
  if (document.querySelector("dialog[open]")) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase()==="s") e.preventDefault();
    return;
  }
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
