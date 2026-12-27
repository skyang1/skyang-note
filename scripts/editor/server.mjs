import { createServer } from "node:http";
import { join, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { tmpdir } from "node:os";
import { noteStore, check } from "./notes.mjs";
import { publisher } from "./publish.mjs";
import { target } from "./pages.mjs";

const here = fileURLToPath(new URL("./", import.meta.url));
const run = promisify(execFile);
const types = {".html":"text/html; charset=utf-8",".css":"text/css",".js":"text/javascript",
  ".svg":"image/svg+xml",".woff2":"font/woff2",".woff":"font/woff",".ttf":"font/ttf"};

// Use the blog's own Goldmark, Chroma and KaTeX settings in an isolated one-page
// Hugo build. Typing must never update content/, trigger LiveReload or run TeX.
export async function render(project, hugo, body) {
  check(typeof body === "string" && body.length <= 1500000, "正文过长，无法预览。");
  const dir = mkdtempSync(join(tmpdir(),"note-preview-"));
  try {
    for (const folder of ["content","layouts/_markup","layouts/_partials"]) mkdirSync(join(dir,folder),{recursive:true});
    for (const file of ["hugo.toml","layouts/_markup/render-passthrough.html","layouts/_markup/render-codeblock-mermaid.html",
                        "layouts/_markup/render-image.html","layouts/_markup/render-table.html",
                        "layouts/_partials/source.html","layouts/_partials/icon.html"]) {
      copyFileSync(join(project,file),join(dir,file));
    }
    writeFileSync(join(dir,"layouts/page.html"), "{{ .Content }}");
    writeFileSync(join(dir,"layouts/_markup/render-codeblock-tikz.html"),
      '{{ $code := trim (replace .Inner "\\r\\n" "\\n") " \\t\\r\\n" }}<figure class="diagram"><div class="chart" data-tikz="{{ crypto.SHA256 $code }}">保存后自动编译 TikZ 图</div></figure>');
    writeFileSync(join(dir,"content/preview.md"),"---\ntitle: preview\n---\n\n"+body.replace(/\{\{(?=[<%])/g,"{\u200b{"));
    await run(hugo,["--quiet","--noBuildLock"],{cwd:dir,timeout:8000,windowsHide:true});
    return readFileSync(join(dir,"public/preview/index.html"),"utf8");
  } finally {
    rmSync(dir,{recursive:true,force:true});
  }
}

export async function startEditor(project,hugo,port = 1314,onBundleChange = () => {},publish = publisher(project,hugo)) {
  const notes = noteStore(join(project,"content","posts"));
  const assets = new Map([
    ["/",join(here,"index.html")],["/editor.js",join(here,"editor.js")],["/editor.css",join(here,"editor.css")],
    ["/site.css",join(project,"assets/site.css")],["/blog.css",join(project,"assets/blog.css")],
    ["/cat.svg",join(project,"static/cat.svg")],["/mermaid.min.js",join(project,"static/vendor/mermaid/mermaid.min.js")],
    ["/katex.min.css",join(project,"static/vendor/katex/katex.min.css")]
  ]);
  let busy = 0;
  let job = {state:"idle"};
  const server = createServer(async (req,res) => {
    res.setHeader("Cache-Control","no-store");
    res.setHeader("X-Content-Type-Options","nosniff");
    res.setHeader("Referrer-Policy","no-referrer");
    res.setHeader("Cross-Origin-Resource-Policy","same-origin");
    res.setHeader("Content-Security-Policy","default-src 'none'; script-src 'self'; connect-src 'self'; img-src 'self' blob: data: https: http://127.0.0.1:1313; style-src 'self' 'unsafe-inline'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
    function send(status, data, type = "application/json; charset=utf-8") {
      res.writeHead(status, {"Content-Type":type});
      res.end(Buffer.isBuffer(data) ? data : JSON.stringify(data));
    }
    try {
      const host = "127.0.0.1:" + server.address().port;
      check(req.headers.host === host,"请通过本机预览地址访问。",403);
      const url = new URL(req.url,"http://"+host);
      const path = url.pathname;
      if (req.method === "GET") {
        let file = assets.get(path);
        if (/^\/fonts\/KaTeX_[\w-]+\.(woff2?|ttf)$/.test(path)) file = join(project,"static/vendor/katex",path);
        if (/^\/tikz\/[a-f0-9]{64}\.svg$/.test(path)) {
          file = join(project,"assets",path);
          if (!existsSync(file)) return res.writeHead(204).end(); // TeX is still compiling.
        }
        check(file,"页面不存在。",404);
        return send(200,readFileSync(file),types[extname(file)]);
      }
      check(req.method === "POST" && req.headers.origin === "http://"+host &&
        req.headers["content-type"] === "application/json" && req.headers["x-note-editor"] === "1",
        "只允许通过本地编辑器访问笔记。",403);
      const chunks = [];
      let length = 0;
      for await (const chunk of req) {
        length += chunk.length;
        check(length <= 24*1024*1024, "单次保存内容过大，请分批添加图片。", 413);
        chunks.push(chunk);
      }
      const data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      check(data && typeof data === "object","请求格式错误。");
      if (path === "/api/list") return send(200,notes.index());
      if (path === "/api/open") return send(200,notes.get(data.id));
      if (path === "/api/trash") return send(200,notes.trash());
      if (path === "/api/delete-status") {
        return send(200,await publish.deletionStatus({id:data.id,version:data.version}));
      }
      if (path === "/api/delete" || path === "/api/restore") {
        check(job.state !== "working","正在发布笔记，请稍后再试。",409);
        const result = path === "/api/delete" ? notes.remove(data) : notes.restore(data.key);
        onBundleChange();
        return send(200,result);
      }
      if (path === "/api/publish-status") return send(200,job);
      if (path === "/api/publish" || path === "/api/withdraw") {
        check(job.state !== "working","已有发布任务正在进行。",409);
        const note = notes.get(data.id);
        const withdraw = path === "/api/withdraw";
        check(note.version === data.version,"笔记已变动，请重新打开后再操作。",409);
        const request = {id:note.id,version:note.version};
        if (withdraw) {
          check(typeof data.commit==="string" && /^[a-f0-9]{40}$/.test(data.commit),"请重新确认要从 GitHub 撤下的版本。");
          request.withdrawFrom = data.commit;
        } else check(!note.draft,"请先保存当前正式版本。",409);
        job = {state:"working",withdraw,title:note.title,id:note.id,message:withdraw ? "准备撤下文章" : "准备发布",
          actions:target.actions,settingsUrl:target.settings};
        const report = (message,detail={})=>{
          Object.assign(job,{message},detail);
          if (detail.item) onBundleChange();
        };
        publish(request,report)
          .then(result=>Object.assign(job,result))
          .catch(err=>Object.assign(job,{state:"error",
            message:err.status ? err.message : job.commit ? "已推送，请在 GitHub Actions 查看部署结果。" :
              withdraw ? "同步删除中断，本地笔记已保留。请检查 Git 和网络后重试。" :
              "发布中断，笔记已保存在本地。请检查 Git 和网络后重试。"}));
        return send(202,job);
      }
      if (path === "/api/save") {
        check(!(job.state==="working" && job.withdraw && job.id===data.id),"正在撤下这篇笔记，请稍后再试。",409);
        const note = notes.save(data);
        if (!data.id || data.images?.length) onBundleChange();
        return send(200,note);
      }
      if (path === "/api/preview") {
        check(busy < 4,"预览繁忙，请稍后再试。",429);
        busy++;
        try { return send(200,{html:await render(project,hugo,data.body)}); }
        finally { busy--; }
      }
      send(404,{error:"找不到该功能。"});
    } catch(error) {
      const code = error.status || (error.code === "ENOENT" ? 404 : error instanceof SyntaxError ? 400 : 500);
      if (code === 500) console.error(error.message);
      send(code,{error:error.status ? error.message : code === 404 ? "资源不存在。" : "操作失败，请检查预览终端。"});
    }
  });
  await new Promise((resolve,reject) => {
    server.once("error",reject);
    server.listen(port,"127.0.0.1",resolve);
  });
  return server;
}
