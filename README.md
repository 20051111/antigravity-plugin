# antigravity-plugin

Plugins for Google Antigravity.

## 插件列表

| 插件 | 目录 | 平台 | 简介 |
| :--- | :--- | :--- | :--- |
| **Music Aurora** | [`plugins/music-aurora/`](./plugins/music-aurora) | Windows 10/11 | 读取 QQ 音乐当前播放的专辑封面主色调，将 Antigravity 底部光带染成柔和极光并随 QQ 音乐音频实时呼吸起伏，同时附带输入框光标水面涟漪与底边同色微光反馈。 |
| **Gemini Catgirl Pet** | [`plugins/gemini-catgirl/`](./plugins/gemini-catgirl) | Windows 10/11 | 独立高清 Gemini 猫猫桌宠（角色形象参考自 B 站 UP 主 [ZipZipPipe](https://space.bilibili.com/4168597)），完整保留参考立绘比例，停靠在聊天输入框上方，支持呼吸起伏、点击/摸头/拖拽抛物线、滚轮缩放与右键菜单，与 Music Aurora / Obsidian Prism 零冲突联动共存。 |

## 快速开始

```bash
git clone https://github.com/20051111/antigravity-plugin.git
cd antigravity-plugin/plugins/music-aurora
npm run install:plugin
```

> 无全局 Node.js 时，可按各插件目录内 `README.md` 的说明，直接复用 Antigravity 内置运行时一键安装。
