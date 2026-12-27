const root = document.documentElement;
const theme = document.querySelector(".theme");
const menu = document.querySelector(".menu");
const header = document.querySelector(".site-header");
const dialog = document.querySelector("#search");
const input = dialog.querySelector("input");
const statusLine = dialog.querySelector(".search-state");
const results = dialog.querySelector(".results");
const toTop = document.querySelector(".top-link");

function updateThemeLabel() {
  theme.setAttribute("aria-label", root.dataset.theme === "dark" ? "切换浅色模式" : "切换深色模式");
  theme.title = theme.getAttribute("aria-label");
}
updateThemeLabel();
theme.addEventListener("click", () => {
  root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
  try { localStorage.setItem("theme", root.dataset.theme); } catch {}
  updateThemeLabel();
});

function toggleMenu(open) {
  menu.setAttribute("aria-expanded", String(open));
  menu.setAttribute("aria-label", open ? "收起导航" : "展开导航");
  header.classList.toggle("expanded", open);
  if (open) header.querySelector("#nav a").focus({ preventScroll: true });
}
menu.addEventListener("click", () => toggleMenu(!header.classList.contains("expanded")));
header.querySelector("#nav").addEventListener("focusout", e => {
  if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget) && e.relatedTarget !== menu) toggleMenu(false);
});
document.addEventListener("click", e => {
  if (!header.contains(e.target)) toggleMenu(false);
});
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && header.classList.contains("expanded")) {
    toggleMenu(false);
    menu.focus();
  }
  const slash = e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey;
  const shortcut = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k";
  if ((slash || shortcut) && !document.querySelector("dialog[open]") && !e.target.closest("input,textarea,[contenteditable]")) {
    e.preventDefault();
    openSearch();
  }
});
function onScroll() {
  toTop.hidden = window.scrollY < 460;
}
window.addEventListener("scroll", onScroll, {passive:true});
onScroll();

let posts;
async function openSearch() {
  toggleMenu(false);
  dialog.showModal();
  input.focus();
  input.select();
  if (!posts) {
    statusLine.textContent = "正在加载文章…";
    try {
      const response = await fetch(dialog.dataset.url);
      if (!response.ok) throw new Error(response.status);
      posts = (await response.json()).map(post => ({
        ...post,
        keywords: [post.title, ...(post.categories || []), ...(post.tags || [])].join(" ").toLowerCase(),
        body: post.text.toLowerCase()
      }));
    } catch {
      statusLine.textContent = "加载失败，请检查网络并重新打开搜索。";
      return;
    }
  }
  search();
}
function highlight(el, value, words) {
  const haystack = value.toLowerCase();
  let start = 0;
  while (start < value.length) {
    let found = -1;
    let term = "";
    for (const w of words) {
      if (!w) continue;
      const index = haystack.indexOf(w, start);
      if (index >= 0 && (found === -1 || index < found)) {
        found = index;
        term = w;
      }
    }
    if (found === -1) break;
    const mark = document.createElement("mark");
    mark.textContent = value.slice(found, found + term.length);
    el.append(value.slice(start, found), mark);
    start = found + term.length;
  }
  el.append(value.slice(start));
}
function search() {
  if (!posts) return;
  const query = input.value.trim().toLowerCase();
  const words = query.split(/\s+/);
  const matches = query ? posts.filter(p =>
    words.every(w => p.keywords.includes(w) || p.body.includes(w))
  ).sort((a,b) => Number(b.keywords.includes(query)) - Number(a.keywords.includes(query))) : posts.slice(0, 5);
  statusLine.textContent = !query ? "最近文章" : matches.length ? "找到 " + matches.length + " 篇文章" : "没有找到相关文章，试试其他关键词。";
  results.replaceChildren();
  for (const post of matches) {
    const link = document.createElement("a");
    link.href = post.url;
    const title = document.createElement("strong");
    highlight(title, post.title, words);
    const caption = document.createElement("small");
    const word = words.find(w => post.body.includes(w)) || "";
    const start = Math.max(0, post.body.indexOf(word) - 12);
    highlight(caption, [post.date, ...(post.categories || []), (start > 0 ? "…" : "") + post.text.slice(start, start + 75)].join(" · "), words);
    link.append(title, caption);
    results.append(link);
  }
  results.scrollTop = 0;
}
document.querySelector(".search-trigger").addEventListener("click", openSearch);
dialog.querySelector("button").addEventListener("click", () => dialog.close());
dialog.addEventListener("click", e => { if (e.target === dialog) dialog.close(); });
input.addEventListener("input", search);
dialog.addEventListener("keydown", e => {
  if (e.isComposing) return;
  if (e.key === "Enter" && e.target === input) results.firstElementChild?.click();
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    const next = e.key === "ArrowDown" ? e.target.nextElementSibling : e.target.previousElementSibling;
    if (e.target === input) {
      (e.key === "ArrowDown" ? results.firstElementChild : results.lastElementChild)?.focus();
    } else {
      (next || input).focus();
    }
  }
});
