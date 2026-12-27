(() => {
  const one = (s, el = document) => el.querySelector(s);
  const all = (s, el = document) => Array.from(el.querySelectorAll(s));
  const make = (tag, text) => {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    return el;
  };
  const read = (name, fallback) => {
    try { return JSON.parse(localStorage.getItem("blog:" + name)) ?? fallback; }
    catch { return fallback; }
  };
  const write = (name, value) => {
    try { localStorage.setItem("blog:" + name, JSON.stringify(value)); return true; }
    catch { return false; }
  };
  const saved = new Set(read("saved", []));
  const library = one("#library");
  function showSaved() {
    for (const button of all(".save")) {
      const yes = saved.has(button.dataset.post);
      button.setAttribute("aria-pressed", String(yes));
      button.title = yes ? "取消收藏" : "收藏文章";
      button.setAttribute("aria-label", button.title);
    }
    if (library) renderLibrary();
  }
  for (const button of all(".save")) {
    button.addEventListener("click", () => {
      const id = button.dataset.post;
      if (saved.has(id)) saved.delete(id); else saved.add(id);
      if (!write("saved", [...saved])) {
        if (saved.has(id)) saved.delete(id); else saved.add(id);
        window.alert("当前浏览器不允许保存收藏，请允许本站使用本地存储。");
      }
      showSaved();
    });
  }
  function refreshSaved() {
    saved.clear();
    for (const id of read("saved", [])) saved.add(id);
    showSaved();
  }
  window.addEventListener("storage", refreshSaved);
  window.addEventListener("pageshow", e => { if (e.persisted) refreshSaved(); });

  const categories = one("#category-choice");
  const order = one("#order");
  const entries = all("#library .feed-entry");
  function updateQuery(key, value) {
    const url = new URL(location.href);
    if (value) url.searchParams.set(key, value); else url.searchParams.delete(key);
    url.searchParams.delete("page");
    history.pushState(null, "", url);
    renderLibrary();
  }
  function renderLibrary() {
    const params = new URLSearchParams(location.search);
    const favorites = params.get("saved") === "1";
    const feed = one(".feed", library);
    for (const b of all("[data-mode]")) b.setAttribute("aria-pressed", String((b.dataset.mode === "saved") === favorites));
    categories.value = params.get("category") || "";
    if (categories.selectedIndex < 0) categories.selectedIndex = 0;
    order.value = params.get("order") === "asc" ? "asc" : "desc";
    const items = entries.filter(el => (!favorites || saved.has(el.dataset.id)) &&
      (!categories.value || el.dataset.tags.split("|").includes(categories.value)));
    if (order.value === "asc") items.reverse();
    const pages = Math.ceil(items.length / 10);
    const page = Math.max(1, Math.min(pages, parseInt(params.get("page"),10) || 1));
    for (const el of entries) el.hidden = true;
    for (const el of items.slice((page - 1) * 10, page * 10)) {
      el.hidden = false;
      feed.append(el);
    }
    const msg = one(".empty", feed);
    msg.hidden = items.length !== 0;
    msg.textContent = categories.value ? "这个分类里没有匹配的文章。" :
      favorites ? "还没有收藏。点击文章旁的书签，即可在本浏览器中保存。" : "还没有发布文章。";
    const nav = one(".pagination", library);
    nav.replaceChildren();
    function pageLink(i, text) {
      const link = make("a", text);
      const url = new URL(location.href);
      url.searchParams.set("page", i);
      link.href = url.href;
      if (i === page) link.setAttribute("aria-current", "page");
      nav.append(link);
    }
    if (page > 1) pageLink(page - 1, "上一页");
    if (pages > 1) {
      let last = 0;
      for (let i = 1; i <= pages; i++) {
        if (i !== 1 && i !== pages && Math.abs(i - page) > 2) continue;
        if (last && i > last + 1) nav.append(make("span","…"));
        pageLink(i, i);
        last = i;
      }
    }
    if (page < pages) pageLink(page + 1, "下一页");
    one(".heading-row .count", library).textContent = items.length;
  }
  if (library) {
    for (const b of all("[data-mode]")) b.onclick = () => updateQuery("saved", b.dataset.mode === "saved" ? "1" : "");
    categories.onchange = () => updateQuery("category", categories.value);
    order.onchange = () => updateQuery("order", order.value);
    window.addEventListener("popstate", renderLibrary);
    const compact = one("#compact");
    const setView = flag => {
      library.classList.toggle("compact", flag);
      compact.setAttribute("aria-pressed", String(flag));
      compact.title = flag ? "切换摘要列表" : "切换紧凑列表";
      compact.setAttribute("aria-label", compact.title);
    };
    setView(read("compact", false));
    compact.onclick = () => {
      const flag = !library.classList.contains("compact");
      write("compact", flag);
      setView(flag);
    };
  }
  showSaved();

  const filter = one("#tag-filter");
  if (filter) {
    const tags = all(".tag-map a");
    const sort = one("#tag-order");
    const compare = new Intl.Collator("zh-CN",{numeric:true});
    function showTags() {
      let visible = 0;
      for (const el of tags) {
        el.hidden = !el.dataset.name.toLowerCase().includes(filter.value.toLowerCase().trim());
        if (!el.hidden) visible++;
      }
      one(".tag-map .empty").hidden = visible > 0;
      one(".heading-row .count").textContent = visible;
      one(".popular").hidden = !!filter.value.trim();
    }
    sort.onchange = () => {
      const byName = (a,b) => compare.compare(a.dataset.name, b.dataset.name);
      tags.sort(sort.value === "name" ? byName : (a,b) => b.dataset.count - a.dataset.count || byName(a,b));
      one(".tag-map").append(...tags);
    };
    filter.oninput = showTags;
    showTags();
  }

  const data = one("#post-dates");
  if (data) {
    const rows = JSON.parse(data.textContent);
    const dates = new Map();
    for (const post of rows) {
      if (!dates.has(post.date)) dates.set(post.date, []);
      dates.get(post.date).push(post);
    }
    const detail = one(".day-posts");
    function dayCell(key, day) {
      const list = dates.get(key);
      if (!list) return make(day ? "span" : "i", day || "");
      const b = make("button", day || "");
      b.title = key + " · " + list.map(p => p.title).join("、");
      b.setAttribute("aria-label", b.title);
      b.dataset.level = Math.min(3, list.length);
      b.setAttribute("aria-pressed", "false");
      b.onclick = () => {
        const active = b.getAttribute("aria-pressed") === "true";
        for (const other of all("[data-level]")) other.setAttribute("aria-pressed", "false");
        detail.replaceChildren();
        if (active) return;
        b.setAttribute("aria-pressed", "true");
        detail.append(make("span", key + " · " + list.length + " 篇"));
        for (const p of list) {
          const a = make("a", p.title);
          a.href = p.url;
          detail.append(a);
        }
      };
      return b;
    }
    const month = one("#month-grid");
    const pad = n => String(n).padStart(2, "0");
    if (month) {
      if (!rows.length) one(".diary").hidden = true;
      else {
        const months = [...new Set(rows.map(p => p.date.slice(0,7)))].reverse();
        let current = months.length-1;
        function drawMonth() {
          const [year, m] = months[current].split("-").map(Number);
          one(".month-switch strong").textContent = year + " 年 " + m + " 月";
          month.replaceChildren();
          detail.replaceChildren();
          for (const w of "日一二三四五六") month.append(make("span", w));
          const start = new Date(year,m-1,1).getDay();
          for (let i=0; i<start; i++) month.append(make("span"));
          const length = new Date(year,m,0).getDate();
          for (let d=1; d<=length; d++) month.append(dayCell(months[current]+"-"+pad(d),d));
          for (const b of all("[data-month]")) {
            const i = current + Number(b.dataset.month);
            b.disabled = !months[i];
            b.title = months[i] || "";
            b.onclick = () => { current = i; drawMonth(); };
          }
        }
        drawMonth();
      }
    }
    const heat = one("#heat");
    if (heat) {
      const yearSelect = one("#year-choice");
      function drawYear() {
        const y = Number(yearSelect.value);
        const offset = new Date(Date.UTC(y,0,1)).getUTCDay();
        const start = Date.UTC(y,0,1);
        const days = (Date.UTC(y+1,0,1)-start)/86400000;
        let total=0, run=0, longest=0, active=0;
        heat.replaceChildren();
        detail.replaceChildren();
        const add = (el, col, row) => {
          el.style.gridColumn = col;
          el.style.gridRow = row;
          heat.append(el);
        };
        for (let n=0; n<days; n++) {
          const date = new Date(start + n * 86400000);
          const key = date.toISOString().slice(0,10);
          const col = 1 + Math.floor((offset+n)/7);
          if (date.getUTCDate() === 1) add(make("span", date.getUTCMonth()+1+"月"), col, 1);
          const cell = dayCell(key);
          if (dates.has(key)) {
            total += dates.get(key).length;
            active++;
            longest = Math.max(longest, ++run);
          } else { cell.title = key; run=0; }
          add(cell,col,date.getUTCDay()+2);
        }
        one("#year-stats").textContent = "发布 " + total + " 篇 · 更新 " + active + " 天 · 最长连续 " + longest + " 天";
        const scroll = heat.parentElement;
        scroll.scrollLeft = Math.max(0,(one("button",heat)?.offsetLeft || 0) - heat.offsetLeft - 50);
      }
      yearSelect.onchange = drawYear;
      for (const link of all(".years a")) link.onclick = () => {
        const group = one(link.hash);
        if (group) group.open = true;
        yearSelect.value = link.hash.slice(2);
        drawYear();
      };
      drawYear();
    }
  }

  const post = one(".post");
  if (post) {
    const prose = one(".prose", post);
    const toc = one(".toc");
    if (toc) {
      const compact = matchMedia("(max-width:900px)");
      const move = () => {
        one(compact.matches ? ".toc-slot" : ".post-side").prepend(toc);
        toc.open = !compact.matches;
      };
      compact.addEventListener("change", move);
      move();
    }
    const anchors = all(".toc nav a").map(link => [link,document.getElementById(decodeURIComponent(link.hash.slice(1)))]);
    function progress() {
      const top = one(".site-header").offsetHeight;
      const box = post.getBoundingClientRect();
      const readPx = top - box.top;
      const track = Math.max(1, box.height - innerHeight + top);
      one(".progress-track div").style.width = Math.min(100, Math.max(0, 100*readPx/track))+"%";
      let active = anchors[0]?.[0];
      for (const [link,heading] of anchors) if (heading && heading.getBoundingClientRect().top <= top+54) active=link;
      for (const [link] of anchors) link.classList.toggle("active", link===active);
    }
    window.addEventListener("scroll", progress, {passive:true});
    window.addEventListener("resize", progress);
    window.addEventListener("load", progress);
    if ("ResizeObserver" in window) new ResizeObserver(progress).observe(prose);
    const small = one("#smaller");
    const big = one("#larger");
    let size = read("fontSize",parseInt(getComputedStyle(prose).fontSize,10));
    function setSize(n) {
      size = Math.min(24,Math.max(14,n));
      prose.style.setProperty("--reading-size",size+"px");
      small.disabled = size === 14;
      big.disabled = size === 24;
      progress();
    }
    small.onclick = () => {setSize(size-1); write("fontSize",size);};
    big.onclick = () => {setSize(size+1); write("fontSize",size);};
    setSize(size);
  }

  const figureButtons = all(".prose .figure-copy");
  if (figureButtons.length) {
    // Keep the diagram's SVG IDs unique by moving the original into the viewer.
    function enlarge(media) {
      const viewer = make("dialog");
      viewer.className = "image-viewer";
      viewer.setAttribute("aria-label", "查看大图");
      const controls = make("div");
      const zoom = make("button");
      const close = make("button", "关闭");
      const pane = make("div");
      pane.className = "viewer-pane";
      pane.tabIndex = 0;
      const space = make("div");
      const original = media.getBoundingClientRect();
      space.style.height = original.height + "px";
      space.style.width = original.width + "px";
      media.replaceWith(space);
      pane.append(media);
      controls.append(zoom, close);
      viewer.append(controls, pane);
      document.body.append(viewer);
      const scale = large => {
        pane.classList.toggle("large", large);
        zoom.textContent = large ? "适应窗口" : "放大";
        pane.scrollTo(0, 0);
      };
      zoom.onclick = () => scale(!pane.classList.contains("large"));
      close.onclick = () => viewer.close();
      viewer.onclick = e => { if (e.target === viewer) viewer.close(); };
      viewer.onclose = () => { space.replaceWith(media); viewer.remove(); };
      viewer.showModal();
      scale(window.innerWidth < 700 || original.height >= window.innerHeight * .74);
    }
    for (const button of figureButtons) {
      const figure = button.closest("figure");
      button.hidden = false;
      button.onclick = () => copy(one("span",button), button.dataset.source);
      const area = one(".chart, :scope > img", figure);
      if (!area) continue;
      area.tabIndex = 0;
      area.setAttribute("role", "button");
      area.setAttribute("aria-haspopup", "dialog");
      area.setAttribute("aria-label", "放大查看" + (one("img", figure)?.alt || "流程图"));
      function openImage() {
        const media = one(".chart > svg, .chart > img, :scope > img", figure);
        if (media) enlarge(media);
      }
      area.addEventListener("click", openImage);
      area.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openImage();
        }
      });
    }
  }

  // An embedded browser can leave writeText pending. Use the click's copy
  // event when available, without selecting or displaying the source.
  function copyOnClick(value) {
    let handled = false;
    function supplyText(event) {
      if (!event.clipboardData) return;
      event.clipboardData.setData("text/plain", value);
      event.preventDefault();
      handled = true;
    }
    document.addEventListener("copy", supplyText, {once:true});
    try { return document.execCommand("copy") && handled; }
    catch { return false; }
    finally { document.removeEventListener("copy", supplyText); }
  }

  async function copy(label, value) {
    const original = label.textContent;
    if (label.dataset.copying) return;
    label.dataset.copying = "1";
    try {
      if (!copyOnClick(value)) {
        label.textContent = "复制中";
        await Promise.race([
          navigator.clipboard.writeText(value),
          new Promise((_, reject) => setTimeout(reject, 5000))
        ]);
      }
      label.textContent = "已复制";
    } catch {
      label.textContent = "复制失败";
      if (!label.closest(".figure-copy")) window.prompt("浏览器限制了自动复制，请手动复制",value);
    }
    setTimeout(() => {label.textContent=original; delete label.dataset.copying;},1800);
  }
  if (post) {
    const link = one('[data-copy="url"]');
    link.onclick = () => copy(one("span",link), location.href);
    for (const code of all(".prose .highlight pre code",post)) {
      const bar = make("div");
      bar.className = "code-bar";
      const button = make("button","复制代码");
      button.onclick = () => copy(button,code.textContent.replace(/\n$/, ""));
      bar.append(make("span",(code.dataset.lang || "code").toUpperCase()), button);
      code.closest(".highlight").prepend(bar);
    }
  }
  const missing = one("#search-missing");
  if (missing) missing.onclick = () => one(".search-trigger").click();
})();
