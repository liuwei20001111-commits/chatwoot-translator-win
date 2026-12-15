# Chatwoot Translator (Windows 桌面端)

一个专为 Chatwoot 客服打造的 Windows 桌面应用程序，内置**多语言双向实时翻译**、**原生 Windows 消息通知**与**系统托盘后台驻留**，支持通过 **GitHub Actions** 云端自动编译打包 `.exe` 安装包与便携版。

## 核心功能

1. **多语言双向实时翻译**
   - **接收自动翻译**：客户发来的外语消息会自动检测语种并在消息下方实时显示译文卡片。
   - **回复双向翻译**：在输入框用母语（如中文）输入后，点击右下角 **「🌐 翻译」**（快捷键 `Alt + T`）或 **「🚀 翻译并发送」**（快捷键 `Ctrl + Shift + Enter`），自动翻译为客户当前使用的语言。
   - **单条按需翻译**：每条消息旁均提供 `🌐 译` 按钮，随时手动重新翻译。
2. **多种翻译引擎可选**
   - **Google 翻译**：开箱即用，无需 API Key。
   - **OpenAI / DeepSeek / 兼容 API**：支持自定义 Base URL 与模型（如 `gpt-4o-mini`、`deepseek-chat`），客服语境翻译更自然。
   - **DeepL API**：支持 Free 与 Pro 密钥。
3. **Windows 原生消息通知与托盘驻留**
   - 拦截 Chatwoot 网页通知并监听后台新消息，支持在 Windows 通知弹窗中**直接显示译文**。
   - 点击通知一键唤醒主窗口；关闭窗口默认最小化到系统托盘，不漏掉任何客户消息。

## 使用 GitHub 云端编译 Windows (.exe)

无需在本地安装 Node.js 或编译环境，只需以下几步即可由 GitHub Actions 自动构建：

1. 在 GitHub 上创建一个新仓库（公开或私有均可）。
2. 将本项目解压后的全部文件（**注意包含隐藏文件夹 `.github/`**）上传/推送到仓库的 `main` 分支：
   ```bash
   git init
   git add .
   git commit -m "init chatwoot translator"
   git branch -M main
   git remote add origin https://github.com/<你的用户名>/<你的仓库名>.git
   git push -u origin main
   ```
3. 打开 GitHub 仓库顶部的 **Actions** 标签页，等待 `Build Windows Application` 工作流运行完成（约 2~3 分钟）。
4. 点击该次运行记录，在底部的 **Artifacts** 区域下载 `Chatwoot-Translator-Windows-x64.zip`，解压即可获得：
   - `Chatwoot-Translator-1.0.0-x64.exe`（标准安装包）
   - `Chatwoot-Translator-Portable-1.0.0-x64.exe`（免安装便携版）
5. 如需发布正式 Release，可推送 tag（如 `git tag v1.0.0 && git push origin v1.0.0`），工作流会自动创建 GitHub Release 并附带 `.exe` 文件。

## 首次使用

1. 运行安装好的 **Chatwoot Translator**。
2. 点击顶部工具栏右上角的 **「⚙ 设置」**，填入你的 Chatwoot 服务器地址（默认 `https://app.chatwoot.com`，支持自建私有域名）。
3. 选择你的母语（默认简体中文）及偏好的翻译引擎，保存后即可登录使用。
