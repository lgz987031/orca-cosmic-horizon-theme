# Cosmic Horizon for Orca

[English](#english) | [简体中文](#简体中文)

![Cosmic Horizon Preview](images/screenshot-dark.webp)

---

## English

**Cosmic Horizon** is a content-only, approval-free (`execution: "data"`) theme plugin for [Orca](https://orca.dev) featuring paired dark, light, and emerald executing UI themes, seamless looping Gargantua gravitational-lensing black-hole video wallpapers, and matching 20-color ANSI terminal palettes.

It also includes an **optional, non-invasive macOS launcher** (`launcher/`, pure source code, no binaries committed) that unlocks full-window transparency across sidebars/settings/kanban/editors, an aurora glass chat composer with three-state animations, interactive mouse effects, and always-on background playback without ever modifying `Orca.app`.

### Included Themes

- **Cosmic Horizon Dark** — Deep-space indigo and sky-blue ring palette with looping black-hole wallpaper & matching ANSI terminal theme.
- **Cosmic Horizon Light** — Soft nebula light palette with indigo/cyan accents, looping wallpaper & matching ANSI terminal theme.
- **Cosmic Horizon · Executing (Dark)** — Emerald-teal warp variant with high-energy looping wallpaper & matching ANSI terminal theme.

### Install from Orca Plugin Directory

1. Open Orca **Settings → Plugins** and search for **Cosmic Horizon**, or install via CLI:
   ```bash
   orca plugin install lgz987031/orca-cosmic-horizon-theme
   ```
2. Open **Settings → Appearance** and select `Cosmic Horizon Dark` / `Cosmic Horizon Light` / `Cosmic Horizon · Executing (Dark)` for both **App Theme** and **Terminal Theme**.
3. Open **Settings → Terminal → Window → Background opacity** and lower it below `1` (e.g. `0.85`), and make sure **Reduce visual effects** is turned off so the looping video background is visible.

### Optional: Full-Window Transparent Mode (macOS)

> **Note:** Installing the theme plugin from the Orca Plugin Directory loads the themes and looping video backgrounds only. To remove Orca's built-in 80% chat veil and extend the wallpaper across sidebars, settings, kanban, and editors, build the optional local launcher from source:

```bash
git clone https://github.com/lgz987031/orca-cosmic-horizon-theme.git
cd orca-cosmic-horizon-theme
node launcher/buildAppBundle.mjs
```

This generates a locally ad-hoc signed `/Applications/Orca Cosmic.app` (zero edits to `/Applications/Orca.app`, zero signature breakage, zero resident background process):

- **Full-window transparency**: Extends the animated background across chat, left/right sidebars, App Rail, tab bar, status bar, Settings, Workspace Kanban & Agent Dashboard drawers, rail pages, and Monaco editor.
- **Aurora glass chat composer**: Frosted glass input with rotating conic-gradient aurora border, typing energy boost + bottom pulse rail + caret stardust sparks, three selectable AI thinking themes (`deepspace` / `nebula` / `emerald`), and an emerald completion flash.
- **Interactive background mouse effects**: Comet stardust trail, cursor constellation net, click gravity ripples, and smooth video parallax — each independently toggleable.
- **Always-on background video**: Keeps the video wallpaper animating while unfocused (`always` / `visible` / `native`).

#### Customize (`~/.config/orca-cosmic/config.json`)

The launcher creates `~/.config/orca-cosmic/config.json` with inline JSONC (`//` and `/* ... */`) comments. Edit any value or toggle and **double-click `/Applications/Orca Cosmic.app` again** to hot-reload styles and effects without restarting Orca.

```jsonc
{
  "chatOverlayOpacity": 0.1,        // Chat canvas veil opacity (0~1)
  "sidebarOverlayOpacity": 0.1,     // Left/right sidebar & bar opacity (0~1)
  "pageOverlayOpacity": 0.1,        // Settings/kanban/rail page/editor opacity (0~1)
  "cardOverlayOpacity": 0,          // Card surface opacity (0~1)
  "backdropBlurPx": 0,              // Global sidebar/page backdrop blur in px (0~40)
  "debugPort": 9229,                // Localhost-only CDP port (127.0.0.1)
  "orcaAppPath": "/Applications/Orca.app",
  "composerStyle": {
    "enabled": true,                // Enable aurora glass composer styling
    "opacity": 0.38,                // Glass surface opacity (0~1)
    "blurPx": 14,                   // Frosted glass blur radius in px (0~40)
    "auroraSpeedSec": 6,            // Focused aurora rotation period in seconds
    "typingEffect": true,           // Typing border boost & bottom rail pulse
    "typingSparks": true,           // Caret stardust sparks while typing
    "thinkingEffect": true,         // AI thinking/streaming animation
    "thinkingTheme": "deepspace",   // "deepspace" | "nebula" | "emerald"
    "completionPulse": true         // 0.85s emerald flash on response completion
  },
  "mouseEffects": {
    "enabled": true,                // Master toggle for background mouse FX
    "cometTrail": true,             // Cursor stardust comet trail
    "constellation": true,          // Drifting stars & cursor constellation net
    "gravityRipple": true,          // Click gravitational-wave ripples
    "parallax": true,               // Subtle background video parallax
    "intensity": 1                  // Visual intensity multiplier (0.2~2)
  },
  "backgroundAnimationMode": "always" // "always" | "visible" | "native"
}
```

---

## 简体中文

**引力视界（Cosmic Horizon）** 是一款面向 [Orca](https://orca.dev) 的零审批纯主题插件（`execution: "data"`），内置深色、浅色与翡翠跃迁三套 UI 配色、Gargantua 黑洞引力透镜无缝循环动态视频背景及配套 20 色 ANSI 终端色板。

仓库同时以纯文本源码形式附带**可选的 macOS 无侵入全窗透明启动器**（`launcher/`，绝不修改 `/Applications/Orca.app`、不破签名），支持全窗无蒙层透明、极光流光玻璃三态聊天输入框、4 项可独立开关的鼠标背景交互特效以及窗口失焦常驻动画。

### 包含主题

- **Cosmic Horizon Dark**：深空靛蓝 + 天蓝光环，搭配无缝循环黑洞视频背景与配套终端色板。
- **Cosmic Horizon Light**：星云浅白 + 靛青光晕，搭配无缝循环视频背景与配套终端色板。
- **Cosmic Horizon · Executing (Dark)**：翡翠绿跃迁态深色变体，搭配高频跃迁视频背景与配套终端色板。

### 基础安装与启用（全平台免审批）

1. 在 Orca **设置 → 插件** 中搜索 **Cosmic Horizon** 安装，或使用命令行安装：
   ```bash
   orca plugin install lgz987031/orca-cosmic-horizon-theme
   ```
2. 打开 **设置 → 外观**，在应用主题与终端主题中选择 `Cosmic Horizon Dark` / `Cosmic Horizon Light` / `Cosmic Horizon · Executing (Dark)`。
3. 打开 **设置 → 终端 → 窗口 → 背景不透明度**，将滑块调至 `< 1`（例如 `0.85`），并确认未勾选 **减少视觉效果**，即可显示动态星空视频背景。

### 可选增强：macOS 全窗无蒙层透明模式

> **说明**：从 Orca 插件广场直接安装仅加载主题与循环视频背景。如需去除 Orca 原生 80% 聊天区黑色蒙层、将动态星空铺满左右侧栏/设置页/看板/二级页/编辑器，并启用极光三态输入框、鼠标背景交互与失焦常驻动画，可在本地由源码构建启动器：

```bash
git clone https://github.com/lgz987031/orca-cosmic-horizon-theme.git
cd orca-cosmic-horizon-theme
node launcher/buildAppBundle.mjs
```

构建完成后会生成本地签名的 `/Applications/Orca Cosmic.app`（仅监听本机回环 `127.0.0.1:9229`，注入完毕立即退出、零常驻内存）。

#### 参数自定义（`~/.config/orca-cosmic/config.json`）

首次运行会自动生成带完整中文行尾 `//` 注释的 JSONC 配置文件（支持 `//` 与 `/* ... */` 注释）：

- **全局透度**：`chatOverlayOpacity`、`sidebarOverlayOpacity`、`pageOverlayOpacity`、`cardOverlayOpacity`、`backdropBlurPx`。
- **输入框极光三态动效（`composerStyle`）**：`enabled`、`opacity`、`blurPx`、`auroraSpeedSec`、`typingEffect`（打字充能与底部星轨脉冲）、`typingSparks`（光标微光星尘火花）、`thinkingEffect`（AI 思考态双向流光与扫描光丝）、`thinkingTheme`（`"deepspace"` 深空青紫 / `"nebula"` 星云紫金 / `"emerald"` 翡翠绿）、`completionPulse`（答完 0.85s 翡翠收束微闪）。
- **鼠标背景交互（`mouseEffects`）**：`enabled`、`cometTrail`（彗星尾迹）、`constellation`（星座连线）、`gravityRipple`（点击引力波）、`parallax`（背景微视差）、`intensity`（强度 `0.2~2`）。
- **失焦播放策略（`backgroundAnimationMode`）**：`"always"`（始终不暂停）、`"visible"`（窗口可见时播、最小化暂停）、`"native"`（原生失焦暂停）。

修改任意数值或开关后，**直接再次双击 `/Applications/Orca Cosmic.app`** 即可热刷新当前窗口，无需重启 Orca。

## 校验与测试 / Validation & Tests

```bash
orca plugin validate . --json
node --test launcher/launcher.test.mjs
node launcher/buildAppBundle.mjs
```

## License

[MIT](LICENSE)

