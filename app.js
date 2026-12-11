(() => {
  "use strict";

  const DB_NAME = "zhixu-ai-notes";
  const DB_VERSION = 1;
  const SEED_CONTENT_VERSION = 2;
  const MAX_FILE_SIZE = 30 * 1024 * 1024;
  const MAX_EXTRACTED_CHARS = 160000;
  const CATEGORY_ORDER = [
    "人工智能应用理论",
    "模型与实践",
    "开发工具",
  ];

  const refs = {
    appContent: document.querySelector("#appContent"),
    contentScroll: document.querySelector(".content-scroll"),
    pageCrumb: document.querySelector("#pageCrumb"),
    globalSearch: document.querySelector("#globalSearch"),
    noteNavCount: document.querySelector("#noteNavCount"),
    categoryNav: document.querySelector("#categoryNav"),
    storageText: document.querySelector("#storageText"),
    mobileBackdrop: document.querySelector("#mobileBackdrop"),
    sidebarClose: document.querySelector("#sidebarClose"),
    menuButton: document.querySelector("#menuButton"),
    addNoteButton: document.querySelector("#addNoteButton"),
    profileButton: document.querySelector("#profileButton"),
    quickFileInput: document.querySelector("#quickFileInput"),
    noteEditorDialog: document.querySelector("#noteEditorDialog"),
    noteForm: document.querySelector("#noteForm"),
    editorEyebrow: document.querySelector("#editorEyebrow"),
    editorTitle: document.querySelector("#editorTitle"),
    noteTitle: document.querySelector("#noteTitle"),
    noteContent: document.querySelector("#noteContent"),
    editorPreview: document.querySelector("#editorPreview"),
    noteCategory: document.querySelector("#noteCategory"),
    noteTags: document.querySelector("#noteTags"),
    noteSummary: document.querySelector("#noteSummary"),
    editorDropZone: document.querySelector("#editorDropZone"),
    editorFileInput: document.querySelector("#editorFileInput"),
    editorAttachments: document.querySelector("#editorAttachments"),
    saveNoteButton: document.querySelector("#saveNoteButton"),
    noteDetailDialog: document.querySelector("#noteDetailDialog"),
    detailHeader: document.querySelector("#detailHeader"),
    noteDetailBody: document.querySelector("#noteDetailBody"),
    noteDetailFooter: document.querySelector("#noteDetailFooter"),
    fileDetailDialog: document.querySelector("#fileDetailDialog"),
    fileDetailHeader: document.querySelector("#fileDetailHeader"),
    fileDetailBody: document.querySelector("#fileDetailBody"),
    fileDetailFooter: document.querySelector("#fileDetailFooter"),
    settingsDialog: document.querySelector("#settingsDialog"),
    learnerName: document.querySelector("#learnerName"),
    saveSettingsButton: document.querySelector("#saveSettingsButton"),
    exportBackupButton: document.querySelector("#exportBackupButton"),
    importBackupButton: document.querySelector("#importBackupButton"),
    backupFileInput: document.querySelector("#backupFileInput"),
    resetDataButton: document.querySelector("#resetDataButton"),
    confirmDialog: document.querySelector("#confirmDialog"),
    confirmTitle: document.querySelector("#confirmTitle"),
    confirmMessage: document.querySelector("#confirmMessage"),
    toastRegion: document.querySelector("#toastRegion"),
  };

  const state = {
    db: null,
    notes: [],
    files: [],
    settings: { learnerName: "AI 学习者" },
    view: "dashboard",
    category: "全部",
    query: "",
    notesLayout: "grid",
    editingId: null,
    editorExistingFiles: [],
    editorPendingFiles: [],
    editorRemovedFileIds: [],
    activeFileId: null,
    saving: false,
  };

  if (window.pdfjsLib) {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = "./vendor/pdf.worker.min.js";
  }

  const viewLabels = {
    dashboard: "课程总览",
    notes: "全部笔记",
    files: "文档资料库",
    summaries: "重点总结",
    path: "已学内容",
  };

  const categoryClasses = {
    人工智能应用理论: "cat-theory",
    模型与实践: "cat-model",
    开发工具: "cat-dev",
  };

  const noteSymbolClasses = ["", "warm", "green", "purple"];

  function uid() {
    if (globalThis.crypto && typeof globalThis.crypto.randomUUID === "function") {
      return globalThis.crypto.randomUUID();
    }
    return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function icon(name) {
    return `<svg aria-hidden="true"><use href="#i-${name}"></use></svg>`;
  }

  function escapeHTML(value = "") {
    return String(value).replace(
      /[&<>"']/g,
      (character) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#039;",
        })[character],
    );
  }

  function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function renderInlineMarkdown(value) {
    let output = value;
    output = output.replace(/`([^`]+)`/g, "<code>$1</code>");
    output = output.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    output = output.replace(/__([^_]+)__/g, "<strong>$1</strong>");
    output = output.replace(/(^|[\s(])\*([^*\n]+)\*/g, "$1<em>$2</em>");
    output = output.replace(
      /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
      '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>',
    );
    return output;
  }

  function markdownToHTML(markdown = "") {
    const codeBlocks = [];
    let source = String(markdown).replace(/\r\n?/g, "\n");
    source = source.replace(/```([a-zA-Z0-9_-]*)\n?([\s\S]*?)```/g, (_match, language, code) => {
      const token = `@@ZHI_XU_CODE_${codeBlocks.length}@@`;
      codeBlocks.push(
        `<pre><code${language ? ` class="language-${escapeHTML(language)}"` : ""}>${escapeHTML(
          code.replace(/\n$/, ""),
        )}</code></pre>`,
      );
      return `\n${token}\n`;
    });

    const lines = escapeHTML(source).split("\n");
    const output = [];
    let listType = null;
    let inBlockquote = false;

    const closeList = () => {
      if (listType) {
        output.push(`</${listType}>`);
        listType = null;
      }
    };

    const closeBlockquote = () => {
      if (inBlockquote) {
        output.push("</blockquote>");
        inBlockquote = false;
      }
    };

    for (const rawLine of lines) {
      const line = rawLine.trimEnd();
      const trimmed = line.trim();

      if (/^@@ZHI_XU_CODE_\d+@@$/.test(trimmed)) {
        closeList();
        closeBlockquote();
        const codeIndex = Number(trimmed.match(/\d+/)?.[0]);
        output.push(codeBlocks[codeIndex] || "");
        continue;
      }

      if (!trimmed) {
        closeList();
        closeBlockquote();
        continue;
      }

      const heading = trimmed.match(/^(#{1,4})\s+(.+)$/);
      if (heading) {
        closeList();
        closeBlockquote();
        const level = Math.min(heading[1].length, 3);
        output.push(`<h${level}>${renderInlineMarkdown(heading[2])}</h${level}>`);
        continue;
      }

      if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
        closeList();
        closeBlockquote();
        output.push("<hr>");
        continue;
      }

      const unordered = trimmed.match(/^[-*+]\s+(.+)$/);
      if (unordered) {
        closeBlockquote();
        if (listType !== "ul") {
          closeList();
          output.push("<ul>");
          listType = "ul";
        }
        output.push(`<li>${renderInlineMarkdown(unordered[1])}</li>`);
        continue;
      }

      const ordered = trimmed.match(/^\d+[.)]\s+(.+)$/);
      if (ordered) {
        closeBlockquote();
        if (listType !== "ol") {
          closeList();
          output.push("<ol>");
          listType = "ol";
        }
        output.push(`<li>${renderInlineMarkdown(ordered[1])}</li>`);
        continue;
      }

      if (trimmed.startsWith("&gt;")) {
        closeList();
        if (!inBlockquote) {
          output.push("<blockquote>");
          inBlockquote = true;
        }
        output.push(
          `<p>${renderInlineMarkdown(trimmed.replace(/^&gt;\s?/, ""))}</p>`,
        );
        continue;
      }

      closeList();
      closeBlockquote();
      output.push(`<p>${renderInlineMarkdown(trimmed)}</p>`);
    }

    closeList();
    closeBlockquote();
    return output.join("");
  }

  function openDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("notes")) {
          const notes = db.createObjectStore("notes", { keyPath: "id" });
          notes.createIndex("updatedAt", "updatedAt");
          notes.createIndex("category", "category");
        }
        if (!db.objectStoreNames.contains("files")) {
          const files = db.createObjectStore("files", { keyPath: "id" });
          files.createIndex("noteId", "noteId");
          files.createIndex("uploadedAt", "uploadedAt");
        }
        if (!db.objectStoreNames.contains("meta")) {
          db.createObjectStore("meta", { keyPath: "key" });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  function storeRequest(storeName, mode, operation) {
    return new Promise((resolve, reject) => {
      const transaction = state.db.transaction(storeName, mode);
      const store = transaction.objectStore(storeName);
      let request;
      try {
        request = operation(store);
      } catch (error) {
        reject(error);
        return;
      }
      transaction.oncomplete = () => resolve(request?.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error || new Error("数据库操作已取消"));
    });
  }

  function dbGetAll(storeName) {
    return storeRequest(storeName, "readonly", (store) => store.getAll());
  }

  function dbPut(storeName, value) {
    return storeRequest(storeName, "readwrite", (store) => store.put(value));
  }

  function dbDelete(storeName, key) {
    return storeRequest(storeName, "readwrite", (store) => store.delete(key));
  }

  function dbGet(storeName, key) {
    return storeRequest(storeName, "readonly", (store) => store.get(key));
  }

  function dbClear(storeName) {
    return storeRequest(storeName, "readwrite", (store) => store.clear());
  }

  function seedNoteContentTheory() {
    return `# 从“会用模型”到“会做系统”

> AI 应用不是“调用一次大模型”，而是围绕真实任务设计数据、上下文、模型、交互、评估和治理的完整闭环。

## 一、人工智能的三层能力

1. **感知与识别**：图像、语音、文本分类，解决“看懂、听懂”的问题。
2. **生成与推理**：大语言模型、图像生成、多模态模型，解决“产出内容、完成推理”的问题。
3. **决策支持**：在规则约束和人工确认下辅助判断，降低复杂任务的处理成本。

## 二、大模型应用的基本链路

\`任务定义 → 数据与知识 → 上下文构造 → 模型调用 → 结果校验 → 产品交付\`

- **任务定义**：先写清输入、输出、成功标准和失败边界。
- **输入整理**：说明上下文、限制条件和可以使用的资料。
- **模型调用**：根据任务能力、成本、延迟和隐私要求选择模型。
- **评估闭环**：准备测试集，持续观察准确性、稳定性、成本和延迟。

## 三、AI 应用落地的关键判断

### 1. 先判断任务是否适合 AI

适合的任务通常有明确输入、可接受容错和可验证结果；高风险、强实时、完全不可解释的任务需要更严格的审核机制。

### 2. 模型能力不是产品能力

模型只提供概率性能力。真正的产品还需要权限控制、引用来源、异常处理、人工确认和数据隐私保护。

### 3. 评估是应用设计的核心

不要只看一次演示效果。应建立覆盖典型场景、边界场景和异常输入的测试集，并记录每次模型或应用变更后的表现。

## 四、课堂关键词

- LLM（大语言模型）
- 多模态模型
- Evaluation（评估）
- Human-in-the-loop（人工确认）

## 五、我的理解

AI 应用课程的终点不是“知道几个模型名称”，而是能把一个真实问题拆成可测量的任务，再选择合适的技术组合，并让结果稳定地进入业务流程。`;
  }

  function seedNoteContentDeepSeek() {
    return `# DeepSeek 接入 Codex：从配置到验证

> 核心目标不是覆盖 Codex 的内置模型，而是用 Codex 的自定义模型供应商机制，把兼容 OpenAI API 的 DeepSeek 接入同一条编程工作流。

## 一、先理解三个配置项

在 Codex 的配置文件中，主要关注：

- \`model\`：本次会话实际使用的模型名称。
- \`model_provider\`：选择哪一个模型供应商。
- \`[model_providers.<id>]\`：定义供应商的名称、接口地址和密钥环境变量。

配置文件通常位于 \`~/.codex/config.toml\`。使用环境变量保存 API Key，不要把真实密钥直接写进笔记或提交到 Git。

## 二、DeepSeek 云端 API 配置示例

\`\`\`toml
model = "deepseek-chat"
model_provider = "deepseek"

[model_providers.deepseek]
name = "DeepSeek"
base_url = "https://api.deepseek.com/v1"
env_key = "DEEPSEEK_API_KEY"
\`\`\`

PowerShell 中可临时设置环境变量：

\`\`\`powershell
$env:DEEPSEEK_API_KEY = "你的 API Key"
codex
\`\`\`

如果修改的是用户级永久环境变量，需要重新打开终端，让 Codex 进程读取到新值。

## 三、本地模型路线

本地部署可使用 Ollama 或 LM Studio 提供 OpenAI 兼容接口，再把 Codex 的 \`base_url\` 指向本机服务。它与云端 API 的差别主要在：

- 数据不上传到外部服务；
- 初次下载和运行需要显存或内存；
- 响应速度、上下文长度和代码能力取决于本机硬件与模型规格。

## 四、验证是否成功

1. 新建一个空目录，启动 \`codex\`。
2. 询问模型名称，或让它解释一个很短的文件。
3. 发起一次只读代码分析，确认请求确实到达目标服务。
4. 再测试代码修改、命令执行和上下文续接。
5. 检查报错时，优先核对 \`base_url\`、模型名、环境变量和接口兼容性。

## 五、常见问题

- **401 / Authentication failed**：环境变量没有进入当前进程，或密钥无效。
- **404**：接口路径通常需要包含 \`/v1\`，也可能与供应商要求不同。
- **模型不存在**：账号可用模型名与 \`model\` 字段不一致。
- **工具调用不稳定**：不同供应商对函数调用、流式响应和上下文缓存的兼容度不同，应先用简单任务验证。

> 配置选项会随 Codex 版本演进，实际部署时以当前官方配置文档和终端报错为准。

官方参考：[Codex 自定义模型供应商](https://developers.openai.com/codex/config-advanced#custom-model-providers)`;
  }

  function seedNoteContentGitHub() {
    return `# GitHub 入门到协作：一条可复用的工作流

> Git 负责在本地记录版本，GitHub 负责远程托管、协作与自动化。先掌握最小闭环，再逐步加入分支、Pull Request 和 Actions。

## 一、最小工作流

\`\`\`bash
git status
git add .
git commit -m "feat: 添加课程笔记页面"
git push
\`\`\`

- \`status\`：先确认哪些文件发生了变化。
- \`add\`：把需要提交的修改加入暂存区。
- \`commit\`：在本地形成一个可回溯的版本。
- \`push\`：把本地提交同步到 GitHub 远程仓库。

## 二、仓库的四个核心概念

1. **Working Tree**：当前正在编辑的文件。
2. **Staging Area**：准备进入下一次提交的修改。
3. **Commit**：带说明和作者信息的历史快照。
4. **Remote**：GitHub 上的远程仓库副本。

## 三、多人协作流程

\`\`\`bash
git switch -c feature/course-notes
git add .
git commit -m "feat: 增加课程文档上传"
git push -u origin feature/course-notes
\`\`\`

推送后在 GitHub 创建 Pull Request：

- 说明改了什么、为什么改；
- 附上测试方式和截图；
- 回应审查意见并继续提交；
- 合并后删除已经完成的分支。

## 四、保持本地分支最新

\`\`\`bash
git switch main
git pull --ff-only
git switch feature/course-notes
git rebase main
\`\`\`

团队若使用合并提交，也可以选择合并主分支；关键是保持提交历史清晰，避免未经确认就强制推送共享分支。

## 五、必须养成的安全习惯

- \`.env\`、API Key、证书和包含隐私的数据不提交。
- 使用 \`.gitignore\` 排除构建产物、依赖目录和本地配置。
- 提交前运行 \`git diff --staged\` 检查内容。
- 密钥一旦进入提交历史，应立即在服务端撤销并更换，而不只是删除文件。

## 六、本次学习结论

从本地修改、提交到远程同步，GitHub 的核心价值是让每一次修改都有记录、可以回溯，也有清晰的协作边界。`;
  }

  function createSeedNotes() {
    const now = Date.now();
    return [
      {
        id: "seed-ai-theory",
        title: "人工智能应用理论：从能力边界到落地方法",
        category: "人工智能应用理论",
        tags: ["AI 基础", "LLM", "应用架构"],
        summary: [
          "AI 应用是数据、模型、上下文、交互、评估和治理共同构成的完整闭环。",
          "人工智能应用能力包括感知识别、生成推理与决策支持三个层次。",
          "落地前要明确输入、输出、成功标准与失败边界。",
          "评估测试集是持续改进模型选择和应用设计的基础。",
        ],
        content: seedNoteContentTheory(),
        seedContentVersion: SEED_CONTENT_VERSION,
        favorite: true,
        createdAt: now - 1000 * 60 * 60 * 24 * 8,
        updatedAt: now - 1000 * 60 * 60 * 24 * 7,
      },
      {
        id: "seed-deepseek-codex",
        title: "把 DeepSeek 接入 Codex：配置与验证",
        category: "模型与实践",
        tags: ["DeepSeek", "Codex", "模型部署"],
        summary: [
          "Codex 通过 `model` 与 `model_provider` 选择本次会话使用的模型和供应商。",
          "自定义供应商需要配置名称、兼容接口地址和 API Key 环境变量。",
          "云端 DeepSeek 与本地模型的差异主要涉及隐私、硬件、速度和能力边界。",
          "部署完成后要依次验证鉴权、模型名、代码分析与工具调用。",
        ],
        content: seedNoteContentDeepSeek(),
        seedContentVersion: SEED_CONTENT_VERSION,
        favorite: true,
        createdAt: now - 1000 * 60 * 60 * 24 * 5,
        updatedAt: now - 1000 * 60 * 60 * 24 * 3,
      },
      {
        id: "seed-github",
        title: "GitHub 入门到协作：一条可复用的工作流",
        category: "开发工具",
        tags: ["Git", "GitHub", "版本控制"],
        summary: [
          "Git 管理本地版本历史，GitHub 承担远程托管、协作与自动化。",
          "最小闭环由 status、add、commit、push 四步组成。",
          "多人协作采用功能分支、Pull Request、审查和合并的流程。",
          "API Key、隐私数据和本地环境配置不得提交到仓库。",
        ],
        content: seedNoteContentGitHub(),
        seedContentVersion: SEED_CONTENT_VERSION,
        favorite: false,
        createdAt: now - 1000 * 60 * 60 * 24 * 3,
        updatedAt: now - 1000 * 60 * 50,
      },
    ];
  }

  async function initialiseData() {
    const seeded = await dbGet("meta", "seeded");
    const contentVersion = await dbGet("meta", "seedContentVersion");
    const seedNotes = createSeedNotes();
    if (!seeded) {
      for (const note of seedNotes) {
        await dbPut("notes", note);
      }
      await dbPut("meta", { key: "seeded", value: true, seededAt: Date.now() });
      await dbPut("meta", {
        key: "seedContentVersion",
        value: SEED_CONTENT_VERSION,
      });
    } else if ((contentVersion?.value || 0) < SEED_CONTENT_VERSION) {
      const existingNotes = await dbGetAll("notes");
      for (const seedNote of seedNotes) {
        const existing = existingNotes.find((note) => note.id === seedNote.id);
        if (!existing) continue;
        await dbPut("notes", {
          ...existing,
          ...seedNote,
          favorite: existing.favorite,
          createdAt: existing.createdAt,
          updatedAt: existing.updatedAt,
        });
      }
      for (const note of existingNotes) {
        if (!CATEGORY_ORDER.includes(note.category)) {
          await dbPut("notes", { ...note, category: "人工智能应用理论" });
        }
      }
      await dbPut("meta", {
        key: "seedContentVersion",
        value: SEED_CONTENT_VERSION,
      });
    }
    const settingsRecord = await dbGet("meta", "settings");
    if (settingsRecord?.value) {
      state.settings = { ...state.settings, ...settingsRecord.value };
    }
    await refreshState();
  }

  async function refreshState() {
    const [notes, files] = await Promise.all([dbGetAll("notes"), dbGetAll("files")]);
    state.notes = notes;
    state.files = files;
    updateNavigationCounts();
    updateStorageText();
  }

  function formatFileSize(bytes = 0) {
    if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function formatDate(timestamp) {
    return new Intl.DateTimeFormat("zh-CN", {
      year: "numeric",
      month: "short",
      day: "numeric",
    }).format(new Date(timestamp));
  }

  function formatShortDate(timestamp) {
    return new Intl.DateTimeFormat("zh-CN", {
      month: "short",
      day: "numeric",
    }).format(new Date(timestamp));
  }

  function formatRelativeDate(timestamp) {
    const date = new Date(timestamp);
    const today = new Date();
    const startToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
    const startDate = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
    const diffDays = Math.round((startToday - startDate) / 86400000);
    if (diffDays === 0) return "今天更新";
    if (diffDays === 1) return "昨天更新";
    if (diffDays > 1 && diffDays < 7) return `${diffDays} 天前更新`;
    return `${formatShortDate(timestamp)} 更新`;
  }

  function formatToday() {
    return new Intl.DateTimeFormat("zh-CN", {
      month: "long",
      day: "numeric",
      weekday: "long",
    }).format(new Date());
  }

  function getFileType(name) {
    const extension = String(name).split(".").pop()?.toLowerCase() || "file";
    return extension === "jpeg" || extension === "jpg" || extension === "png"
      ? extension.toUpperCase()
      : extension.toUpperCase();
  }

  function getCategoryCount(category) {
    return state.notes.filter((note) => note.category === category).length;
  }

  function summaryForNote(note) {
    return Array.isArray(note?.summary) ? note.summary.filter(Boolean) : [];
  }

  function sortByUpdated(items) {
    return [...items].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }

  function matchesQuery(values, query = state.query) {
    if (!query) return true;
    const haystack = values
      .flat()
      .filter((value) => value !== null && value !== undefined)
      .join(" ")
      .toLocaleLowerCase();
    return haystack.includes(query.toLocaleLowerCase());
  }

  function filteredNotes() {
    return sortByUpdated(state.notes).filter((note) => {
      const categoryMatches = state.category === "全部" || note.category === state.category;
      const noteFiles = state.files.filter((file) => file.noteId === note.id);
      return (
        categoryMatches &&
        matchesQuery(
          [
            note.title,
            note.content,
            note.category,
            note.tags || [],
            summaryForNote(note),
            noteFiles.flatMap((file) => [file.name, file.extractedText || ""]),
          ],
          state.query,
        )
      );
    });
  }

  function updateNavigationCounts() {
    refs.noteNavCount.textContent = String(state.notes.length);
    refs.categoryNav.innerHTML = CATEGORY_ORDER.map(
      (category) => `
        <button class="category-link" data-category="${escapeHTML(category)}">
          <span class="dot"></span>
          <span>${escapeHTML(category)}</span>
          <span class="count">${getCategoryCount(category)}</span>
        </button>
      `,
    ).join("");
    document.querySelectorAll("[data-view]").forEach((button) => {
      button.classList.toggle("active", button.dataset.view === state.view);
    });
    refs.pageCrumb.textContent = viewLabels[state.view] || "课程总览";
    document.querySelector(".profile-copy strong").textContent = state.settings.learnerName;
    document.querySelector(".avatar").textContent =
      state.settings.learnerName.trim().slice(0, 1) || "学";
  }

  async function updateStorageText() {
    const fileCount = state.files.length;
    const storedBytes = state.files.reduce((total, file) => total + (file.size || 0), 0);
    refs.storageText.textContent = `${fileCount} 个文件 · ${formatFileSize(storedBytes)}`;
    if (navigator.storage?.estimate) {
      try {
        const estimate = await navigator.storage.estimate();
        if (estimate.usage) {
          refs.storageText.textContent = `${fileCount} 个文件 · 已用 ${formatFileSize(
            estimate.usage,
          )}`;
        }
      } catch {
        // The file-size estimate is sufficient when the Storage API is unavailable.
      }
    }
  }

  function pageHeading(eyebrow, title, description, actions = "") {
    return `
      <div class="page-heading">
        <div>
          <span class="eyebrow">${escapeHTML(eyebrow)}</span>
          <h1>${escapeHTML(title)}</h1>
          <p>${escapeHTML(description)}</p>
        </div>
        ${actions ? `<div class="heading-actions">${actions}</div>` : ""}
      </div>
    `;
  }

  function renderDashboard() {
    const recent = sortByUpdated(state.notes).slice(0, 3);
    const totalSummaryItems =
      state.notes.reduce((total, note) => total + summaryForNote(note).length, 0) +
      state.files.reduce((total, file) => total + (file.summary?.length || 0), 0);
    const heroTarget = recent.find((note) => note.id === "seed-github") || recent[0];
    const recentMarkup = recent.length
      ? recent
          .map(
            (note, index) => `
              <button class="recent-item" data-action="view-note" data-id="${note.id}">
                <span class="note-symbol ${noteSymbolClasses[index % noteSymbolClasses.length]}">${icon(
                  index === 1 ? "route" : index === 2 ? "folder" : "book",
                )}</span>
                <span class="recent-copy">
                  <strong>${escapeHTML(note.title)}</strong>
                  <span>${escapeHTML(note.category)} · ${formatRelativeDate(note.updatedAt)}</span>
                </span>
                ${icon("arrow-right")}
              </button>
            `,
          )
          .join("")
      : `<div class="recent-item"><span class="recent-copy"><strong>还没有笔记</strong><span>从右侧“新建笔记”开始记录</span></span></div>`;

    return `
      ${pageHeading(
        "LEARNING DESK",
        "把已学知识整理成自己的体系",
        `当前三个已学主题集中在这里。${formatToday()}`,
      )}
      <div class="dashboard-grid">
        <section class="dashboard-main">
          <article class="hero-card">
            <div class="hero-top">
              <span class="hero-badge"><span class="dot"></span>已记录 · 3 个已学主题</span>
              <span class="hero-date">${formatToday()}</span>
            </div>
            <h2>从应用理论，<br />到模型与 <em>开发工具</em></h2>
            <p>当前网站聚焦三个已学主题：人工智能应用理论、DeepSeek 接入 Codex 与 GitHub 使用教程。</p>
            <div class="hero-actions">
              <button class="button" data-action="${
                heroTarget ? "view-note" : "new-note"
              }" ${heroTarget ? `data-id="${heroTarget.id}"` : ""}>
                打开最近笔记
                ${icon("arrow-up-right")}
              </button>
              <button class="hero-text-button" data-view="path">
                查看已学内容 ${icon("arrow-right")}
              </button>
            </div>
            <div class="hero-orbit" aria-hidden="true"><span></span><span></span><span></span><i></i></div>
          </article>

          <div class="stats-grid">
            <article class="stat-card">
              <span class="stat-icon">${icon("book")}</span>
              <span class="stat-copy"><strong>${state.notes.length}</strong><span>课程笔记</span></span>
            </article>
            <article class="stat-card">
              <span class="stat-icon">${icon("folder")}</span>
              <span class="stat-copy"><strong>${state.files.length}</strong><span>课程文档</span></span>
            </article>
            <article class="stat-card">
              <span class="stat-icon">${icon("sparkles")}</span>
              <span class="stat-copy"><strong>${totalSummaryItems}</strong><span>重点条目</span></span>
            </article>
          </div>

          <section class="section-card">
            <div class="section-header">
              <div><h2>最近学习</h2><p>继续整理刚完成的内容</p></div>
              <button class="text-link" data-view="notes">查看全部 ${icon("arrow-right")}</button>
            </div>
            <div class="recent-list">${recentMarkup}</div>
          </section>
        </section>

        <aside class="dashboard-aside">
          <article class="progress-card">
            <div class="progress-card-head">
              <div><h2>已学内容</h2><p>3 个主题已收录</p></div>
              <span class="progress-percent">100%</span>
            </div>
            <div class="progress-ring-wrap">
              <div class="progress-ring-bg"></div>
              <div class="progress-ring-bar" style="width: 100%"></div>
              <div class="progress-ring-label"><b>3</b>已学主题</div>
            </div>
            <div class="progress-modules">
              <div class="progress-module"><span class="check">${icon("check")}</span>AI 应用理论</div>
              <div class="progress-module"><span class="check">${icon("check")}</span>DeepSeek × Codex</div>
              <div class="progress-module"><span class="check">${icon("check")}</span>GitHub 使用教程</div>
            </div>
          </article>

          <section class="section-card learning-next">
            <div class="learning-next-head">
              <span>${icon("check")}</span>
              <h3>当前收录范围</h3>
            </div>
            <p>当前收录了已经学习的三个主题，内容与学习进度保持同步。</p>
            <div class="topic-tags">
              <span class="topic-tag">人工智能应用理论</span>
              <span class="topic-tag">DeepSeek × Codex</span>
              <span class="topic-tag">GitHub 使用教程</span>
            </div>
          </section>
        </aside>
      </div>
    `;
  }

  function renderNoteCard(note) {
    const noteFiles = state.files.filter((file) => file.noteId === note.id);
    const excerpt =
      note.content
        .replace(/[#>*_`-]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 150) || "这是一篇尚未填写正文的笔记。";
    return `
      <article class="note-card" data-action="view-note" data-id="${note.id}" tabindex="0">
        <div class="note-card-top">
          <span class="note-category ${categoryClasses[note.category] || ""}">${escapeHTML(
            note.category,
          )}</span>
          <button class="card-menu-button" data-action="edit-note" data-id="${
            note.id
          }" title="编辑笔记" aria-label="编辑笔记">${icon("edit")}</button>
        </div>
        <h3>${escapeHTML(note.title)}</h3>
        <p>${escapeHTML(excerpt)}</p>
        <div class="note-card-footer">
          <span class="note-meta">${icon("clock")}${formatShortDate(note.updatedAt)}</span>
          <span class="note-meta">${icon("sparkles")}${summaryForNote(note).length} 条重点</span>
          ${
            noteFiles.length
              ? `<span class="note-meta">${icon("file")}${noteFiles.length}</span>`
              : ""
          }
          <button class="star-button ${note.favorite ? "active" : ""}" data-action="toggle-favorite" data-id="${
            note.id
          }" aria-label="${note.favorite ? "取消收藏" : "收藏笔记"}">${icon("star")}</button>
        </div>
      </article>
    `;
  }

  function emptyState(title, description, action = "new-note", buttonText = "新建笔记") {
    return `
      <div class="empty-state">
        <div>
          <span class="empty-state-icon">${icon(action === "upload-file" ? "upload" : "book")}</span>
          <h2>${escapeHTML(title)}</h2>
          <p>${escapeHTML(description)}</p>
          <button class="button button-primary" data-action="${action}">${icon("plus")}${escapeHTML(
            buttonText,
          )}</button>
        </div>
      </div>
    `;
  }

  function renderNotes() {
    const notes = filteredNotes();
    const categories = ["全部", ...CATEGORY_ORDER];
    const filters = categories
      .map(
        (category) => `
          <button class="filter-chip ${state.category === category ? "active" : ""}" data-filter-category="${escapeHTML(
            category,
          )}">${escapeHTML(category)}</button>
        `,
      )
      .join("");

    const content = notes.length
      ? `<div class="notes-grid ${state.notesLayout === "list" ? "list-view" : ""}">${notes
          .map(renderNoteCard)
          .join("")}</div>`
      : emptyState(
          state.query ? "没有找到匹配内容" : "这里还没有课程笔记",
          state.query
            ? `换一个关键词，或清除“${state.query}”后再试。`
            : "记录课堂概念、案例、问题和你的理解，知识才会真正沉淀。",
        );

    return `
      ${pageHeading(
        "KNOWLEDGE BASE",
        state.query ? `搜索：${state.query}` : "全部课程笔记",
        `${state.notes.length} 篇笔记，${state.files.length} 份课程文档，持续积累中。`,
        `<button class="button button-primary" data-action="new-note">${icon("plus")}新建笔记</button>`,
      )}
      <div class="toolbar">
        <div class="filter-group">${filters}</div>
        <div class="view-switch" aria-label="切换笔记视图">
          <button class="${state.notesLayout === "grid" ? "active" : ""}" data-action="layout-grid" aria-label="网格视图">${icon(
            "grid",
          )}</button>
          <button class="${state.notesLayout === "list" ? "active" : ""}" data-action="layout-list" aria-label="列表视图">${icon(
            "list",
          )}</button>
        </div>
      </div>
      ${content}
    `;
  }

  function filteredFiles() {
    return [...state.files]
      .sort((a, b) => (b.uploadedAt || 0) - (a.uploadedAt || 0))
      .filter((file) =>
        matchesQuery([file.name, file.extractedText || "", file.summary || []], state.query),
      );
  }

  function renderFileRow(file) {
    const type = getFileType(file.name);
    const typeClass = String(type).toLowerCase();
    return `
      <div class="file-row">
        <span class="file-icon ${escapeHTML(typeClass)}">${escapeHTML(type.slice(0, 4))}</span>
        <span class="file-copy">
          <button class="file-name" data-action="view-file" data-id="${file.id}">${escapeHTML(
            file.name,
          )}</button>
          <span>${formatFileSize(file.size)} · ${formatDate(file.uploadedAt)}</span>
        </span>
        <span class="extract-status ${file.extractedText ? "" : "warn"}">${
          file.extractedText ? "已提取正文" : "仅保存文件"
        }</span>
        <span class="file-actions">
          <button class="icon-button" data-action="view-file" data-id="${file.id}" title="查看摘要">${icon(
            "eye",
          )}</button>
          <button class="icon-button" data-action="download-file" data-id="${file.id}" title="下载原文件">${icon(
            "download",
          )}</button>
        </span>
      </div>
    `;
  }

  function renderFiles() {
    const files = filteredFiles();
    const list = files.length
      ? `<div class="file-list">${files.map(renderFileRow).join("")}</div>`
      : emptyState(
          "资料库还是空的",
          "上传 Word、Excel、PDF、PPT 或文本文件，系统会提取正文并生成重点。",
          "upload-file",
          "上传课程文档",
        );

    return `
      ${pageHeading(
        "COURSE MATERIALS",
        state.query ? `搜索资料：${state.query}` : "文档资料库",
        "常用课程文档集中存放，正文可搜索，重点可快速回顾。",
        `<button class="button button-primary" data-action="upload-file">${icon("upload")}上传文档</button>`,
      )}
      <div class="files-layout">
        <section class="files-panel">
          <div class="files-panel-header">
            <h2>课程资料</h2>
            <span>${files.length} 个文件</span>
          </div>
          ${list}
        </section>
        <aside class="files-aside">
          <article class="upload-panel">
            <span class="upload-badge">${icon("upload")}</span>
            <h3>导入课程文档</h3>
            <p>保存原文件，并尝试提取正文用于搜索和重点总结。</p>
            <button class="button" data-action="upload-file">${icon("plus")}选择文件</button>
            <div class="format-list">
              <span>DOCX</span><span>XLSX</span><span>PDF</span><span>PPTX</span><span>TXT</span>
            </div>
          </article>
          <article class="file-tip">
            <strong>${icon("sparkles")}文档会发生什么？</strong>
            <p>原文件保存在当前浏览器中，正文会自动提取。文件较大时，提取可能花费几秒；扫描版 PDF 没有文字层时需要先做 OCR。</p>
          </article>
        </aside>
      </div>
    `;
  }

  function summaryEntries() {
    const noteEntries = state.notes.map((note) => ({
      kind: "note",
      id: note.id,
      title: note.title,
      category: note.category,
      summary: summaryForNote(note),
      updatedAt: note.updatedAt,
    }));
    const fileEntries = state.files
      .filter((file) => file.summary?.length)
      .map((file) => ({
        kind: "file",
        id: file.id,
        title: file.name,
        category: `来自 ${state.notes.find((note) => note.id === file.noteId)?.title || "课程文档"}`,
        summary: file.summary,
        updatedAt: file.uploadedAt,
      }));
    return [...noteEntries, ...fileEntries]
      .filter((entry) => entry.summary.length)
      .filter((entry) => matchesQuery([entry.title, entry.category, entry.summary], state.query))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  function renderSummaries() {
    const entries = summaryEntries();
    const content = entries.length
      ? `<div class="summary-grid">${entries
          .map(
            (entry, index) => `
              <article class="summary-card">
                <div class="summary-card-head">
                  <span class="summary-card-badge ${entry.kind === "file" ? "file" : ""}">${icon(
                    entry.kind === "file" ? "file" : "sparkles",
                  )}${entry.kind === "file" ? "文档摘要" : "笔记重点"}</span>
                  <span class="eyebrow" style="color: var(--muted)">${String(index + 1).padStart(
                    2,
                    "0",
                  )}</span>
                </div>
                <h3>${escapeHTML(entry.title)}</h3>
                <ul class="summary-points">
                  ${entry.summary
                    .slice(0, 6)
                    .map((point) => `<li>${escapeHTML(point)}</li>`)
                    .join("")}
                </ul>
                <div class="summary-card-footer">
                  <span>${escapeHTML(entry.category)}</span>
                  <button class="text-link" data-action="${
                    entry.kind === "file" ? "view-file" : "view-note"
                  }" data-id="${entry.id}">打开原文 ${icon("arrow-up-right")}</button>
                </div>
              </article>
            `,
          )
          .join("")}</div>`
      : emptyState(
          state.query ? "没有匹配的重点" : "重点总结正在等待内容",
          state.query
            ? "试试课程名称、文件类型或更短的关键词。"
            : "创建带正文的笔记或上传文档后，重点条目会汇总到这里。",
          "new-note",
          "添加第一篇笔记",
        );

    return `
      ${pageHeading(
        "KEY TAKEAWAYS",
        "重点总结",
        "把分散在不同笔记和文档里的关键结论，集中成一张复习卡。",
        `<button class="button button-secondary" data-action="upload-file">${icon("upload")}从文档总结</button>`,
      )}
      ${content}
    `;
  }

  function renderPath() {
    const modules = [
      {
        title: "人工智能应用理论",
        description: "理解模型能力、应用链路、评估方法与落地边界。",
        noteId: "seed-ai-theory",
        status: "completed",
      },
      {
        title: "DeepSeek × Codex",
        description: "完成模型供应商配置，理解 API、密钥与本地模型路线。",
        noteId: "seed-deepseek-codex",
        status: "completed",
      },
      {
        title: "GitHub 使用教程",
        description: "掌握版本记录、远程仓库、分支、提交与协作流程。",
        noteId: "seed-github",
        status: "completed",
      },
    ];

    return `
      <div class="path-hero">
        <div class="path-hero-content">
          <span class="eyebrow">LEARNED TOPICS</span>
          <h1>已学内容档案</h1>
          <p>按学习完成顺序整理已经掌握的知识，并与课程笔记保持对应。</p>
          <div class="overall-progress">
            <div class="overall-progress-bar"><span style="width: 100%"></span></div>
            <strong>已收录 3 个已学主题</strong>
          </div>
        </div>
      </div>
      <div class="path-list">
        ${modules
          .map((module) => {
            const statusLabel = "已学习";
            const statusIcon = icon("check");
            return `
              <article class="path-item ${module.status}">
                <span class="path-number">${icon("check")}</span>
                <div class="path-copy">
                  <h3>${escapeHTML(module.title)}</h3>
                  <p>${escapeHTML(module.description)}</p>
                </div>
                <button class="path-status ${module.status}" data-action="view-note" data-id="${module.noteId}">${statusIcon}${statusLabel}</button>
              </article>
            `;
          })
          .join("")}
      </div>
    `;
  }

  function renderContent() {
    updateNavigationCounts();
    if (state.view === "dashboard") refs.appContent.innerHTML = renderDashboard();
    if (state.view === "notes") refs.appContent.innerHTML = renderNotes();
    if (state.view === "files") refs.appContent.innerHTML = renderFiles();
    if (state.view === "summaries") refs.appContent.innerHTML = renderSummaries();
    if (state.view === "path") refs.appContent.innerHTML = renderPath();
    refs.contentScroll.scrollTop = 0;
    closeMobileSidebar();
  }

  function setView(view, options = {}) {
    if (!viewLabels[view]) return;
    state.view = view;
    if (options.category) state.category = options.category;
    if (view === "notes" && options.category === "全部") state.category = "全部";
    renderContent();
  }

  function closeMobileSidebar() {
    document.body.classList.remove("sidebar-open");
  }

  function openMobileSidebar() {
    document.body.classList.add("sidebar-open");
  }

  function showToast(message, type = "success") {
    const toast = document.createElement("div");
    toast.className = `toast ${type === "error" ? "error" : ""}`;
    toast.innerHTML = `${icon(type === "error" ? "close" : "check")}<span>${escapeHTML(
      message,
    )}</span>`;
    refs.toastRegion.append(toast);
    window.setTimeout(() => {
      toast.classList.add("out");
      window.setTimeout(() => toast.remove(), 180);
    }, 3200);
  }

  function dialogClose(id) {
    const dialog = document.querySelector(`#${id}`);
    if (dialog?.open) dialog.close();
  }

  function parseSummaryLines(value) {
    return String(value)
      .split(/\n+/)
      .map((line) => line.replace(/^[-*•\d.)\s]+/, "").trim())
      .filter(Boolean)
      .slice(0, 10);
  }

  function generateSummary(text, maxPoints = 4) {
    let cleaned = String(text || "")
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/`[^`]+`/g, (match) => ` ${match.replace(/`/g, "")} `)
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/[#>*_]/g, " ")
      .replace(/\r/g, "\n")
      .replace(/[ \t]+/g, " ")
      .trim();

    if (!cleaned) return [];

    const candidates = [];
    const sentences = cleaned.match(/[^。！？!?；;\n]+[。！？!?；;]?/g) || [];
    sentences.forEach((sentence, index) => {
      const normalized = sentence.replace(/\s+/g, " ").trim();
      if (normalized.length < 10 || normalized.length > 190) return;
      if (/^[\d\s.:：-]+$/.test(normalized)) return;
      const signalWords =
        normalized.match(
          /核心|关键|本质|目标|定义|原理|方法|步骤|流程|特点|优势|风险|注意|通过|需要|可以|影响|应用|评估|实现|建议|结论|原则|区别/g,
        ) || [];
      const score =
        Math.max(0, 5 - index * 0.08) +
        signalWords.length * 1.8 +
        (normalized.length >= 25 && normalized.length <= 110 ? 2 : 0);
      candidates.push({ sentence: normalized, index, score });
    });

    const selected = [];
    for (const candidate of [...candidates].sort((a, b) => b.score - a.score)) {
      const duplicate = selected.some(
        (item) =>
          item.sentence.includes(candidate.sentence) ||
          candidate.sentence.includes(item.sentence) ||
          item.sentence.slice(0, 14) === candidate.sentence.slice(0, 14),
      );
      if (!duplicate) selected.push(candidate);
      if (selected.length >= maxPoints) break;
    }

    if (!selected.length) {
      return cleaned
        .split(/\n+/)
        .map((line) => line.trim())
        .filter((line) => line.length > 5 && line.length < 120)
        .slice(0, maxPoints);
    }
    return selected.sort((a, b) => a.index - b.index).map((item) => item.sentence);
  }

  function renderEditorPreview() {
    const content = refs.noteContent.value.trim();
    refs.editorPreview.innerHTML = content
      ? markdownToHTML(content)
      : '<p class="muted">开始输入后，这里会显示排版预览。</p>';
  }

  function renderEditorAttachments() {
    const fileList = [...state.editorExistingFiles, ...state.editorPendingFiles];
    refs.editorAttachments.innerHTML = fileList
      .map((file, index) => {
        const type = getFileType(file.name);
        return `
          <div class="editor-file">
            <span class="mini-file-type">${escapeHTML(type)}</span>
            <span title="${escapeHTML(file.name)}">${escapeHTML(file.name)}</span>
            <button type="button" data-action="remove-editor-file" data-index="${index}" aria-label="移除文件">${icon(
              "close",
            )}</button>
          </div>
        `;
      })
      .join("");
  }

  function openNoteEditor(noteId = null) {
    const note = noteId ? state.notes.find((item) => item.id === noteId) : null;
    state.editingId = note?.id || null;
    state.editorPendingFiles = [];
    state.editorRemovedFileIds = [];
    state.editorExistingFiles = note
      ? state.files.filter((file) => file.noteId === note.id).map((file) => ({ ...file }))
      : [];

    refs.editorEyebrow.textContent = note ? "EDIT NOTE" : "NEW NOTE";
    refs.editorTitle.textContent = note ? "编辑课程笔记" : "添加课堂笔记";
    refs.noteTitle.value = note?.title || "";
    refs.noteContent.value = note?.content || "";
    refs.noteCategory.value = note?.category || "人工智能应用理论";
    refs.noteTags.value = Array.isArray(note?.tags) ? note.tags.join(", ") : "";
    refs.noteSummary.value = summaryForNote(note).join("\n");
    refs.saveNoteButton.innerHTML = `${icon("check")}${note ? "保存修改" : "保存笔记"}`;
    refs.noteForm.reset();
    refs.noteTitle.value = note?.title || "";
    refs.noteContent.value = note?.content || "";
    refs.noteCategory.value = note?.category || "人工智能应用理论";
    refs.noteTags.value = Array.isArray(note?.tags) ? note.tags.join(", ") : "";
    refs.noteSummary.value = summaryForNote(note).join("\n");
    renderEditorPreview();
    renderEditorAttachments();
    refs.noteEditorDialog.showModal();
    window.setTimeout(() => refs.noteTitle.focus(), 80);
  }

  function setButtonLoading(button, loading, label) {
    if (loading) {
      button.dataset.originalHtml = button.innerHTML;
      button.disabled = true;
      button.innerHTML = `${icon("sparkles")}${escapeHTML(label || "处理中…")}`;
      return;
    }
    button.disabled = false;
    if (button.dataset.originalHtml) button.innerHTML = button.dataset.originalHtml;
  }

  async function extractDocx(file) {
    if (!window.mammoth) throw new Error("Word 解析组件未加载");
    const arrayBuffer = await file.arrayBuffer();
    const result = await window.mammoth.extractRawText({ arrayBuffer });
    return result.value || "";
  }

  async function extractSpreadsheet(file) {
    if (!window.XLSX) throw new Error("Excel 解析组件未加载");
    const buffer = await file.arrayBuffer();
    const workbook = window.XLSX.read(buffer, { type: "array" });
    const sections = [];
    workbook.SheetNames.forEach((name) => {
      const csv = window.XLSX.utils.sheet_to_csv(workbook.Sheets[name], { blankrows: false });
      if (csv.trim()) sections.push(`# ${name}\n${csv}`);
    });
    return sections.join("\n\n");
  }

  async function extractPdf(file) {
    if (!window.pdfjsLib) throw new Error("PDF 解析组件未加载");
    const buffer = await file.arrayBuffer();
    const pdf = await window.pdfjsLib.getDocument({ data: buffer }).promise;
    const pages = [];
    const pageLimit = Math.min(pdf.numPages, 120);
    for (let pageNumber = 1; pageNumber <= pageLimit; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const text = content.items.map((item) => item.str || "").join(" ").replace(/\s+/g, " ");
      if (text.trim()) pages.push(text.trim());
    }
    const suffix = pdf.numPages > pageLimit ? `\n\n[仅提取前 ${pageLimit} 页]` : "";
    return pages.join("\n\n") + suffix;
  }

  function xmlText(xml) {
    const parser = new DOMParser();
    const documentNode = parser.parseFromString(xml, "application/xml");
    const paragraphs = documentNode.getElementsByTagName("a:p");
    const lines = [];
    for (const paragraph of paragraphs) {
      const nodes = paragraph.getElementsByTagName("a:t");
      const text = Array.from(nodes)
        .map((node) => node.textContent || "")
        .join("");
      if (text.trim()) lines.push(text.trim());
    }
    return lines.join("\n");
  }

  async function extractPptx(file) {
    if (!window.JSZip) throw new Error("PPT 解析组件未加载");
    const zip = await window.JSZip.loadAsync(await file.arrayBuffer());
    const slideNames = Object.keys(zip.files)
      .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
      .sort((a, b) => {
        const aNumber = Number(a.match(/\d+/)?.[0] || 0);
        const bNumber = Number(b.match(/\d+/)?.[0] || 0);
        return aNumber - bNumber;
      });
    const sections = [];
    for (let index = 0; index < slideNames.length; index += 1) {
      const xml = await zip.file(slideNames[index]).async("text");
      const text = xmlText(xml);
      if (text) sections.push(`第 ${index + 1} 页\n${text}`);
    }
    return sections.join("\n\n");
  }

  async function extractDocument(file) {
    const extension = String(file.name).split(".").pop()?.toLowerCase();
    let text = "";
    try {
      if (extension === "docx") text = await extractDocx(file);
      else if (["xlsx", "xls", "csv"].includes(extension)) text = await extractSpreadsheet(file);
      else if (extension === "pdf") text = await extractPdf(file);
      else if (extension === "pptx") text = await extractPptx(file);
      else if (["txt", "md"].includes(extension)) text = await file.text();
      else {
        return {
          text: "",
          warning: `${getFileType(file.name)} 文件已保存，但暂不支持自动提取文字。`,
        };
      }
    } catch (error) {
      console.error(`Failed to extract ${file.name}`, error);
      return {
        text: "",
        warning: `${file.name} 已保存，但正文提取失败：${error.message || "未知错误"}`,
      };
    }

    const normalized = text.replace(/\0/g, "").trim();
    const truncated =
      normalized.length > MAX_EXTRACTED_CHARS
        ? `${normalized.slice(0, MAX_EXTRACTED_CHARS)}\n\n[内容过长，已截取前 ${MAX_EXTRACTED_CHARS} 字]`
        : normalized;
    return {
      text: truncated,
      warning: truncated
        ? ""
        : `${file.name} 中可以读取的正文为空，可能是扫描版或图片型文档。`,
    };
  }

  async function buildFileRecord(file, noteId = null) {
    if (file.size > MAX_FILE_SIZE) {
      throw new Error(`${file.name} 超过 30 MB，请压缩后再上传。`);
    }
    const extraction = await extractDocument(file);
    return {
      id: uid(),
      noteId,
      name: file.name,
      type: file.type || "application/octet-stream",
      size: file.size,
      blob: file,
      uploadedAt: Date.now(),
      extractedText: extraction.text,
      extractWarning: extraction.warning,
      summary: generateSummary(extraction.text, 4),
    };
  }

  async function addFilesToEditor(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    refs.editorDropZone.classList.add("dragover");
    refs.editorDropZone.querySelector("strong").textContent = "正在读取文档…";
    const warnings = [];
    for (const file of files) {
      try {
        const record = await buildFileRecord(file);
        state.editorPendingFiles.push(record);
        if (record.extractWarning) warnings.push(record.extractWarning);
      } catch (error) {
        warnings.push(error.message);
      }
    }
    renderEditorAttachments();
    refs.editorDropZone.classList.remove("dragover");
    refs.editorDropZone.querySelector("strong").textContent = "添加课程文档";

    if (!refs.noteSummary.value.trim()) {
      const summarySource = state.editorPendingFiles
        .map((file) => file.extractedText)
        .join("\n");
      const generated = generateSummary(summarySource, 5);
      if (generated.length) refs.noteSummary.value = generated.join("\n");
    }
    if (warnings.length) showToast(warnings[0], "error");
    else showToast(`已添加 ${files.length} 份文档，并提取正文`, "success");
    refs.editorFileInput.value = "";
  }

  function removeEditorFile(index) {
    const existingLength = state.editorExistingFiles.length;
    if (index < existingLength) {
      const [file] = state.editorExistingFiles.splice(index, 1);
      if (file) state.editorRemovedFileIds.push(file.id);
    } else {
      state.editorPendingFiles.splice(index - existingLength, 1);
    }
    renderEditorAttachments();
  }

  async function saveNoteFromEditor(event) {
    event.preventDefault();
    if (state.saving) return;
    const title = refs.noteTitle.value.trim();
    if (!title) {
      refs.noteTitle.focus();
      showToast("请填写笔记标题", "error");
      return;
    }

    state.saving = true;
    setButtonLoading(refs.saveNoteButton, true, "正在保存…");
    try {
      const existing = state.editingId
        ? state.notes.find((note) => note.id === state.editingId)
        : null;
      const id = existing?.id || uid();
      const content = refs.noteContent.value.trim();
      const manualSummary = parseSummaryLines(refs.noteSummary.value);
      const extractedSource = state.editorPendingFiles
        .map((file) => file.extractedText)
        .join("\n");
      const summary = manualSummary.length
        ? manualSummary
        : generateSummary(`${content}\n${extractedSource}`, 5);
      const tags = refs.noteTags.value
        .split(/[,，]/)
        .map((tag) => tag.trim())
        .filter(Boolean)
        .slice(0, 12);

      const note = {
        id,
        title,
        category: refs.noteCategory.value,
        tags,
        summary,
        content,
        favorite: existing?.favorite || false,
        createdAt: existing?.createdAt || Date.now(),
        updatedAt: Date.now(),
      };
      await dbPut("notes", note);

      for (const file of state.editorPendingFiles) {
        await dbPut("files", { ...file, noteId: id });
      }
      for (const fileId of state.editorRemovedFileIds) {
        await dbDelete("files", fileId);
      }

      await refreshState();
      dialogClose("noteEditorDialog");
      showToast(existing ? "笔记修改已保存" : "新笔记已保存");
      if (state.view === "dashboard" || state.view === "summaries" || state.view === "files") {
        renderContent();
      } else {
        renderContent();
      }
    } catch (error) {
      console.error(error);
      showToast(`保存失败：${error.message}`, "error");
    } finally {
      state.saving = false;
      setButtonLoading(refs.saveNoteButton, false);
    }
  }

  async function uploadFilesToLibrary(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const total = files.length;
    showToast(`正在读取 ${total} 份课程文档…`);
    const records = [];
    let warningCount = 0;
    for (const file of files) {
      try {
        const record = await buildFileRecord(file);
        records.push(record);
        if (record.extractWarning) warningCount += 1;
      } catch (error) {
        warningCount += 1;
        showToast(error.message, "error");
      }
    }
    if (!records.length) {
      refs.quickFileInput.value = "";
      return;
    }

    const noteId = uid();
    const now = Date.now();
    const allText = records.map((file) => file.extractedText).join("\n");
    const title =
      records.length === 1 ? records[0].name.replace(/\.[^.]+$/, "") : `课程资料 · ${formatShortDate(now)}`;
    const note = {
      id: noteId,
      title,
      category: "人工智能应用理论",
      tags: ["课程资料", ...new Set(records.map((file) => getFileType(file.name)))],
      summary: generateSummary(allText, 5),
      content: `# ${title}\n\n从文档资料库导入，共 ${records.length} 份文件。\n\n${records
        .map((file) => `- ${file.name}`)
        .join("\n")}`,
      favorite: false,
      createdAt: now,
      updatedAt: now,
    };
    await dbPut("notes", note);
    for (const record of records) {
      await dbPut("files", { ...record, noteId });
    }
    await refreshState();
    renderContent();
    refs.quickFileInput.value = "";
    showToast(
      warningCount
        ? `已导入 ${records.length} 份文件，${warningCount} 份需要手动补充正文`
        : `已导入 ${records.length} 份文件，并生成重点摘要`,
    );
  }

  function noteAttachments(noteId) {
    return state.files.filter((file) => file.noteId === noteId);
  }

  function openNoteDetail(noteId) {
    const note = state.notes.find((item) => item.id === noteId);
    if (!note) return;
    const attachments = noteAttachments(note.id);
    const summary = summaryForNote(note);
    refs.detailHeader.innerHTML = `
      <span class="eyebrow">${escapeHTML(note.category)}</span>
      <h2>${escapeHTML(note.title)}</h2>
      <div class="detail-meta">
        <span>${icon("calendar")}${formatDate(note.updatedAt)}</span>
        <span>${icon("sparkles")}${summary.length} 条重点</span>
        <span>${icon("file")}${attachments.length} 份文档</span>
      </div>
    `;
    refs.noteDetailBody.innerHTML = `
      ${
        summary.length
          ? `<section class="detail-summary"><div class="detail-summary-head">${icon(
              "sparkles",
            )}重点速览</div><ul>${summary.map((item) => `<li>${escapeHTML(item)}</li>`).join("")}</ul></section>`
          : ""
      }
      <article class="markdown-body detail-content">${
        note.content ? markdownToHTML(note.content) : '<p class="muted">这篇笔记还没有正文。</p>'
      }</article>
      ${
        attachments.length
          ? `<div class="attachment-grid">${attachments
              .map(
                (file) => `
                  <div class="attachment-card">
                    <span class="mini-file">${escapeHTML(getFileType(file.name))}</span>
                    <span class="attachment-copy">
                      <strong>${escapeHTML(file.name)}</strong>
                      <span>${formatFileSize(file.size)} · 点击可查看摘要</span>
                    </span>
                    <button data-action="view-file" data-id="${file.id}" aria-label="查看文件">${icon(
                      "eye",
                    )}</button>
                    <button data-action="download-file" data-id="${file.id}" aria-label="下载文件">${icon(
                      "download",
                    )}</button>
                  </div>
                `,
              )
              .join("")}</div>`
          : ""
      }
    `;
    refs.noteDetailFooter.innerHTML = `
      <button class="button button-ghost" data-action="delete-note" data-id="${note.id}">${icon(
        "trash",
      )}删除</button>
      <button class="button button-secondary" data-action="export-note" data-id="${note.id}">${icon(
        "download",
      )}导出 Markdown</button>
      <button class="button button-primary" data-action="edit-note" data-id="${note.id}">${icon(
        "edit",
      )}编辑笔记</button>
    `;
    refs.noteDetailDialog.showModal();
  }

  function openFileDetail(fileId) {
    const file = state.files.find((item) => item.id === fileId);
    if (!file) return;
    state.activeFileId = fileId;
    const note = state.notes.find((item) => item.id === file.noteId);
    refs.fileDetailHeader.innerHTML = `
      <span class="eyebrow">${escapeHTML(getFileType(file.name))} DOCUMENT</span>
      <h2>${escapeHTML(file.name)}</h2>
      <div class="detail-meta">
        <span>${icon("calendar")}${formatDate(file.uploadedAt)}</span>
        <span>${formatFileSize(file.size)}</span>
        <span>${icon("book")}${escapeHTML(note?.title || "课程文档")}</span>
      </div>
    `;
    refs.fileDetailBody.innerHTML = `
      <section class="detail-summary">
        <div class="detail-summary-head">${icon("sparkles")}自动提炼的重点</div>
        ${
          file.summary?.length
            ? `<ul>${file.summary.map((item) => `<li>${escapeHTML(item)}</li>`).join("")}</ul>`
            : `<p class="muted">暂时没有足够的可读文本用于提炼。${
                file.extractWarning ? ` ${escapeHTML(file.extractWarning)}` : ""
              }</p>`
        }
      </section>
      <section class="file-detail-preview">
        <h3>提取的正文</h3>
        <div class="extracted-text">${
          file.extractedText
            ? escapeHTML(file.extractedText)
            : escapeHTML(file.extractWarning || "未提取到正文。")
        }</div>
      </section>
    `;
    refs.fileDetailFooter.innerHTML = `
      <button class="button button-ghost" data-action="delete-file" data-id="${file.id}">${icon(
        "trash",
      )}删除文件</button>
      ${note ? `<button class="button button-secondary" data-action="view-note" data-id="${note.id}">${icon(
        "book",
      )}打开所属笔记</button>` : ""}
      <button class="button button-primary" data-action="download-file" data-id="${file.id}">${icon(
        "download",
      )}下载原文件</button>
    `;
    refs.fileDetailDialog.showModal();
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function downloadFile(fileId) {
    const file = state.files.find((item) => item.id === fileId);
    if (!file?.blob) {
      showToast("没有找到原文件数据", "error");
      return;
    }
    downloadBlob(file.blob, file.name);
  }

  function exportNote(noteId) {
    const note = state.notes.find((item) => item.id === noteId);
    if (!note) return;
    const content = `# ${note.title}\n\n- 分类：${note.category}\n- 标签：${(note.tags || []).join(
      "、",
    )}\n- 更新时间：${formatDate(note.updatedAt)}\n\n## 重点\n\n${summaryForNote(note)
      .map((item) => `- ${item}`)
      .join("\n")}\n\n## 正文\n\n${note.content}`;
    downloadBlob(
      new Blob([content], { type: "text/markdown;charset=utf-8" }),
      `${note.title.replace(/[\\/:*?"<>|]/g, "-")}.md`,
    );
    showToast("Markdown 笔记已导出");
  }

  async function toggleFavorite(noteId) {
    const note = state.notes.find((item) => item.id === noteId);
    if (!note) return;
    await dbPut("notes", { ...note, favorite: !note.favorite, updatedAt: Date.now() });
    await refreshState();
    renderContent();
    showToast(note.favorite ? "已取消收藏" : "已收藏笔记");
  }

  function confirmAction(title, message) {
    refs.confirmTitle.textContent = title;
    refs.confirmMessage.textContent = message;
    refs.confirmDialog.showModal();
    return new Promise((resolve) => {
      refs.confirmDialog.addEventListener(
        "close",
        () => resolve(refs.confirmDialog.returnValue === "confirm"),
        { once: true },
      );
    });
  }

  async function deleteNote(noteId) {
    const note = state.notes.find((item) => item.id === noteId);
    if (!note) return;
    const confirmed = await confirmAction(
      "删除这篇笔记？",
      `“${note.title}”及其中上传的文档将一并删除，操作无法撤销。`,
    );
    if (!confirmed) return;
    const files = noteAttachments(noteId);
    for (const file of files) await dbDelete("files", file.id);
    await dbDelete("notes", noteId);
    dialogClose("noteDetailDialog");
    await refreshState();
    renderContent();
    showToast("笔记已删除");
  }

  async function deleteFile(fileId) {
    const file = state.files.find((item) => item.id === fileId);
    if (!file) return;
    const confirmed = await confirmAction(
      "删除这份文档？",
      `“${file.name}”及其提取内容将被删除，操作无法撤销。`,
    );
    if (!confirmed) return;
    await dbDelete("files", fileId);
    dialogClose("fileDetailDialog");
    await refreshState();
    renderContent();
    showToast("文档已删除");
  }

  function openSettings() {
    refs.learnerName.value = state.settings.learnerName;
    refs.settingsDialog.showModal();
  }

  async function saveSettings() {
    state.settings.learnerName = refs.learnerName.value.trim() || "AI 学习者";
    await dbPut("meta", { key: "settings", value: state.settings });
    updateNavigationCounts();
    dialogClose("settingsDialog");
    showToast("设置已保存");
  }

  function blobToDataURL(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  async function exportBackup() {
    setButtonLoading(refs.exportBackupButton, true, "正在打包…");
    try {
      const files = [];
      for (const file of state.files) {
        files.push({
          ...file,
          blob: undefined,
          data: file.blob ? await blobToDataURL(file.blob) : "",
        });
      }
      const backup = {
        app: "知序 AI 课程笔记",
        version: 1,
        exportedAt: new Date().toISOString(),
        settings: state.settings,
        notes: state.notes,
        files,
      };
      downloadBlob(
        new Blob([JSON.stringify(backup)], { type: "application/json;charset=utf-8" }),
        `知序课程笔记备份-${new Date().toISOString().slice(0, 10)}.json`,
      );
      showToast("完整备份已导出");
    } catch (error) {
      showToast(`备份失败：${error.message}`, "error");
    } finally {
      setButtonLoading(refs.exportBackupButton, false);
    }
  }

  async function dataURLToBlob(dataUrl) {
    if (!dataUrl) return null;
    return fetch(dataUrl).then((response) => response.blob());
  }

  async function importBackup(file) {
    if (!file) return;
    try {
      const backup = JSON.parse(await file.text());
      if (!Array.isArray(backup.notes) || !Array.isArray(backup.files)) {
        throw new Error("备份格式不正确");
      }
      const confirmed = await confirmAction(
        "导入这份备份？",
        "与备份中编号相同的笔记和文件将被覆盖。其他现有资料会保留。",
      );
      if (!confirmed) return;
      for (const note of backup.notes) await dbPut("notes", note);
      for (const fileRecord of backup.files) {
        const blob = await dataURLToBlob(fileRecord.data);
        const { data, ...metadata } = fileRecord;
        await dbPut("files", { ...metadata, blob });
      }
      if (backup.settings?.learnerName) {
        state.settings = { ...state.settings, ...backup.settings };
        await dbPut("meta", { key: "settings", value: state.settings });
      }
      await refreshState();
      dialogClose("settingsDialog");
      renderContent();
      showToast("备份已成功导入");
    } catch (error) {
      console.error(error);
      showToast(`导入失败：${error.message}`, "error");
    } finally {
      refs.backupFileInput.value = "";
    }
  }

  async function resetAllData() {
    const confirmed = await confirmAction(
      "清空全部学习数据？",
      "所有课程笔记、上传的文件和设置都会从此浏览器中删除。请先导出备份。",
    );
    if (!confirmed) return;
    await Promise.all([dbClear("notes"), dbClear("files")]);
    await dbPut("meta", { key: "seeded", value: true, resetAt: Date.now() });
    state.settings = { learnerName: "AI 学习者" };
    await dbPut("meta", { key: "settings", value: state.settings });
    await refreshState();
    dialogClose("settingsDialog");
    state.view = "dashboard";
    renderContent();
    showToast("学习数据已清空");
  }

  function handleAppClick(event) {
    const viewButton = event.target.closest("[data-view]");
    if (viewButton) {
      setView(viewButton.dataset.view);
      return;
    }

    const categoryButton = event.target.closest("[data-category]");
    if (categoryButton) {
      setView("notes", { category: categoryButton.dataset.category });
      return;
    }

    const filterButton = event.target.closest("[data-filter-category]");
    if (filterButton) {
      state.category = filterButton.dataset.filterCategory;
      renderContent();
      return;
    }

    const actionButton = event.target.closest("[data-action]");
    if (!actionButton) return;
    const action = actionButton.dataset.action;
    const id = actionButton.dataset.id;

    if (action === "new-note") openNoteEditor();
    if (action === "edit-note") {
      event.stopPropagation();
      dialogClose("noteDetailDialog");
      openNoteEditor(id);
    }
    if (action === "view-note") {
      event.stopPropagation();
      if (refs.fileDetailDialog.open) dialogClose("fileDetailDialog");
      openNoteDetail(id);
    }
    if (action === "toggle-favorite") {
      event.stopPropagation();
      toggleFavorite(id);
    }
    if (action === "view-file") {
      event.stopPropagation();
      if (refs.noteDetailDialog.open) dialogClose("noteDetailDialog");
      openFileDetail(id);
    }
    if (action === "download-file") {
      event.stopPropagation();
      downloadFile(id);
    }
    if (action === "upload-file") refs.quickFileInput.click();
    if (action === "layout-grid") {
      state.notesLayout = "grid";
      renderContent();
    }
    if (action === "layout-list") {
      state.notesLayout = "list";
      renderContent();
    }
    if (action === "remove-editor-file") removeEditorFile(Number(actionButton.dataset.index));
    if (action === "delete-note") deleteNote(id);
    if (action === "delete-file") deleteFile(id);
    if (action === "export-note") exportNote(id);
  }

  function bindEvents() {
    refs.appContent.addEventListener("click", handleAppClick);
    refs.appContent.addEventListener("keydown", (event) => {
      if (
        event.key === "Enter" &&
        event.target.matches(".note-card") &&
        event.target.dataset.id
      ) {
        openNoteDetail(event.target.dataset.id);
      }
    });

    document.querySelector(".primary-nav").addEventListener("click", handleAppClick);
    refs.categoryNav.addEventListener("click", handleAppClick);

    refs.addNoteButton.addEventListener("click", () => openNoteEditor());
    refs.profileButton.addEventListener("click", openSettings);
    refs.menuButton.addEventListener("click", openMobileSidebar);
    refs.sidebarClose.addEventListener("click", closeMobileSidebar);
    refs.mobileBackdrop.addEventListener("click", closeMobileSidebar);
    refs.noteForm.addEventListener("submit", saveNoteFromEditor);
    refs.noteContent.addEventListener("input", renderEditorPreview);

    document.querySelectorAll("[data-close-dialog]").forEach((button) => {
      button.addEventListener("click", () => dialogClose(button.dataset.closeDialog));
    });

    refs.editorDropZone.addEventListener("click", () => refs.editorFileInput.click());
    refs.editorFileInput.addEventListener("change", (event) =>
      addFilesToEditor(event.target.files),
    );
    refs.editorDropZone.addEventListener("dragover", (event) => {
      event.preventDefault();
      refs.editorDropZone.classList.add("dragover");
    });
    refs.editorDropZone.addEventListener("dragleave", () =>
      refs.editorDropZone.classList.remove("dragover"),
    );
    refs.editorDropZone.addEventListener("drop", (event) => {
      event.preventDefault();
      refs.editorDropZone.classList.remove("dragover");
      addFilesToEditor(event.dataTransfer.files);
    });
    refs.editorAttachments.addEventListener("click", handleAppClick);

    refs.quickFileInput.addEventListener("change", (event) => {
      uploadFilesToLibrary(event.target.files);
    });
    refs.noteDetailFooter.addEventListener("click", handleAppClick);
    refs.noteDetailBody.addEventListener("click", handleAppClick);
    refs.fileDetailFooter.addEventListener("click", handleAppClick);
    refs.saveSettingsButton.addEventListener("click", saveSettings);
    refs.exportBackupButton.addEventListener("click", exportBackup);
    refs.importBackupButton.addEventListener("click", () => refs.backupFileInput.click());
    refs.backupFileInput.addEventListener("change", (event) =>
      importBackup(event.target.files?.[0]),
    );
    refs.resetDataButton.addEventListener("click", resetAllData);

    refs.globalSearch.addEventListener("input", (event) => {
      state.query = event.target.value.trim();
      if (state.query && state.view === "dashboard") state.view = "notes";
      renderContent();
    });

    document.addEventListener("keydown", (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        refs.globalSearch.focus();
        refs.globalSearch.select();
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        if (refs.noteEditorDialog.open) {
          event.preventDefault();
          refs.noteForm.requestSubmit();
        }
      }
    });
  }

  async function init() {
    try {
      if (!("indexedDB" in window)) {
        throw new Error("当前浏览器不支持本地资料库，请使用最新版 Chrome 或 Edge");
      }
      state.db = await openDatabase();
      await initialiseData();
      bindEvents();
      renderContent();
    } catch (error) {
      console.error(error);
      refs.appContent.innerHTML = `
        <div class="empty-state">
          <div>
            <span class="empty-state-icon">${icon("close")}</span>
            <h2>应用启动失败</h2>
            <p>${escapeHTML(error.message)}</p>
            <button class="button button-primary" onclick="location.reload()">重新加载</button>
          </div>
        </div>
      `;
    }
  }

  init();
})();
