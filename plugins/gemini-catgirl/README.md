# Gemini Catgirl Pet

为 **Google Antigravity** 打造的独立高清桌宠插件：完整保留参考立绘比例与发丝/粉金异瞳/双子星细节，以「泡面压」贴边坐姿停靠在聊天输入框顶边，支持与 **Music Aurora** 双向音乐联动以及与 **Obsidian Prism** 宠物双向互动。

## 核心特性

- **9 套高清透明立绘**：贴边坐姿、指尖逗双子星、比耶 Wink、猫爪招手、绕发梢、星光指挥棒、闭眼托腮打盹、拎起中割帧、拎起悬空态，纯 Canvas2D 原生 PNG 解码，零 CSP 拦截。
- **贴边坐姿与不挡点击**：长发与衣摆平铺在输入框顶边，仅小腿垂落；交互热区限定在上半身，垂腿区域 100% 鼠标穿透，绝不挡输入框文字与按钮；唤起菜单/模型选择器自动礼让隐藏，待发送区消失时自然重力掉落回坐。
- **自然动作与分部位物理**：
  - 坐着偶发错拍摆腿，空闲 45 秒自动闭眼打盹（`Zzz`）；
  - 随机手势池（逗双子星 / 比耶 Wink / 猫爪招手，150ms 丝滑过渡，下身 0 偏移）；
  - 打字仅脖颈歪头，并自动跟随**文字输入光标** 220ms 丝滑转身（文字气泡/歌名胶囊始终正向不反转）；
  - 拎起弹出大号粗体 **`！`**，双腿/长发/尾巴 60fps 连续摆入悬空态，左右腿独立刚性钟摆 + 蓬松卷发气流飘散。
- **与 Music Aurora 双向音乐联动**：
  - 放歌时双腿踩点轻晃 + 头部微点，上半身亮起专辑封面同色氛围光（不染脏输入框内部），悬停浮出毛玻璃歌名胶囊；
  - 自然切歌轻切手势飘音符，手动切歌触发**指挥家三拍子星轨手势**；
  - 抛起落座或单击戳她，正下方极光水面荡开涟漪。
- **与 Obsidian Prism 双向互动**：
  - 拖到 Clawd / 紫色小猫 / 白龙等小伙伴旁落座，会转头打招呼或把对方戳跳起来；右键「投喂小伙伴」可直接给旁边的小伙伴喂甜甜圈。

## 快速安装

### 方式一：已安装 Node.js (v22+)
```bash
cd plugins/gemini-catgirl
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
# 查看运行状态
npm run status

# 一键卸载并还原页面
npm run uninstall:plugin
```

## 致谢与形象来源

- 角色形象参考来自 B 站 UP 主 **[ZipZipPipe](https://space.bilibili.com/4168597)**，本插件仅用于个人学习与桌面美化用途，请尊重原作者版权。

## License

[MIT](./LICENSE)
