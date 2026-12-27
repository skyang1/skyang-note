import { execFile } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const name = "skyang1/skyang-note";
const repo = "https://github.com/" + name;
export const target = Object.freeze({
  repo, remote:repo+".git", site:"https://skyang1.github.io/skyang-note/",
  actions:repo+"/actions/workflows/pages.yml", settings:repo+"/settings/pages"
});

// Use the same HTTPS credential helper as git push. No tokens in URLs, argv,
// logs, config files, API responses or browser storage.
function credential() {
  return new Promise(resolve=>{
    const child = execFile("git",["-c","credential.interactive=false","credential","fill"],{
      windowsHide:true,timeout:12000,env:{...process.env,GIT_TERMINAL_PROMPT:"0",GCM_INTERACTIVE:"never"}
    },(error,output)=>{
      const user = output.match(/^username=(.*)$/m)?.[1];
      resolve(!error && user === "skyang1" ? output.match(/^password=(.*)$/m)?.[1] : "");
    });
    child.stdin.on("error",()=>{});
    child.stdin.end("protocol=https\nhost=github.com\nusername=skyang1\npath=skyang1/skyang-note.git\n\n");
  });
}

export async function githubPages(sha,pushed,report) {
  const token = await credential();
  async function request(path,method="GET",body) {
    const response = await fetch("https://api.github.com/repos/"+name+path,{
      method,redirect:"error",signal:AbortSignal.timeout(15000),
      headers:{
        "Accept":"application/vnd.github+json","User-Agent":"skyang-note-local-editor",
        "Content-Type":"application/json",...(token ? {Authorization:"Bearer "+token} : {})
      },
      body:body ? JSON.stringify(body) : undefined
    });
    return {status:response.status,ok:response.ok,data:await response.json().catch(()=>({}))};
  }
  return trackPages(sha,pushed,report,request);
}

export async function trackPages(sha,pushed,report,request,pause=sleep) {
  const setup = {state:"attention",settings:true,
    message:"已推送。请在仓库 Settings → Pages 将 Source 设为 GitHub Actions，再点一次发布。"};
  const waiting = {state:"waiting",message:"已推送，暂未确认部署结果。可在 GitHub Actions 查看进度。"};
  try {
    const page = await request("/pages");
    let enabled = false;
    if (page.status === 404 || (page.ok && page.data.build_type === "legacy")) {
      report("已推送，正在启用 GitHub Pages");
      const enable = await request("/pages",page.status === 404 ? "POST" : "PUT",{build_type:"workflow"});
      if (!enable.ok) {
        const recheck = await request("/pages");
        if (!recheck.ok || recheck.data.build_type !== "workflow") return setup;
      }
      enabled = true;
    } else if (!page.ok && page.status !== 403) return waiting;

    let restarted = false;
    for (let i=0; i<42; i++) {
      if (i) await pause(i < 4 ? 3000 : 6000);
      const runs = await request("/actions/workflows/pages.yml/runs?per_page=10&head_sha="+sha+"&branch=main");
      if (!runs.ok && runs.status !== 404) return waiting;
      const run = runs.data.workflow_runs?.find(item=>item.head_sha===sha);
      if (!run) {
        if (!pushed && !restarted && i===1) {
          const launch = await request("/actions/workflows/pages.yml/dispatches","POST",{ref:"main"});
          if (!launch.ok) return waiting;
          restarted = true;
        }
        report("已推送，等待 GitHub Actions 启动");
        continue;
      }
      const runUrl = target.repo+"/actions/runs/"+Number(run.id);
      if (run.status !== "completed") {
        report("已推送，GitHub Actions 正在构建和部署",{runUrl});
        continue;
      }
      if (run.conclusion === "success") {
        return {state:"online",runUrl,message:!pushed && !restarted && !enabled ?
          "没有新改动，此版本已部署。" : "GitHub Pages 部署成功。"};
      }
      if ((!pushed || enabled) && !restarted && run.conclusion === "failure") {
        const retry = await request("/actions/runs/"+Number(run.id)+"/rerun","POST");
        if (retry.ok) {
          restarted = true;
          report("正在重新运行部署任务",{runUrl});
          await pause(4000);
          continue;
        }
      }
      return {state:"attention",runUrl,message:"已推送，但部署没有成功。请查看 GitHub Actions 日志。"};
    }
    return waiting;
  } catch { return waiting; }
}
