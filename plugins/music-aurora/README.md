# Music Aurora

为 **Google Antigravity** 打造的独立音乐氛围极光插件：自动读取 **QQ 音乐** 正在播放的专辑封面主色调，将页面底部光带染成柔和极光并随 QQ 音乐音频实时呼吸起伏，同时附带输入框键入涟漪与底边同色微光反馈。

## 核心特性

- **专辑封面实时取色（Windows SMTC）**：通过 Windows 原生媒体会话接口读取 `QQMusic.exe` 当前曲目与封面缩略图，自动提取 3 组协调极光色并做暗色提亮保护，切歌时平滑渐变过渡。
- **按进程独占音频律动（WASAPI Process Loopback）**：仅捕获 `QQMusic.exe` 进程树音频（不混入系统提示音、视频或游戏声音），3 频段平滑包络 + 自适应增益（AGC），小音量下也能柔和起伏。
- **输入框键入反馈**：
  - 光标正下方的极光脊线泛起柔和的水面涟漪与跟随微光；
  - 输入框底边同步当前专辑封面色的阻尼微光条，回车发送时触发横向流光扫过；暂停音乐时自动回落为主题强调色。
- **与 Obsidian Prism 礼让共存**：QQ 音乐播放时自动淡出 Obsidian Prism 原生底部光带并接管极光；暂停播放后平滑交还并回落至 `0fps` 休眠。
- **零外部依赖**：无需安装 npm 依赖或 .NET SDK，安装时自动调用 Windows 自带 `csc.exe` 现场编译轻量采集器。

## 环境要求

- **操作系统**：Windows 10 (Build 20348+) / Windows 11（需支持 WASAPI Process Loopback 与 SMTC）
- **客户端**：Antigravity 桌面端（已启用 `--remote-debugging-port=0`）
- **播放器**：QQ 音乐桌面端（`QQMusic.exe`）

## 快速安装

### 方式一：已安装 Node.js (v22+)
```bash
git clone https://github.com/20051111/antigravity-plugin.git
cd antigravity-plugin/plugins/music-aurora
npm run install:plugin
```

### 方式二：无全局 Node.js（直接复用 Antigravity 内置运行时）
在 PowerShell 中执行：
```powershell
$env:ELECTRON_RUN_AS_NODE = "1"
& "$env:LOCALAPPDATA\Programs\antigravity\Antigravity.exe" tools/install-plugin.cjs --install
```

### 常用维护命令
```bash
# 查看运行状态（守护进程、连接窗口数、当前曲目与色板）
npm run status

# 仅重新编译 C# 采集器
npm run build:helper

# 一键卸载并还原页面
npm run uninstall:plugin
```

## 目录结构

```text
music-aurora/
├── plugin.json                    # Antigravity 原生插件清单
├── package.json                   # 脚本入口
├── assets/logo.svg                # 插件图标
├── helper/Program.cs              # Windows 原生 SMTC 封面取色 + WASAPI 按进程音频采集器
├── renderer/aurora-client.js      # WebGL2 / Canvas2D 柔和极光与输入框键入反馈
├── sidecars/daemon/               # Sidecar 守护进程（CDP 注入与数据桥接）
└── tools/install-plugin.cjs       # 编译 / 部署 / 卸载 / 状态自检工具
```

## License

[MIT](./LICENSE)
