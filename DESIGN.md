---
version: alpha
name: BooQ
description: "中文桌面教材阅读与习题会话工具，阅读器与习题答疑使用独立工作区。"
colors:
  primary: "#0d6efd"
  background: "#ffffff"
  text: "#212529"
typography:
  sans:
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'
omitted:
  - section: spacing
    reason: "沿用 src/styles/main.css 中的现有布局；本轮不改布局数值。"
  - section: rounded
    reason: "沿用现有按钮和面板样式；本轮不改圆角。"
components:
  directory: {}
---

# BooQ Design System

## Overview

面向中文教材阅读与练习的 Windows 桌面工具。标题栏居中下拉切换教材和习题，保留两边状态。当前需求以简体中文交互为依据，不引入新的市场、语言或视觉风格。

## Colors

运行时颜色唯一来源是 `src/styles/main.css` 的 `:root` 与 `[data-theme="dark"]` 变量。以上颜色记录现有浅色主色、背景和文字，不新增独立配色。

## Typography

沿用主样式中的字体栈及当前字号。目录条目允许换行；正文、题干和会话保持可读。

## Layout

书架固定在左侧，下方随视图显示章节目录或习题索引。教材居中阅读，习题会话居中、题干在右，输入框贴底。引用短标签在回复中就地显示，悬停或键盘聚焦展示摘录卡片，点击返回阅读器。

## Elevation & Depth

沿用现有面板、边框及 CSS 变量，引用卡片是锚定到短标签的轻量浮层。

## Shapes

索引复用 `.directory-entry`。会话用左右对齐的消息气泡区分用户和助手，使用现有主题颜色，输入区固定在答疑视图底部。题干下方显示本章题号和切换按钮，分割线划出会话区域。

## Components

| 能力 | 所有者 | 行为与验证 |
| --- | --- | --- |
| 目录与后台任务状态 | `src/modules/directoryManager.ts`、`src-tauri/src/book_jobs.rs` | 普通章节只跳页；习题条目识别所选页段；运行中防止重复提交；状态用现有 `role=status` 区域显示。 |
| 习题与会话缓存 | `src-tauri/src/exercise_ingestion.rs`、`question_conversations.rs` | 完成记录与题库持久化；再次选择复用；错误保留旧结果；历史按题保存。发送时将设置中的身份与当前题干合成一条系统消息。 |
| 题目选择 | `src/modules/questionManager.ts` | 所选习题完成后打开该节首题；常规刷新保留当前题目；切书或删除后的迟到结果无效。 |
| 全局主题与滚动条 | `src/styles/main.css` | 灰色表示停用，绿色表示正常，蓝色表示系统操作，橙色表示需处理，红色表示错误。目录路径等正文沿用主题文字颜色。 |

交互回归检查位于 `tests/directoryManager.test.cjs`、`tests/questionManager.test.cjs` 及后端习题页段测试。真实渲染验收另行进行，静态文档不代表验收通过。

## Do's and Don'ts

- 导入时只建立目录；用户选中某节习题才识别该节。
- 进度说明当前工作；成功仅在后端保存完成后显示。
- 保留旧题库和聊天历史，不在阅读时自动识别全书习题。
- 保持原生按钮键盘交互与已有视觉样式。
