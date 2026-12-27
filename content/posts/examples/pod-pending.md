---
topics: [ "Kubernetes 实战" ]
topicOrder: 3
title: "Pod 一直处于 Pending 状态，如何排查？"
date: 2026-12-20
categories: [ "Kubernetes" ]
tags: [ "故障排查", "调度" ]
draft: false
---

发布一个新版本后，旧副本还在运行，新副本却迟迟没有启动。遇到这种情况，先确认新 Pod 有没有分配到节点。

<!--more-->

## 从事件中找到阻塞点

假设命名空间是 `demo`，Pod 名称是 `web-0`。先看列表里的 NODE，再看详情末尾的 Events。

```bash
kubectl get pod web-0 -n demo -o wide
kubectl describe pod web-0 -n demo
```

## 区分调度和启动问题

如果 NODE 为空，事件又显示 `FailedScheduling`，就顺着事件逐项检查。例如 `Insufficient cpu` 表示调度器找不到有足够可分配 CPU 的节点。这时要比较已有 Pod 申请的资源与节点容量，单看实时利用率很容易误判。

如果已经有节点，检查容器的 Waiting 原因。拉取镜像和挂载卷都发生在分配节点之后。记录事件时间，修正配置后再观察最新一条事件有没有改变。

延伸阅读 · [Kubernetes 调试 Pod](https://kubernetes.io/zh-cn/docs/tasks/debug/debug-application/debug-pods/)
