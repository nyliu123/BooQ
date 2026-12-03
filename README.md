# BooQ - 智能题库生成器

<p align="center">
  <strong>将书（Book）的结尾变成问题（Q）</strong><br>
  书的尽头是题目 —— AI驱动的智能题库生成工具
</p>

<p align="center">
  <a href="#功能特性">功能特性</a> •
  <a href="#安装说明">安装说明</a> •
  <a href="#使用指南">使用指南</a> •
  <a href="#技术架构">技术架构</a> •
  <a href="#开发指南">开发指南</a>
</p>

---

## 简介

**BooQ** 是一款基于 AI 的智能题库生成工具，可以将任何 PDF 课本转化为带有 AI 生成答案的交互式题库。它能够：

- 📖 **阅读和学习** - 上传大学课本 PDF，自动识别和学习内容
- 🔍 **智能提取** - 提取书中的例题、课后习题
- 🤖 **AI 解答** - 基于课本知识点，为所有题目生成详细答案
- 📚 **题库管理** - 整理成结构化的题库和答案册

## 功能特性

### 📁 文件管理
- 支持 PDF、Word、PPT、TXT 文件上传
- 文件书架管理（上传、重命名、复制、删除）
- 智能哈希存储，避免重复文件

### 👁️ 文件预览
- **源文件模式** - 原始文件预览
- **Markdown 模式** - OCR 识别后的 Markdown 格式
- **代码模式** - 查看 Markdown 源码
- 翻页控制、页码跳转
- 导入 PDF 后自动建立章节页码索引；选中文件后可在书架下方的“章节目录”点击跳转
- 从第一页向后检查页首的前两个可见字符是否为“目录”（忽略 Markdown 标记和空白）；本地 OCR 只读取页面顶部区域，找到后从该页开始逐页识别完整目录
- 目录中的“参考文献”条目作为结束标志；未出现时，在目录条目结束、进入正文处停止。数字页码书签仅用于核对印刷页码与 PDF 页码的偏移，不再用于跳过目录查找
- 印刷页码和 PDF 页码分别保存；无法确认对应关系时，可校正“PDF 页码 − 印刷页码”，不自动猜测跳转位置

### 🤖 AI 分析
- **三层分析机制**：
  1. 分析有答案例题 - 收录和学习
  2. 分析无答案例题 - 参考知识点解答
  3. 分析课后习题 - 匹配知识点生成答案
- RAG 检索增强，构建知识库
- 支持多模型配置，智能体工作流

### 🎨 界面设计
- 左中右三栏布局（VS Code 风格）
- 自定义窗口控件（最小化、最大化、关闭）
- 白天/夜间/跟随系统 主题切换
- 简洁现代的 UI 设计

## 安装说明

### 环境要求

- **Node.js** >= 18.0
- **Rust** >= 1.70
- **pnpm** 或 **npm**

### 安装步骤

1. **克隆仓库**
```bash
git clone https://github.com/yourusername/BooQ.git
cd BooQ
```

2. **安装依赖**
```bash
npm install
```

3. **开发模式运行**
```bash
npm run tauri dev
```

4. **构建发布版本**
```bash
npm run tauri build
```

### 生成的可执行文件
- Windows: `src-tauri/target/release/BooQ.exe`
- macOS: `src-tauri/target/release/bundle/macos/BooQ.app`
- Linux: `src-tauri/target/release/bundle/deb/BooQ.deb`

## 使用指南

### 1. 上传文件
点击左侧书架上方的 **+** 按钮，选择要上传的课本文件（支持 PDF、Word、PPT、TXT）。

### 2. 预览文件
点击左侧文件列表中的文件，中间预览区会显示文件内容。可以使用底部的翻页控制浏览不同页面。

### 3. 配置 AI 模型
点击右上角 **⚙️ 设置** 按钮：
- 添加你的 AI 模型（支持 OpenAI、DeepSeek、智谱等）
- 配置不同阶段使用的模型（阅读、分析、解题）

#### 本地 OCR 部署
打开 **设置 → 工具部署 → 推荐本地 OCR**，点击“一键部署并启用”。首次需要可用的 Python、uv、网络及 NVIDIA 显卡，安装独立 Python 3.12 环境、CUDA 13.0 版 PyTorch 和固定版本的官方 Hugging Face 模型：
- [PaddleOCR-VL-1.6](https://huggingface.co/PaddlePaddle/PaddleOCR-VL-1.6)：0.9B 文字、表格和公式识别。
- [PP-DocLayoutV3](https://huggingface.co/PaddlePaddle/PP-DocLayoutV3_safetensors)：版面分析，默认在 CPU 上运行。

部署页提供实时日志、取消部署、启用开关、当前页试识别及“释放显存”。模型仅在识别时加载，APP 关闭时结束它启动的 OCR 进程，不安装常驻系统服务。部署目录默认位于应用数据目录的 `local-ocr`；模型及依赖保留用于下次运行。清单位于 `src-tauri/resources/local_ocr/manifest.json`，固定模型提交版本并控制页面分辨率、批量及生成长度。

本地 OCR 默认按 8 个版面文本块批量识别，正文仍保留 4096 token 上限和原有清晰度。目录页首检查跳过版面分析，最多生成 16 token，仅用于判断开头是否为“目录”。已有页面缓存继续复用。

启用后，本地 OCR 优先用于页面转换、题目提取和目录识别；失败会直接显示错误，不会静默切换到其他识别器。模型下载完成后，识别过程离线运行；需要重建旧目录时点击“重新识别目录”。OCR 模型不代替题目分析/解题所需的 AI 模型配置。

### 4. 按需识别章节习题
导入 PDF 后只自动识别目录。用顶栏下拉切换到“习题”，展开左侧“习题索引”，点击其中标为“习题、练习题、复习题、思考题”的条目，才识别所选页段（到下一目录项开始前一页），自动保存题目和独立会话，并打开该节首题。其他章节暂不识别。

- 按顶层题号（如 `1-1`、`1-2` 或 `1.`、`2.`）分题，保留题内小问和跨页续文。
- 每完成一处习题，自动保存题目和独立会话，按来源页码顺序展示；已经完成的页段不会重复提取，再次点击或重启 APP 后直接读取缓存；兼容已有题库和会话。
- 自动识别进度显示在“章节目录”，可以点击“停止自动识别”；停止时保留已经保存的结果，等待当前页返回后不再继续。
- 无法确认页码偏移时先校正“PDF 页码 − 印刷页码”，保存后自动继续提取。
- 点击书架里已经选中的文件不会重载预览、重置页码或重新读取题库。

### 5. 每题独立会话
右侧输出区可用“上一题 / 下一题”切换，每道题的消息历史分别保存。

- 会话创建时只初始化一条系统提示词，包含该题题干、章节和来源页码，不自动调用解题模型。
- 后续发送只增加用户和助手消息，不重复追加系统提示词。聊天 API 使用该会话的历史上下文，每次请求中的系统消息仍只有一条。
- 发送失败时保留输入；中文输入法确认文字不会误发送，支持 Ctrl+Enter 发送。
- PDF 习题助手可按目录标题、印刷页码或 PDF 页码查阅当前教材。查阅的页面会作为图片发送给所选视觉模型；文字模型使用本地 OCR。
- 回复使用设置里选择的解题模型。没有配置模型时，题目和会话仍可自动建立，但聊天会提示先配置模型。
- 会话输入区在答疑视图底部，默认 Enter 发送、Shift + Enter 换行。常规设置可切换发送方式并自定义助手身份，当前题干自动生成。
- 使用支持版面识别的 OCR 转换 PDF 或提取习题时，识别到的图块保存在教材的 `markdown/images/` 下，按目录项建子目录。Markdown 使用相对链接。

- 自动目录查找检查前 24 个 PDF 页。未识别到目录时，可重试、指定目录起始页或取消；目录漏列习题时，点选章节会检查章末最多四页，并提示未找到的范围。
- “Markdown文件”内用右上角图标切换预览和代码。
- 助手可以在回复中引用本轮查阅的教材内容。悬停或聚焦页码标签可看摘录，点击标签或卡片跳转至教材。图片来源标出模型定位的区域，文字来源高亮匹配的识别文本。
- 题库保存在文件存储目录的 `questions/all_questions.json`，每题会话保存在 `questions/conversations/`。重新打开已有会话不会改写系统提示词或清空历史。

## 技术架构

### 前端
- **TypeScript** - 类型安全的 JavaScript
- **HTML/CSS** - 原生 Web 技术
- **Bootstrap Icons** - 图标库
- **KaTeX** - 数学公式渲染
- **Marked** - Markdown 解析

### 后端
- **Rust** - 高性能系统编程语言
- **Tauri** - 跨平台桌面应用框架
- **lopdf** - PDF 文件处理
- **reqwest** - HTTP 客户端

### AI 能力
- 支持 OpenAI API 兼容接口
- RAG（检索增强生成）系统
- 多模型智能体工作流

## 开发指南

### 项目结构
```
BooQ/
├── index.html              # 主页面
├── package.json            # Node.js 配置
├── vite.config.ts          # Vite 配置
├── tsconfig.json           # TypeScript 配置
├── src/
│   ├── main.ts             # 前端入口
│   ├── styles/
│   │   └── main.css        # 样式文件
│   └── modules/
│       ├── fileManager.ts      # 文件管理
│       ├── previewManager.ts   # 预览管理
│       ├── questionManager.ts  # 题目管理
│       ├── settingsManager.ts  # 设置管理
│       ├── themeManager.ts     # 主题管理
│       └── contextMenu.ts      # 右键菜单
└── src-tauri/
    ├── Cargo.toml          # Rust 配置
    ├── tauri.conf.json     # Tauri 配置
    └── src/
        ├── main.rs         # Rust 入口
        ├── commands.rs     # Tauri 命令
        ├── file_manager.rs # 文件管理
        ├── ai_service.rs   # AI 服务
        ├── ocr_service.rs  # OCR 服务
        ├── rag_service.rs  # RAG 服务
        ├── question_analyzer.rs  # 题目分析
        ├── config.rs       # 配置管理
        └── utils.rs        # 工具函数
```

### 开发命令
```bash
# 安装依赖
npm install

# 开发模式（热重载）
npm run tauri dev

# 构建生产版本
npm run tauri build

# 仅构建前端
npm run build

# 仅构建 Rust 后端
cd src-tauri && cargo build
```

## 配置模型

BooQ 支持多种 AI 模型，以下是常用配置：

### OpenAI
- API URL: `https://api.openai.com/v1/chat/completions`
- 模型: `gpt-4-turbo-preview` 或 `gpt-3.5-turbo`

### DeepSeek
- API URL: `https://api.deepseek.com/v1/chat/completions`
- 模型: `deepseek-chat`

### 智谱 AI
- API URL: `https://open.bigmodel.cn/api/paas/v4/chat/completions`
- 模型: `glm-4`

### 通义千问
- API URL: `https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions`
- 模型: `qwen-turbo`

## 许可证

本项目采用 [MIT License](LICENSE) 许可证。

## 致谢

- [Tauri](https://tauri.app/) - 跨平台桌面应用框架
- [Bootstrap Icons](https://icons.getbootstrap.com/) - 图标库
- [KaTeX](https://katex.org/) - 数学公式渲染
- [PDF.js](https://mozilla.github.io/pdf.js/) - PDF 渲染引擎

---

<p align="center">
  Made with ❤️ by BooQ Team
</p>
