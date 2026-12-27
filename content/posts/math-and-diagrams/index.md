---
title: "用一条登山路线测试 LaTeX、Mermaid 和 TikZ"
date: 2026-12-27T00:00:00+08:00
draft: false
categories: ["技术写作"]
tags: ["Markdown", "LaTeX", "Mermaid", "TikZ"]
description: "从湖边到山脊有多远？用同一个例子演示行内公式、行间公式、流程图、图片和 TikZ 几何图的写法。"
---

地图上，从湖边到山脊的水平距离是 2.4 公里，高差是 700 米。假如沿直线爬坡，要走多远？用这道小题试试在 Markdown 里写公式、画流程图和标注几何图。

<!--more-->

## 先看路线

![雪山和湖泊前，一只系蓝围巾的小猫在山坡上用电脑](lake.webp "从湖边望向山脊 · 路线示意配图")

这张图和文章放在同一个目录。点击图片可放大，点击右上角的「复制」可复制包含相对路径和图注的 Markdown 插图语句。

## 行内公式

先统一单位。水平距离记作 $d=2.4\,\mathrm{km}$，高差记作 \(h=700\,\mathrm{m}=0.7\,\mathrm{km}\)。两条直角边已知，斜边长度就是 $s=\sqrt{d^2+h^2}$。

简短的量可以放在句子里。用 `$d=2.4\,\mathrm{km}$` 或 `\(h=0.7\,\mathrm{km}\)` 都可以，反引号里的内容会保留原样。

## 行间公式

把计算过程单独列出来，等号对齐后更容易检查每一步。

$$
\begin{aligned}
s &= \sqrt{d^2+h^2} \\
  &= \sqrt{2.4^2+0.7^2}\,\mathrm{km} \\
  &= \sqrt{6.25}\,\mathrm{km} \\
  &= 2.5\,\mathrm{km}.
\end{aligned}
$$

坡度是高差与水平距离的比值。坡角则要用反正切函数来求。

\[
\tan\theta=\frac{h}{d}=\frac{7}{24},
\qquad \theta\approx 16.26^\circ .
\]

上面的两组公式分别使用 `$$ … $$` 和 `\[ … \]`。需要对齐时，在公式里套上 `aligned` 环境，用 `&` 标出对齐位置，`\\` 换行。

## Mermaid 流程图

地图上如果有折返弯，只用起点和终点来计算，就会漏掉中间的路程。先看手里有哪些数据，再选择算法。

```mermaid
flowchart TD
  A[读取路线数据] --> B{有轨迹点吗？}
  B -->|有| C[逐段计算距离]
  C --> D[将各段长度相加]
  B -->|没有| E[计算直线距离]
  D --> F[路线长度估计值]
  E --> G[路线长度下界]
  classDef result fill:#e2f3ed,stroke:#349476,color:#155946
  class F,G result
```

这里用的是 `mermaid` 代码块。`flowchart TD` 表示从上向下展开，菱形中的问题决定下一步走哪条分支。

## TikZ 几何图

把两地放进同一个竖直剖面。蓝色实线是我们算出的直线距离，水平和竖直方向的虚线是它的两个分量。

```tikz {title="从湖边到山脊的直角三角形，水平距离 2.4 公里，高差 0.7 公里，斜边长 2.5 公里"}
\begin{tikzpicture}[x=4cm,y=4cm,line cap=round,line join=round]
  \definecolor{lake}{HTML}{2466C6}
  \definecolor{ink}{HTML}{203755}
  \coordinate (A) at (0,0);
  \coordinate (B) at (2.4,0);
  \coordinate (C) at (2.4,0.7);

  \fill[blue!6] (A) -- (B) -- (C) -- cycle;
  \draw[ink!65,dashed,thick] (A) -- (B) -- (C);
  \draw[ink!70] (2.32,0) -- (2.32,0.08) -- (2.4,0.08);
  \draw[lake,line width=1.5pt] (A) -- (C)
    node[midway,above=5pt,sloped] {$s=2.5\,\mathrm{km}$};
  \draw[lake,thick] (0.55,0) arc[start angle=0,end angle=16.26,radius=2.2cm];
  \node[lake] at (0.72,0.10) {$\theta$};
  \node[ink,below=6pt] at (1.2,0) {$d=2.4\,\mathrm{km}$};
  \node[ink,right=5pt] at (2.4,0.35) {$h=0.7\,\mathrm{km}$};
  \fill[lake] (A) circle (2pt) node[above left,ink] {湖边};
  \fill[lake] (C) circle (2pt) node[above,ink] {山脊};
\end{tikzpicture}
```

这里使用 `tikz` 代码块。横轴和纵轴的比例相同，图上的坡角与计算结果一致。改变坐标时，也要同步修改标注和圆弧的角度。

## 核对结果

| 量 | 计算方式 | 结果 |
| :--- | :--- | ---: |
| 直线距离 | $\sqrt{d^2+h^2}$ | $2.5\,\mathrm{km}$ |
| 平均坡度 | $h/d\times100\%$ | $29.17\%$ |
| 坡角 | $\arctan(h/d)$ | $16.26^\circ$ |

> 2.5 公里是两地之间的直线距离。实际的山路有转弯和起伏，按轨迹逐段求和会更接近真实的路程。

要复用流程图或几何图，点击图右上角的「复制」即可获取绘图源码。公式支持的命令可查阅 [KaTeX 函数表](https://katex.org/docs/supported.html)，绘图语法可参考 [Mermaid 流程图](https://mermaid.js.org/syntax/flowchart.html) 和 [TikZ 路径绘制](https://tikz.dev/tikz-paths)。
