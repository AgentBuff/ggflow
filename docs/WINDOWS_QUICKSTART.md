# GGFlow · Windows x64 预览版 0.3.5

在 Antigravity 里用自己的 Google Flow 账号查价、确认生成，并尝试把原图或视频带回工程。这个流程不需要 Chrome 扩展或 API Key。英文说明见下方。

本预览版尚未在 Windows 真机上完成登录、扣点与作品回传验收。请先用已有项目核对邮箱、余额和报价，不必花积分。包内两个 Windows 程序尚未签名。如果 Windows 或单位策略阻止运行，请停止使用并反馈提示，不要关闭安全保护。

## 安装一次

准备好 Windows x64、[Antigravity App 2.34.0 或更新版本](https://antigravity.google/docs/mcp-apps/)、普通版 Google Chrome 和一个能使用 [Google Flow](https://flow.google.com/) 的个人 Google 账号。两个应用都用普通权限打开，不要选「以管理员身份运行」。登录、查价和生成需要保持 Chrome 开启。

升级时，请先完成待取回任务，将旧的 ggflow 文件夹移到插件目录外备份。请勿合并两个版本。

1. 在资源管理器里右键点击文件名以 Windows-x64-preview.zip 结尾的安装包，选择「全部提取」。打开解压后的文件夹，找到里面含有 plugin.json 的 ggflow 文件夹。
2. 按 Win + E 新开一个资源管理器窗口。在地址栏粘贴下面这行，按回车。

   `%USERPROFILE%\.gemini\config\plugins\`

3. 如果路径不存在，先在地址栏输入 %USERPROFILE%，再依次创建缺少的 .gemini、config 和 plugins 文件夹。将整个 ggflow 文件夹复制到 plugins 里。安装后检查文件位置。

   `%USERPROFILE%\.gemini\config\plugins\ggflow\plugin.json`

4. 打开 Antigravity，在 Customizations → Installed 中确认 GGFlow 已启用，再打开 GGFlow → Google Flow。找不到时，检查是否多套了一层同名文件夹。保存工作并等其他任务结束后，可重新打开 Antigravity。

## 第一次连接

- **已有项目**　在 Chrome 中打开目标账号的 Flow 项目素材库，保持该标签页选中、窗口未最小化。把它放在其他 Chrome 窗口前面，再回插件点「连接当前项目」。
- **第一次使用**　点「用 Google 账号登录 Flow」。请在 Chrome 里亲自选账号、完成 Google 验证和「开始使用」提示。核对官网头像后，若需要空白项目，再回插件点「确认账号并新建项目」。没有收到创建结果时先检查官网，不要重复新建。
- **多个账号**　建议每个账号各用一个 Chrome 窗口，分别选中对应项目。点「切换账号」→「刷新列表」，选择目标邮箱。没看到时可点「添加账号」，亲自在 Chrome 中登录。若项目已关，点「在 Chrome 打开」并等待核对。切换后请重新查价。有作品待取回时先处理这笔任务。

## 先查价，不花积分

1. 在面板里核对邮箱、项目名和剩余积分。若提示「未显示余额」，点「检查连接」或在官网查看。选「生图」或「生视频」，输入描述，例如「一只纸船在晨光中的湖面漂过」。
2. 点「查看所需积分」。查价会在官网选择模型和单份输出，不提交生成。只想测试连接，到这里即可停下。
3. 要生成时，核对官网账号、价格和参数，在两分钟内点一次「确认生成」。Google Flow 按该账号结算积分。自动拆层、Omni API 等另用所配置服务的额度，单独计费。只使用 Google Flow 面板可跳过 API 设置。
4. 保持面板和 Chrome 项目窗口打开，选中项目标签页，不要最小化。将 Chrome 下载位置设为 Windows 的「下载」文件夹，遇到下载确认请自行处理。插件会尝试把原图加入图层，把 MP4 加入时间线。视频导入需要可用的 Windows 媒体组件，或 FFmpeg 和 FFprobe。

## 等待太久或没收到作品

- 关闭面板或点「暂停检查」会暂停自动检查，官网任务可能仍在继续。提交后 30 分钟内回到原本地工程，若看到「继续检查并自动取回」，可点它恢复。
- 提交后 7 天内可点「查找已生成的作品」，在原账号和原项目中核对标题与类型，再选择要取回的原件。查找不消耗积分，不会再次生成。若下载过，请先检查本地工程和「下载」文件夹。若标题重复、下载位置不同或已超过 7 天，可在官网下载原件拖入面板。请勿为了找回作品重复提交。
- 本机一次只保留一笔待取回记录。先完成取回，再切换账号或提交下一次生成。如果已手动导入或不再需要找回，点「放弃取回」→「清除本机记录」。这会结束本机跟踪，不会取消官网任务或删除官网作品。想稍后再查时选「保留记录」。

## 隐私和帮助

插件通过 Windows UI Automation 操作普通 Chrome 里选中的 Flow 页面。登录和验证在 Google 页面由你完成。不要将密码或验证码发给任何人。提交会把提示词发给 Google Flow。取回时最多 60 秒匹配「下载」里的新文件名。

本机为最近最多 10 个账号记录打码邮箱、邮箱摘要和上次项目路径。待取回记录含项目路径、任务状态和用于比对的摘要。这些记录不保存完整邮箱、积分余额、密码、Cookie、提示词或提交授权。点「切换账号」→「忘记」可移除其他账号的项目记录。当前连接用「断开并忘记」。这不会退出 Google 或删除官网作品。

需要排查时参阅 [Windows 验收说明](./WINDOWS_VERIFY.md)。日常使用无需运行诊断脚本。卸载前先备份本地作品，再将 ggflow 文件夹移出插件目录。另见 [Antigravity 本地插件安装说明](https://antigravity.google/docs/plugins/) 和 [Google Flow 使用条件](https://support.google.com/flow/answer/16353333)。

## English · Windows x64 preview

This preview still needs real Windows checks for sign-in, credit spending and original downloads. Both Windows helper programs are unsigned. If Windows or your organization blocks them, stop and report the message. Keep security settings enabled.

Use [Antigravity App 2.34.0 or later](https://antigravity.google/docs/mcp-apps/) and regular Google Chrome with standard user privileges. You need a personal Google account with [access to Flow](https://support.google.com/flow/answer/16353333?hl=en). No Chrome extension or API key is required for this workflow.

1. Finish any pending imports before upgrading. Back up an older ggflow folder outside the plugins directory. Keep the two versions separate.
2. In File Explorer, right-click the Windows x64 preview ZIP and select Extract All. Copy the entire ggflow folder containing plugin.json into the following directory. Create any missing folders under %USERPROFILE% first.

   `%USERPROFILE%\.gemini\config\plugins\`

3. Check Customizations → Installed, then open GGFlow → Google Flow. Bring your existing Flow project’s library to the front of Chrome and choose Connect current project. Otherwise, choose Sign in to Flow with Google. Complete verification and any welcome prompts yourself. Check the avatar before choosing Confirm account and create project. If the result is unclear, check Flow before creating another project.
4. Keep the project tab selected and the window open without minimizing it. For multiple accounts, select each project in its own Chrome window. Choose Switch account → Refresh list, or Add account to sign in yourself. Check the price again after switching.
5. Check your email, project and balance. For an unknown balance, use Check connection or check Flow directly. Enter a prompt and choose Check credits. This selects the model and one output. Stop here to test without spending credits.
6. To generate, verify the account, cost and settings, then choose Confirm generation once within two minutes. Google Flow charges the selected account. Optional services such as automatic layer extraction and Omni API are billed separately.
7. Leave the panel open and use the Windows Downloads folder. GGFlow tries to import images as layers and videos as timeline clips. Video import requires working Windows media components or FFmpeg and FFprobe.

### Recover a delayed result

- Closing the panel or choosing Pause checks pauses tracking. Within 30 minutes of submission, return to the same local project and choose Resume and import if available.
- For up to 7 days after submission, choose Find completed work to check the original account and project. Searching costs no credits and never submits a new job. Check the title and media type before importing. If a download was attempted, check your project and Downloads first. If import fails, download the original and drag it into the panel. Never regenerate to recover a download.
- Resolve the one pending import before switching accounts or generating again. To end tracking after a manual import, choose Stop recovery → Clear local record. This leaves the job and existing work on Flow intact. Choose Keep record to check later.

The bundled helper uses Windows UI Automation with visible Flow controls. Sign in only on Google’s page. When you submit, Flow receives your prompt. Imports check new filenames in Downloads for up to 60 seconds. The local account list keeps a masked address, email hash and project path for up to 10 recent accounts. Recovery keeps the project path, status and comparison hashes. These records omit passwords, cookies, full addresses, balances, prompts and approvals. Forgetting a connection leaves Google projects intact.

To uninstall, back up your work and move the plugin folder out of the plugins directory. For optional checks, see [Windows verification](./WINDOWS_VERIFY.md).

GGFlow 是独立插件，与 Google 无隶属关系。GGFlow is an independent plugin unaffiliated with Google.
