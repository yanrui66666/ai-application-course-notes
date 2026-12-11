# 知序 · 人工智能应用课程笔记

一个零构建、本地优先的 AI 课程笔记工作台。支持：

- 新建、编辑、分类、收藏和搜索课程笔记
- 上传 Word、Excel、PDF、PPT、TXT 和 Markdown 文档
- 自动提取文档正文，并生成可编辑的重点摘要
- 汇总笔记与文档重点，查看已学内容
- 导出 Markdown 笔记与完整 JSON 备份
- 桌面端与移动端响应式布局

## 公网地址

已部署到 BrewPage：

https://zxjl9ogr3n.brewpage.app/

这是无需账号的临时静态托管，当前有效期至 **2027-01-10**。如需长期稳定域名，可将本目录重新部署到 Netlify、Vercel、Cloudflare Pages 或自己的服务器。

## 本地启动

在 PowerShell 中运行：

```powershell
powershell -ExecutionPolicy Bypass -File .\server.ps1 -Port 8080
```

然后访问 `http://127.0.0.1:8080`。

网站是纯静态应用，也可以将整个目录部署到任意静态托管服务。不要直接双击 `index.html` 使用，因为浏览器的本地文件限制会影响本地资料库和 PDF Worker。

## 数据说明

笔记和上传文件保存在当前浏览器的 IndexedDB 中，不会自动同步到不同设备。请使用设置中的“导出完整备份”定期备份。清除浏览器站点数据会删除本地资料。

支持自动正文提取的格式：

| 格式 | 能力 |
| --- | --- |
| `.docx` | 提取段落文本 |
| `.xlsx` / `.xls` / `.csv` | 提取工作表内容 |
| `.pdf` | 提取文字层，扫描版需先 OCR |
| `.pptx` | 提取每页文本框内容 |
| `.txt` / `.md` | 直接读取文本 |

单文件上限为 30 MB，单份文档最多提取 16 万字符。
