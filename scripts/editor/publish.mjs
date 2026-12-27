import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { check, noteStore } from "./notes.mjs";
import { diagrams } from "../tikz-fences.mjs";
import { githubPages, target } from "./pages.mjs";

const options = {windowsHide:true, timeout:90000, maxBuffer:8*1024*1024};
const gitEnv = {...process.env, GIT_TERMINAL_PROMPT:"0", GCM_INTERACTIVE:"never", GIT_LITERAL_PATHSPECS:"1"};
// Never send shell output (including credential helpers or local paths) to the browser.
function command(cwd,bin,args,message,{env=process.env,input="",allow=[]}={}) {
  return new Promise((resolve,reject)=>{
    const child = execFile(bin,args,{...options,cwd,env},(err,out)=>{
      if (err && !allow.includes(err.code)) {
        reject(Object.assign(new Error(message),{status:422}));
      } else resolve(out.trimEnd());
    });
    child.stdin.on("error",()=>{});
    child.stdin.end(input);
  });
}

function projectFiles(root,note) {
  const files = new Set();
  function add(path) {
    const file = join(root,path);
    check(lstatSync(file).isFile(),"发布清单包含非普通文件，请检查 "+path);
    files.add(path);
  }
  function collect(dir,accept) {
    const base = join(root,dir);
    check(lstatSync(base).isDirectory(),"请检查目录 "+dir);
    for (const entry of readdirSync(base,{withFileTypes:true})) {
      if (entry.name.startsWith(".") || entry.isSymbolicLink()) continue;
      const path = dir+"/"+entry.name;
      if (entry.isDirectory()) collect(path,accept);
      if (entry.isFile() && accept(path)) add(path);
    }
  }
  // Public repository: never use "git add ." or include arbitrary posts or TeX caches.
  for (const path of [
    ".github/workflows/pages.yml",".gitignore","hugo.toml","blog.cmd","README.md",
    "content/_index.md","content/about.md","content/archives.md","content/posts/_index.md",
    "content/tags/_index.md","content/categories/_index.md","content/topics/_index.md",
    "data/topics.yaml","archetypes/default.md","static/cat.svg","docs/illustration-prompt.txt",
    "assets/site.css","assets/blog.css","assets/blog.js","assets/site.js","assets/diagrams.js",
    "scripts/tikz.mjs","scripts/tikz-fences.mjs","content/posts/"+note.id
  ]) add(path);
  collect("layouts",p=>/\.(html|xml|json)$/.test(p));
  collect("assets/images",p=>/\.(png|webp|jpe?g|svg)$/i.test(p));
  collect("static/icons",p=>/\.(svg|txt)$/.test(p));
  collect("static/vendor",p=>/(\.(css|js|woff2?|ttf)|\/LICENSE)$/.test(p));
  collect("scripts/editor",p=>/(\.(html|css|js|mjs|cjs)|\/yaml-LICENSE)$/.test(p));
  if (note.id.endsWith("/index.md")) {
    const dir = "content/posts/"+note.id.slice(0,-9);
    collect(dir,path=>{
      const name = path.slice(dir.length+1);
      return /\.(png|jpe?g|gif|webp|avif|svg)$/i.test(name) &&
        (note.body.includes(name) || note.body.includes(encodeURI(name)));
    });
  }
  return files;
}

function diagramPaths(body) {
  try {
    return [...diagrams(body)].map(({source})=>
      "assets/tikz/"+createHash("sha256").update(source).digest("hex")+".svg");
  } catch { check(false,"TikZ 代码块没有闭合，请检查正文。"); }
}

// An alternate index produces an exact snapshot for Hugo without staging the user's other work.
async function prepare(root,hugo,note,head,git,dir) {
  const paths = projectFiles(root,note);
  const charts = diagramPaths(note.body);
  for (const path of charts) if (existsSync(join(root,path))) paths.add(path);
  const index = {env:{...gitEnv,GIT_INDEX_FILE:join(dir,"index")}};
  const site = join(dir,"site");
  mkdirSync(site);
  if (head) await git(["read-tree",head],"读取本地提交失败。",index);
  const stage = async (opts={},selection=paths)=>git(["add","--pathspec-from-file=-","--pathspec-file-nul"],
    "无法暂存站点文件，请检查 Git 忽略规则和文件权限。",{...opts,input:[...selection].join("\0")+"\0"});
  await stage(index);
  await git(["checkout-index","--all","--prefix="+site.split(sep).join("/")+"/"],"导出发布预览失败。",index);
  await command(site,process.execPath,["scripts/tikz.mjs"],"TikZ 编译失败，请检查图形源码和本地 TeX 工具。");
  const compiled = new Set();
  for (const path of charts) {
    if (!paths.has(path)) {
      mkdirSync(dirname(join(root,path)),{recursive:true});
      if (!existsSync(join(root,path))) copyFileSync(join(site,path),join(root,path));
      paths.add(path);
      compiled.add(path);
    }
  }
  if (compiled.size) await stage(index,compiled);
  const tree = await git(["write-tree"],"无法检查提交内容。",index);
  await command(site,hugo,["--minify","--panicOnWarning","--baseURL",target.site],
    "Hugo 正式构建未通过，请检查文章、公式和站点配置。");
  const entries = JSON.parse(readFileSync(join(site,"public/index.json"),"utf8"));
  const suffix = "/posts/"+note.id.replace(/(?:\/index)?\.md$/i,"").toLowerCase()+"/";
  const match = entries.find(entry=>entry.title===note.title && decodeURIComponent(entry.url).endsWith(suffix));
  check(match,"文章没有进入正式构建，请检查日期、草稿状态和 Hugo 过滤规则。");
  const link = new URL(match.url,target.site);
  check(link.href.startsWith(target.site),"站点地址不匹配。");
  const publicRoot = join(site,"public");
  const pageFile = join(publicRoot,decodeURIComponent(link.href.slice(target.site.length)),"index.html");
  const html = readFileSync(pageFile,"utf8");
  for (const img of html.matchAll(/<img\s+[^>]*?\bsrc=(?:"([^"]+)"|'([^']+)'|([^\s>]+))/gi)) {
    const src = new URL(img[1] || img[2] || img[3], link);
    if (src.origin !== link.origin) continue;
    const file = resolve(publicRoot, decodeURIComponent(src.pathname.slice(new URL(target.site).pathname.length)));
    check(src.href.startsWith(target.site) && file.startsWith(publicRoot+sep) && existsSync(file),
      "文章引用的本地图片没有进入发布目录，请检查图片路径。");
  }
  return {url:link.href,tree,stage};
}

const gitError = "Git 操作失败，请检查本地仓库。";
const conflict = "远端 main 与本地历史不一致。请先用 Git 核对并同步，本次不会强制推送。";
const staged = "Git 暂存区已有其他改动。请先处理这些改动，再发布笔记。";
const noIdentity = "请先在 Git 中配置 user.name 和 user.email。";

// The target is a server-side constant. Alternate remotes are injected only by isolated tests.
export function publisher(project,hugo,{remote=target.remote,pages=githubPages}={}) {
  const root = resolve(project);
  const notes = noteStore(join(root,"content/posts"));
  const git = (args,message=gitError,opts={})=>command(root,"git",args,message,{env:gitEnv,...opts});
  const optional = args=>git(args,gitError,{allow:[1]});
  const headId = ()=>optional(["rev-parse","--verify","--quiet","HEAD"]);
  const cleanIndex = async()=>{
    check(!(await git(["diff","--cached","--name-only","-z"])),staged,409);
  };
  let running = false;
  return async function publish({id,version},report=()=>{}) {
    check(!running,"已有发布任务正在进行。",409);
    running = true;
    let dir;
    try {
      const note = notes.get(id);
      check(note.version === version,"文章内容已发生变化，请重新打开后再发布。",409);
      check(!note.draft,"请先保存为正式文章。");
      report("正在核对 Git 仓库");
      if (!existsSync(join(root,".git"))) {
        await git(["init","-b","main"],"无法初始化本地仓库，请检查 Git 是否安装。");
        await git(["remote","add","origin",remote]);
      }
      check(await git(["symbolic-ref","--short","HEAD"])==="main","请先切换到本地 main 分支。",409);
      check(await git(["remote","get-url","origin"])===remote &&
        await git(["remote","get-url","--push","--all","origin"])===remote,
        "origin 地址与 skyang1/skyang-note 不一致，已停止发布。",409);
      for (const key of ["user.name","user.email"]) check(await optional(["config","--get",key]),noIdentity);
      for (const state of ["MERGE_HEAD","CHERRY_PICK_HEAD","REVERT_HEAD","rebase-apply","rebase-merge"]) {
        check(!existsSync(join(root,".git",state)),"请先完成当前 Git 操作。",409);
      }
      await cleanIndex();
      const head = await headId();
      const refs = await git(["ls-remote","origin","refs/heads/main"],"无法连接 GitHub，请检查网络和 Git 登录。");
      const tip = refs.split(/\s/)[0];
      const pending = await optional(["config","--local","--get","note.pending"]);
      const retry = pending && pending === head+":"+tip+":"+id;
      check(!pending || !pending.startsWith(head+":"+tip+":") || retry,
        "上一次提交尚未推送，请先重新发布 "+pending.split(":").at(-1),409);
      check(tip===head || retry,conflict,409);
      report("正在检查配图和 Hugo 正式构建");
      dir = mkdtempSync(join(tmpdir(),"note-publish-"));
      const {tree,stage,url} = await prepare(root,hugo,note,head,git,dir);
      check(notes.get(id).version===version,"文章在构建期间被修改，请重新发布。",409);
      check(await headId()===head,conflict,409);
      let commit = head;
      const changed = !head || tree !== await git(["rev-parse","HEAD^{tree}"]);
      if (changed) {
        report("正在提交当前笔记");
        await cleanIndex();
        await stage();
        check(await git(["write-tree"])===tree,"构建期间文件发生变化，请核对 Git 暂存区。",409);
        await git(["commit","-m","发布笔记 "+note.title],"本地提交失败，请检查 Git 身份和暂存区。");
        commit = await headId();
        check(await git(["rev-parse","HEAD^{tree}"])===tree,"提交内容发生变化，请检查 Git 提交。",409);
        await git(["config","--local","note.pending",commit+":"+tip+":"+id]);
      }
      const pushed = commit!==tip;
      if (pushed) {
        report("正在推送到 skyang1/skyang-note");
        await git(["push","--no-follow-tags","origin",commit+":refs/heads/main"],
          "已在本地提交，推送未成功。请检查 GitHub 网络、登录和仓库写入权限（含 workflow），再重新发布这篇笔记。");
      }
      await optional(["config","--local","--unset-all","note.pending"]).catch(()=>{});
      report("已推送，正在检查 GitHub Pages",{commit,url});
      return {commit,url,...await pages(commit,pushed,report)};
    } finally {
      running = false;
      if (dir) rmSync(dir,{recursive:true,force:true});
    }
  };
}
