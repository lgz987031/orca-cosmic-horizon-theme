# Cosmic Horizon for Orca

[English](#english) | [简体中文](#简体中文)

![Cosmic Horizon Preview](images/screenshot-dark.webp)

| Cosmic Horizon Dark (Live Loop) | Cosmic Horizon · Executing (Live Loop) |
| :---: | :---: |
| ![Cosmic Horizon Dark Animation](images/preview-dark.gif) | ![Cosmic Horizon Executing Animation](images/preview-executing.gif) |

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

> **Note:** Installing from the Orca Plugin Directory loads the themes and looping video backgrounds automatically (content-only `data` plugins never run install hooks). The `launcher/` source files are **already bundled into your local Orca plugin folder**, so you **do not need to `git clone`** — just run one command after installing the plugin:

**Option 1 — One-line build directly from your installed Orca plugin (No `git clone` needed):**

```bash
P="$HOME/Library/Application Support/orca/plugins/lgz987031.cosmic-horizon-theme"
node "$P/$(cat "$P/current")/launcher/buildAppBundle.mjs"
```

**Option 2 — Or build from a cloned repository:**

```bash
git clone https://github.com/lgz987031/orca-cosmic-horizon-theme.git
cd orca-cosmic-horizon-theme
node launcher/buildAppBundle.mjs
```

This generates a locally ad-hoc signed `/Applications/Orca Cosmic.app` (zero edits to `/Applications/Orca.app`, zero signature breakage, zero resident background process):

- **Live visual control panel (`Cmd+Shift+G` / `✦` status bar button)**: Real-time frosted-glass control panel with 3 one-click presets (**Full FX** / **Minimal Office** / **Battery Saver**), live sliders and toggles (`<5ms` hot apply), one-click **Copy JSONC Config**, and smart `baseConfigHash` conflict protection.
- **Full-window transparency & visual polish**: Extends the animated background across chat, Start Page, left/right sidebars, App Rail, top tab bars, status bar, Settings, Workspace Kanban & Agent Dashboard drawers, Bot panels, rail pages, Monaco editor, active sidebar cards, and code blocks — with dedicated light-mode calibration.
- **Aurora glass composer & dynamic user bubbles**: Frosted glass input with rotating aurora border, typing energy boost + bottom pulse rail + caret stardust sparks, 3 AI thinking themes (`deepspace` / `nebula` / `emerald`), and an emerald completion flash; user message bubbles feature frosted aurora glass, slow rotating borders, enter sweep, and hover shimmer.
- **Composer top stage (3 modes + easter eggs)**: Switch between **`pet`** (auto-loads your active Orca pet sprite with walk/run/wait/wave/jump states & status bubbles; pairs great with [orca-violet-live-pet](https://github.com/lgz987031/orca-violet-live-pet)), **`comet`** (orbiting stardust probe), and **`waveform`** (reactive audio-like stardust waves). Double-click the top stage to cycle modes live.
- **Interactive mouse FX & GPU optimization**: Independent toggles for comet trail, constellation net, gravity ripples, and video parallax; always-on video playback (`always` / `visible` / `native`); `maxDpr` cap, offscreen bubble animation pausing via `IntersectionObserver`, and low-power mode.

#### Customize (`Cmd+Shift+G` or `~/.config/orca-cosmic/config.json`)

Press **`Cmd+Shift+G`** (or click **`✦`** on the bottom status bar) to tune everything live in Orca, or edit `~/.config/orca-cosmic/config.json` (JSONC with `//` and `/* ... */` comments) and **double-click `/Applications/Orca Cosmic.app` again** to hot-reload without restarting Orca.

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
  "userMessageStyle": {
    "enabled": true,                // Enable aurora glass styling on user message bubbles
    "opacity": 0.24,                // User bubble glass opacity (0~1)
    "blurPx": 12,                   // User bubble frosted blur radius in px (0~40)
    "auroraBorder": true,           // Soft aurora gradient border
    "animatedBorder": true,         // Slow rotating aurora border on all user bubbles
    "auroraSpeedSec": 12,           // Aurora border rotation period in seconds (3~60)
    "enterEffect": true,            // 0.8s lift-in & shimmer sweep on new messages
    "hoverSweep": true              // Hover starlight sweep & subtle lift
  },
  "composerTopWidget": {
    "mode": "pet",                  // "pet" | "comet" | "waveform" | "none"
    "size": 52,                     // Pet sprite height in px (32~96)
    "speed": 1,                     // Patrol/animation speed multiplier (0.3~2.5)
    "followCaret": true,            // React to caret X while typing
    "interactive": true,            // Hover wave & click jump on pet
    "modeCycleEasterEgg": true,     // Double-click top stage to cycle pet/comet/waveform
    "statusBubbles": true,          // Mini status bubbles on click / thinking / ready
    "hideNativePet": false          // Hide corner native pet while top-stage pet is active
  },
  "mouseEffects": {
    "enabled": true,                // Master toggle for background mouse FX
    "cometTrail": true,             // Cursor stardust comet trail
    "constellation": true,          // Drifting stars & cursor constellation net
    "gravityRipple": true,          // Click gravitational-wave ripples
    "parallax": true,               // Subtle background video parallax
    "intensity": 1                  // Visual intensity multiplier (0.2~2)
  },
  "performance": {
    "maxDpr": 1.5,                  // Cap FX canvas pixel ratio (1~2) to save GPU memory
    "pauseOffscreenBubbles": true,  // Pause offscreen user bubble animations automatically
    "lowPowerMode": false           // Force dpr=1, fewer particles & lighter blur
  },
  "visualPolish": {
    "translucentActiveCard": true,  // Translucent aurora glass on active sidebar card
    "translucentCode": true         // Translucent glass on chat code blocks & inline code
  },
  "controlPanel": {
    "enabled": true,                // Enable Cmd+Shift+G live control panel
    "showTriggerButton": true       // Show ✦ quick trigger button on status bar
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

> **说明**：从 Orca 插件广场安装时，系统会自动把主题、循环视频以及完整的 `launcher/` 源码一并下载到本机插件目录（因 `data` 级纯主题出于安全机制不执行安装后脚本，不会自动生成启动器）。**无需重新 `git clone`**，在商城安装插件后直接执行下面一行命令即可生成启动器：

**方式一：直接从已安装的 Orca 插件目录一行构建（推荐，免 `git clone`）：**

```bash
P="$HOME/Library/Application Support/orca/plugins/lgz987031.cosmic-horizon-theme"
node "$P/$(cat "$P/current")/launcher/buildAppBundle.mjs"
```

**方式二：或从克隆仓库构建：**

```bash
git clone https://github.com/lgz987031/orca-cosmic-horizon-theme.git
cd orca-cosmic-horizon-theme
node launcher/buildAppBundle.mjs
```

构建完成后会生成本地签名的 `/Applications/Orca Cosmic.app`（仅监听本机回环 `127.0.0.1:9229`，注入完毕立即退出、零常驻内存）。

#### 实时调参浮窗与配置（`Cmd+Shift+G` 或 `~/.config/orca-cosmic/config.json`）

按 **`Cmd+Shift+G`** 或点击底部状态栏右下角 **`✦`** 星光按钮即可呼出内置可视化调参浮窗（内置 **「全效炫酷 / 极简办公 / 省电模式」** 3 套一键预设、全部分区滑块实时 `<5ms` 生效，支持一键复制带中文注释 JSONC 配置）；也可直接编辑 `~/.config/orca-cosmic/config.json`（支持 `//` 与 `/* ... */` 注释）后再次双击 `/Applications/Orca Cosmic.app` 热刷新：

- **全局透度**：`chatOverlayOpacity`、`sidebarOverlayOpacity`、`pageOverlayOpacity`、`cardOverlayOpacity`、`backdropBlurPx`（完整覆盖新建页、左右侧栏、Bot 面板、设置页、看板/仪表板、二级页与 Monaco 编辑器）。
- **输入框极光三态动效（`composerStyle`）**：`enabled`、`opacity`、`blurPx`、`auroraSpeedSec`、`typingEffect`（打字充能与底部星轨脉冲）、`typingSparks`（光标微光星尘火花）、`thinkingEffect`（AI 思考态双向流光与扫描光丝）、`thinkingTheme`（`"deepspace"` 深空青紫 / `"nebula"` 星云紫金 / `"emerald"` 翡翠绿）、`completionPulse`（答完 0.85s 翡翠收束微闪）。
- **用户消息气泡动态效果（`userMessageStyle`）**：`enabled`、`opacity`（默认 `0.24`）、`blurPx`（默认 `12`）、`auroraBorder`、`animatedBorder`（全部气泡极光描边缓动）、`auroraSpeedSec`（旋转周期，默认 `12` 秒）、`enterEffect`（新消息 0.8s 轻浮入 + 斜向扫光）、`hoverSweep`（悬停星光斜扫与轻微上浮）。
- **输入框上沿动态舞台（`composerTopWidget`）**：`mode`（`"pet"` 宠物巡游 / `"comet"` 星际彗星光球 / `"waveform"` 星尘声波光带 / `"none"` 关闭）、`size`（宠物尺寸 `32~96px`）、`speed`（速度倍率 `0.3~2.5`）、`followCaret`（打字光标跟随/波峰响应）、`interactive`（悬停挥手与点击跳跃互动）、`modeCycleEasterEgg`（双击舞台循环切 `pet → comet → waveform` 彩蛋）、`statusBubbles`（点击/思考/答完极简状态微泡）、`hideNativePet`（开启上沿宠物时可选自动隐藏角落原生宠物；推荐搭配 [orca-violet-live-pet](https://github.com/lgz987031/orca-violet-live-pet) 宠物模型）。
- **鼠标背景交互（`mouseEffects`）**：`enabled`、`cometTrail`（彗星尾迹）、`constellation`（星座连线）、`gravityRipple`（点击引力波）、`parallax`（背景微视差）、`intensity`（强度 `0.2~2`）。
- **GPU 性能与续航（`performance`）**：`maxDpr`（默认 `1.5`，大幅降低 Retina 显存开销）、`pauseOffscreenBubbles`（滚出视口的历史气泡自动暂停动画）、`lowPowerMode`（低功耗省电模式）。
- **视觉细节与浮窗（`visualPolish` / `controlPanel`）**：`translucentActiveCard`（左侧栏选中卡透光玻璃）、`translucentCode`（AI 回复代码块与行内代码透光玻璃）、浅色模式专项精校，以及 `controlPanel.enabled` / `showTriggerButton`。
- **失焦播放策略（`backgroundAnimationMode`）**：`"always"`（始终不暂停）、`"visible"`（窗口可见时播、最小化暂停）、`"native"`（原生失焦暂停）。

## 校验与测试 / Validation & Tests

```bash
orca plugin validate . --json
node --test launcher/launcher.test.mjs
node launcher/buildAppBundle.mjs
```

## License

[MIT](LICENSE)

