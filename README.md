# 云间笔记

用 Hugo 构建的中文技术博客。内容在 Markdown 文件里，页面、搜索索引、RSS 和站点地图由 Hugo 生成。发布时只需静态文件。

## 在这台电脑上预览

双击 `blog.cmd`，或在 PowerShell 中运行下列命令。

```powershell
Set-Location E:\workbench\codex\note
.\blog.cmd
```

打开[首页](http://127.0.0.1:1313/)或[分类页](http://127.0.0.1:1313/categories/)。保存文章后页面会自动刷新。预览包含草稿，只监听本机地址。按 Ctrl+C 可停止预览。已有预览在运行时，直接使用原来的页面即可。

当前目录的 `.tools/hugo/hugo.exe` 是从 [Hugo v0.173.1 官方发行页](https://github.com/gohugoio/hugo/releases/tag/v0.173.1) 下载并校验过的 Windows x64 标准版。它只留在本机，Git 会忽略它。换电脑时，安装同版本 Hugo 并加入 PATH，或把解压后的程序放回上述目录。其他系统可直接调用 `hugo server -D`。

## 直接在本地网页写笔记

这台电脑已安装 Node.js 22。双击 `blog.cmd` 会同时启动[本地博客](http://127.0.0.1:1313/)和[笔记编辑器](http://127.0.0.1:1314/)。如果 1314 端口被占用，请从博客导航进入实际的编辑地址。单独启动 Hugo 只能预览博客。

1. 点导航栏的「写笔记」，填写标题。分类和标签可以留空。点击输入框可搜索已有选项，输入新名称后按回车即可添加。标签支持连续勾选或用逗号批量输入，点标签上的 × 可移除。按 Esc 可取消当前搜索。
2. 底部会显示保存位置。新笔记默认使用标题生成目录名，也可以在「更多设置」里指定，例如 `go-channel`。在「系列」中搜索并选择已有系列，或输入名称按回车新建。序号会自动填写，也可手动修改。新笔记默认勾选「草稿」，本地预览可见，正式构建时跳过。
3. 单击「保存」或按 Ctrl+S，会创建 `content/posts/go-channel/index.md` 并生成 YAML 文件头。图片可从工具栏选取或粘贴到正文，保存时写入同一目录。支持单张 8 MB 以内的 PNG、JPEG、GIF 和 WebP。新写的 TikZ 图在保存后编译，只保存自己信任的 TeX 源码。
4. 进入已有文章点「编辑」，或从编辑器左侧选择笔记。改标题不会移动原文件。旧的单文件 `.md` 可原地编辑，插图请用 Markdown 链接。编辑器读取本项目的 YAML 文件头，保留日期、简介等额外字段。若文件在别处有修改，保存会提示冲突，请先复制保留未保存的正文再重新打开。
5. 只想留在本机时点「保存」。准备公开这篇文章时点「一键发布」，编辑器会取消草稿、保存并推送，详见下方的发布说明。
6. 打开已保存的笔记，点标题右侧的「删除」。默认只移至本地回收站，线上文章不变。已发布的笔记还可以勾选「同时删除 GitHub 上的文章」，再点「同步删除并部署」。

回收站在项目根目录的 `.note-trash/`，只保留上次保存的版本。独立目录的配图随笔记一起移动，共用目录只移走选中的 Markdown 文件。可以点「撤销」或从左侧列表底部的「回收站」恢复。原位置已有同名内容时，编辑器会保留回收站中的副本。恢复只影响本地，已撤下的文章需要再次点击「一键发布」才能上线。

写正文时可用「编辑」「分栏」「预览」切换布局，窄屏下在编辑和预览之间切换。浏览器只把正文发送给本机的 Hugo 做临时预览。

编辑器在 `scripts/editor/`，使用随项目附带的 [yaml 2.9.1](scripts/editor/vendor/yaml-LICENSE) 解析文件头，不用安装 npm 依赖。运行 `node --test scripts/editor/notes.test.mjs` 可检查文件保存和本地接口。

## 用文本编辑器写第一篇文章

在项目目录打开另一个终端。

```powershell
.\blog.cmd new content posts/hello.md
```

用编辑器打开 `content/posts/hello.md`。保留自动生成的时间，填写标题和正文，按需添加分类和标签。下面是一份可以直接修改的内容。

```markdown
---
title: "我的第一篇笔记"
date: 2026-01-01T10:00:00+08:00
draft: true
categories: []
tags: ["博客", "Markdown"]
---

这一段显示在文章列表里。

<!--more-->

## 今天学到了什么

正文从这里开始。
```

- 本地检查完成后，把 `draft: true` 改为 `draft: false`。正式构建跳过草稿和未来日期的文章。到达发布日期后需重新构建。
- `categories` 可以填一个或多个分类。填写新名称会自动创建对应页面。每个分类按时间倒序展示最近 5 篇，点击「查看全部」可按年份阅读。首页总数按文章去重。
- 新增分类默认使用文件夹图标。若需要品牌图标，可放入 `static/icons/`，文件名与分类网址最后一段一致，例如 `go.svg`。
- 需要配图时，可用 `content/posts/hello/index.md` 和同目录的 `example.png`，正文中写 `![图片说明](example.png)`。同一文章只选一种文件组织方式。
- 按 `/` 或 Ctrl+K 打开全文搜索，支持多个关键词，以空格分隔。按上下键选择，回车进入文章，Esc 关闭。索引只在打开搜索时加载。

## 公式、图片和绘图

可以在[本地编辑器](http://127.0.0.1:1314/)中新建草稿，试写下方的 Markdown 示例。单击独立图片、流程图或 TikZ 图可放大查看，按 Esc 返回文章。

| 内容 | 在 Markdown 里怎么写 |
| --- | --- |
| 行内公式 | `$a^2+b^2=c^2$` 或 `\(a^2+b^2=c^2\)`。在正文中展示代码、金额等含美元符号的原文时可用反引号包裹 |
| 行间公式 | 用 `$$` 和 `$$` 或 `\[` 和 `\]` 包住整段公式，起止标记各占一行，公式段落前后留空行。多行对齐可用 `aligned` |
| 本地图片 | 将图片放在文章的 `index.md` 旁边，单独一段写 `![图片替代文字](lake.webp "可选的图注")` |
| Mermaid 与 TikZ | 在正文顶层分别用下方两种代码块。点击图右上角的「复制」即可复制绘图源码 |

普通配图右上角的「复制」会复制 Markdown 插图语句，保留原始相对路径、替代文字和图注。复制操作需要浏览器允许写入剪贴板，推荐使用 HTTPS 或本机预览。

````markdown
```mermaid
flowchart LR
  A[湖边] --> B[山脊]
```

```tikz {title="从湖边指向山脊的箭头"}
\begin{tikzpicture}
  \draw[->,thick] (0,0) node[left] {湖边} -- (3,1) node[right] {山脊};
\end{tikzpicture}
```
````

[Hugo](https://gohugo.io/functions/transform/tomath/) 在构建时生成公式，支持范围见 [KaTeX 函数表](https://katex.org/docs/supported.html)。[Mermaid](https://mermaid.js.org/config/usage.html) 在浏览器里运行，需要 JavaScript。KaTeX 0.18.4 的样式和字体、Mermaid 13.0.0 的脚本及各自许可放在 `static/vendor/`，仅在用到的页面加载。

### 修改 TikZ 图

1. 这台电脑已测试 Node.js 22 和 TeX Live 2025。换电脑编辑新图时，确保 `node`、`xelatex` 和 [`dvisvgm`](https://dvisvgm.de/Manpage/) 可用，TeX 已安装 standalone、TikZ、xeCJK 和 Fandol 字体。只编译自己信任的 TeX 源码。
2. 在 `tikz` 代码块中写完整的 `tikzpicture` 环境。脚本会添加文档头和常用绘图库。使用 `.\blog.cmd` 预览时，保存后自动生成 SVG。也可以单独运行 `.\blog.cmd tikz`，其他系统用 `node scripts/tikz.mjs`。编译错误会显示在终端。
3. 将 `assets/tikz/` 中对应的 SVG 和文章一起提交。图以源码摘要命名，修改源码会生成新文件。运行 `node scripts/tikz.mjs --check` 可检查有无缺失的图片，GitHub Pages 工作流也会执行这一步。已有 SVG 可直接用 Hugo 构建，读者无须安装 TeX。

## 组织系列与阅读

编辑器给新系列从 1 开始编号。选择已有系列时，编辑器会把本地草稿也算在内，取该系列的最大序号加 1。如果整个系列都没有序号，就按已有篇数加 1。重新打开已保存的笔记会保留原序号，清空系列会同时清空序号。

给同一系列的文章添加以下两个字段，每篇设置不同的顺序号。可以直接在文章头部的 `tags` 下面填写。

```yaml
topics: ["Go 编程笔记"]
topicOrder: 1
```

系列目录和系列内的上一篇、下一篇按 `topicOrder` 排列。每篇建议设置一个系列。普通文章不需要这两个字段，会按发布时间导航。新系列默认展示书本图标，可以参考 `data/topics.yaml` 添加简介和插画。首页展示文章数最多的三个系列。

Markdown 的二、三级标题会自动进入文章目录，代码围栏后注明语言即可开启相应的语法高亮。目录在手机上可以折叠。阅读页提供进度条、字号调整、代码与分享链接复制、收藏和相关阅读。复制功能需要浏览器允许访问剪贴板，推荐使用 HTTPS 或本机预览。

| 页面 | 主要操作 |
| --- | --- |
| [首页](http://127.0.0.1:1313/) | 进入精选系列、浏览最新文章、切换有更新的月份，点蓝色日期查看当天文章 |
| [文章](http://127.0.0.1:1313/posts/) | 按分类和时间筛选，切换摘要或紧凑视图，每页显示 10 篇 |
| [收藏](http://127.0.0.1:1313/posts/?saved=1) | 点击文章的书签图标加入或移除。收藏、列表模式、字号和主题保存在当前浏览器中，清除站点数据后会丢失 |
| [系列](http://127.0.0.1:1313/topics/) | 查看各系列的章节，按顺序阅读 |
| [归档](http://127.0.0.1:1313/archives/) | 在年度日历内切换年份、点选有更新的日期，展开或折叠下方的年度列表 |
| [标签](http://127.0.0.1:1313/tags/) | 筛选标签、按名称或文章数排序，在详情中查看相关标签 |
| [关于](http://127.0.0.1:1313/about/) | 查看作者介绍、自动统计的篇数和字数、关注方向和订阅链接 |

搜索索引 `/index.json` 包含正文，RSS `/index.xml` 只收录最近 30 篇文章。日期、字数和篇数均在构建时计算。

## 改成自己的博客

| 想改什么 | 修改位置 |
| --- | --- |
| 站名、简介、域名、每组显示篇数 | `hugo.toml` 中的 `title`、`params.description`、`baseURL`、`params.previewCount` |
| 作者、个人介绍 | 修改 `hugo.toml` 的 `params.author` 和 `content/about.md`。可选填 `params.github`、`params.email`，只填写愿意公开的信息 |
| 新文章模板 | `archetypes/default.md` |
| 首页和分类页 | `layouts/home.html` 和 `content/categories/_index.md` |
| 导航、分类模板 | `layouts/_partials/header.html`、`layouts/_partials/categories.html` |
| 主题颜色、间距、移动布局 | `assets/site.css` 和 `assets/blog.css` |
| 站点标志、日夜插画和系列插画 | `static/cat.svg` 和 `assets/images/` |

### 可选评论

默认不加载第三方评论。需要时，可在 [Giscus 配置页](https://giscus.app/zh-CN) 选择自己的公开 GitHub 仓库，按页面指引启用 Discussions 和 Giscus 应用，再选评论分类。将生成的 `data-repo`、`data-repo-id`、`data-category`、`data-category-id` 四个公开值分别填入 `hugo.toml` 的 `[params.giscus]`。只在生产构建且四项齐全时加载。评论按文章路径关联，修改文章网址会影响对应关系。

## 发布

### 同步撤下已发布的文章

编辑器根据 Git 发布记录和文件路径识别文章。改过标题或重新勾选草稿后，原来的线上文章仍可撤下。勾选同步删除后，编辑器会核对远端 `main` 与确认时的版本，在临时目录里构建撤下后的站点。提交仅删除该文章和独立目录中线上正文引用的配图，保留 Git 历史。其他笔记和本地站点改动不会随之提交。

推送成功后，本地笔记移入回收站，GitHub Actions 自动重新部署 Pages。可以点「查看部署」检查进度。推送未确认时，本地笔记会保留。如果推送成功但部署失败，旧页面可能仍然可见，请在 GitHub Actions 检查本次工作流并重试。

### 在本地编辑器一键发布

目标是公开仓库 [skyang1/skyang-note](https://github.com/skyang1/skyang-note) 的 `main` 分支和 [GitHub Pages 站点](https://skyang1.github.io/skyang-note/)。启动 `blog.cmd`，在编辑器中打开要发布的文章，点击右上角「一键发布」。

1. 编辑器把当前笔记保存为正式文章。它会核对 Git 仓库、分支、暂存区和远端版本，在临时目录按线上路径构建 Hugo，再提交和推送。即使推送失败，本地保存也会保留。
2. **本次公开的内容包括当前笔记、引用的同目录配图、对应 TikZ 图和站点源码。** 站点源码包括页面模板、主题资源、关于页、配置、脚本、说明和工作流。其他笔记、本地工具和 `public/` 不会被批量加入。已上线的文章仍然保留，重新勾选「草稿」仅修改本地文件，不会撤回历史发布。
3. [GitHub Actions](https://github.com/skyang1/skyang-note/actions/workflows/pages.yml) 收到推送后构建并部署静态站点。编辑器跟踪本次提交对应的工作流，成功后可点击「查看线上文章」。首次部署可能需要几分钟。重复发布相同内容不会创建空提交。

首次启用 Pages 时，本地服务会尝试通过 Git 凭据管理器使用 `skyang1` 的 GitHub 登录。请确保该账号能推送代码和工作流，提交使用本机 Git 已配置的姓名和邮箱。无需在笔记、配置或网页中粘贴令牌。如果 GitHub 拒绝启用 Pages，请在[仓库 Pages 设置](https://github.com/skyang1/skyang-note/settings/pages)中把 **Source** 设为 **GitHub Actions**，再点一次「一键发布」。

已有其他暂存文件或本地与远端历史不一致时，编辑器会停止发布，请先核对 Git 状态。若提示已提交但推送失败，修复登录或网络问题后重新发布同一篇。可以用 `node --test scripts/editor/notes.test.mjs scripts/editor/publish.test.mjs` 在临时目录测试保存和发布，测试不会连接真实仓库。

### 部署到自己的服务器或其他静态托管

把 `hugo.toml` 中的 `baseURL` 改成实际站点地址，保留结尾的斜线。也可以在构建时指定地址。

```powershell
.\blog.cmd --minify --cleanDestinationDir --baseURL "https://blog.example.com/"
```

把示例地址换成自己的域名。若托管在子路径下，请写完整路径，例如 `https://example.com/note/`。将生成的 `public/` 目录内容同步到目标位置。此目录只存放构建结果，重新构建时会清理旧文件。不要在里面手写文章。请通过 HTTP 预览，直接双击 `index.html` 无法正确加载站内资源和搜索。

## 参考和素材

页面组织参考[探索云原生首页](https://www.lixueduan.com/)、[分类页](https://www.lixueduan.com/categories/)和[精选系列](https://www.lixueduan.com/topics/)。该站使用 Hugo 和 FixIt。本项目使用自定义 Hugo 模板和样式。

- [Hugo 分类与标签](https://gohugo.io/content-management/taxonomies/)、[模板结构](https://gohugo.io/templates/types/)、[发布到 GitHub Pages](https://gohugo.io/host-and-deploy/deploy-to-github-pages/)
- 技术图标来自 [Devicon v2.17.0](https://github.com/devicons/devicon/tree/v2.17.0)，附带 [MIT 许可](static/icons/devicon-LICENSE.txt)，相关商标属于各自权利人。
- 页头和系列插画由内置 image_gen 生成。[完整提示词](docs/illustration-prompt.txt)随项目保存。Hugo 构建时会把原图转成 WebP。
