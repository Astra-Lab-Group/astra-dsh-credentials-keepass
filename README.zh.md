---
description: "astra-dsh-credentials 的 KeePassXC 保险库后端。"
kind: "package-reference"
---

# astra-dsh-credentials-keepassxc

[English](README.md) | 中文

## 概述

`astra-dsh-credentials` 的 KeePassXC 保险库后端：本地保险库作为同步凭据层背后的存储来回答凭据查询。

## 目录

- 模型体验
- 已知限制与延后工作

## 开发备注

独立仓库开发：用仓库的标准工作流构建与测试（`pnpm run build`、`pnpm run test`）；循环流程见包 README。

## 模型体验

无，因为保险库后端在任何请求被构造之前就回答了凭据查询。

#### KV Cache 效应

它向其他层供应机密，从不进入模型上下文；查询失败表现为配置错误，而不是提示词文本。

## 已知限制与延后工作

- **只是后端** —— 保险库条目与提供方链归 `astra-dsh-credentials` 和 vault-entry 包所有；本包在该接口之后实现一个后端。
- **构造上同步** —— 插件静态加载，以免为了动态 import 而弯折同步凭据接缝。
