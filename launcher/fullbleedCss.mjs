//
//  fullbleedCss.mjs
//  orca-cosmic-horizon-theme
//
//  Created by lgz987031 on 2026/12/29.
//

import { normalizeCosmicConfig } from "./cosmicConfigCore.mjs";

/** 注入到 Orca 渲染页 <head> 中的样式节点固定 ID，保证重复注入幂等覆盖。 */
export const COSMIC_STYLE_ELEMENT_ID = "orca-cosmic-fullbleed";

/**
 * 将 0~1 的浮点不透明度格式化为干净的 CSS 百分比字符串（最多保留 2 位小数）。
 * @param {number} opacity 0~1 区间不透明度。
 * @returns {string} CSS 百分比文本，例如 "10%" 或 "12.5%"。
 */
export function formatOpacityPercent(opacity) {
  const pct = Math.round(opacity * 10000) / 100;
  return `${pct}%`;
}

/** 三套 AI 思考态配色预设表（与预览确认版保持一致）。 */
const THINKING_THEME_PRESETS = Object.freeze({
  deepspace: Object.freeze({
    c1: "#38bdf8",
    c2: "#818cf8",
    c3: "#c084fc",
    c4: "#0ea5e9",
    glow1: "#38bdf8",
    glow2: "#818cf8",
    speed: "3.4s",
  }),
  nebula: Object.freeze({
    c1: "#f59e0b",
    c2: "#e879f9",
    c3: "#fbbf24",
    c4: "#a855f7",
    glow1: "#f59e0b",
    glow2: "#c084fc",
    speed: "3.8s",
  }),
  emerald: Object.freeze({
    c1: "#34d399",
    c2: "#2dd4bf",
    c3: "#6ee7b7",
    c4: "#059669",
    glow1: "#34d399",
    glow2: "#2dd4bf",
    speed: "3.6s",
  }),
});

/**
 * 构建聊天输入框「极光流光边框 + 微磨砂玻璃 + 三态动效」样式片段。
 * 严格限定在 `:root[data-theme-background]` 下生效，仅使用伪元素与 `data-cosmic-*` 属性，零改动 React 子节点。
 * @param {{ enabled: boolean, opacity: number, blurPx: number, auroraSpeedSec: number, typingEffect?: boolean, thinkingEffect?: boolean, thinkingTheme?: "deepspace" | "nebula" | "emerald", completionPulse?: boolean }} composerStyle 归一化后的输入框配置。
 * @returns {string} 输入框 CSS 规则；关闭时返回空字符串。
 */
export function buildComposerAuroraCss(composerStyle) {
  if (!composerStyle.enabled) {
    return "";
  }

  const glassPct = formatOpacityPercent(composerStyle.opacity);
  const focusGlassPct = formatOpacityPercent(Math.min(1, composerStyle.opacity + 0.08));
  const trayGlassPct = formatOpacityPercent(Math.max(0.18, composerStyle.opacity * 0.78));
  const blurValue = `${composerStyle.blurPx}px`;
  const speedSec = `${composerStyle.auroraSpeedSec}s`;
  const idleSpeedSec = `${Math.round(composerStyle.auroraSpeedSec * 2.4 * 10) / 10}s`;
  const typingEnabled = composerStyle.typingEffect !== false;
  const thinkingEnabled = composerStyle.thinkingEffect !== false;
  const completionEnabled = composerStyle.completionPulse !== false;
  const thinkPreset =
    THINKING_THEME_PRESETS[composerStyle.thinkingTheme] || THINKING_THEME_PRESETS.deepspace;
  const composerTargets = `:is(.native-chat-composer-card, [data-new-workspace-message-box], [data-start-page-box])`;
  const thinkingTarget = `[data-native-chat-root][data-native-chat-working="true"] .native-chat-composer-card`;

  // 构造输入态（Typing）样式：边框提亮加速、击键微浮回弹、底部星轨脉冲条
  const typingCss = typingEnabled
    ? `
/* 10b. 输入态（Typing）：击键能量充能、边框加速旋转与底部星轨光波 */
:root[data-theme-background] ${composerTargets}[data-cosmic-typing="true"] {
  box-shadow:
    inset 0 1px 0 color-mix(in srgb, var(--foreground) 24%, transparent),
    0 12px 34px -10px rgba(0, 0, 0, 0.56),
    0 0 30px -3px color-mix(in srgb, var(--cosmic-aurora-1) 62%, transparent),
    0 0 54px -10px color-mix(in srgb, var(--cosmic-aurora-2) 44%, transparent) !important;
}

:root[data-theme-background] ${composerTargets}[data-cosmic-typing="true"]::before {
  opacity: 1 !important;
  filter: brightness(1.3) saturate(1.25);
  animation-duration: 2.1s !important;
}

:root[data-theme-background] ${composerTargets}[data-cosmic-key-kick="true"] {
  transform: translateY(-0.5px) !important;
}

:root[data-theme-background] ${composerTargets}[data-cosmic-typing="true"]::after {
  opacity: 1;
  background-image: linear-gradient(
    90deg,
    transparent 0%,
    var(--cosmic-aurora-1) 28%,
    color-mix(in srgb, var(--foreground) 92%, var(--cosmic-aurora-1)) 50%,
    var(--cosmic-aurora-2) 72%,
    transparent 100%
  );
  background-size: 62% 2px;
  background-position: var(--cosmic-typing-pos) 100%;
  background-repeat: no-repeat;
  animation: orca-cosmic-typing-rail 1.25s ease-in-out infinite alternate;
}

:root[data-theme-background] ${composerTargets}[data-cosmic-typing="true"] button.bg-primary:not(:disabled) {
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.36),
    0 0 22px color-mix(in srgb, var(--cosmic-aurora-1) 76%, transparent),
    0 0 0 2px color-mix(in srgb, var(--cosmic-aurora-1) 26%, transparent) !important;
}
`
    : "";

  // 构造 AI 思考态（Thinking）样式：支持三套色板预设、双对称加速扫描光束与顶部雷达光丝 + 玻璃潮汐呼吸
  const thinkingCss = thinkingEnabled
    ? `
/* 10c. AI 思考态（Thinking · ${composerStyle.thinkingTheme || "deepspace"}）：双对称扫描光束 + 顶部雷达光丝与潮汐呼吸 */
:root[data-theme-background] ${thinkingTarget} {
  --cosmic-think-1: ${thinkPreset.c1};
  --cosmic-think-2: ${thinkPreset.c2};
  --cosmic-think-3: ${thinkPreset.c3};
  --cosmic-think-4: ${thinkPreset.c4};
  --cosmic-think-glow-1: ${thinkPreset.glow1};
  --cosmic-think-glow-2: ${thinkPreset.glow2};
  --cosmic-think-speed: ${thinkPreset.speed};
  box-shadow:
    inset 0 1px 0 color-mix(in srgb, var(--foreground) 18%, transparent),
    0 11px 30px -10px rgba(0, 0, 0, 0.54),
    0 0 26px -4px color-mix(in srgb, var(--cosmic-think-glow-1) 50%, transparent),
    0 0 46px -12px color-mix(in srgb, var(--cosmic-think-glow-2) 38%, transparent) !important;
}

:root[data-theme-background] ${thinkingTarget}::before {
  opacity: 1;
  background: conic-gradient(
    from var(--cosmic-aurora-angle),
    var(--cosmic-think-1) 0deg,
    transparent 52deg,
    var(--cosmic-think-2) 118deg,
    var(--cosmic-think-3) 180deg,
    transparent 232deg,
    var(--cosmic-think-4) 300deg,
    var(--cosmic-think-1) 360deg
  );
  animation:
    orca-cosmic-aurora-spin var(--cosmic-think-speed) linear infinite,
    orca-cosmic-think-breathe 2.8s ease-in-out infinite;
}

:root[data-theme-background] ${thinkingTarget}::after {
  opacity: 1;
  background-image:
    linear-gradient(90deg, transparent 0%, var(--cosmic-think-1) 36%, var(--cosmic-think-2) 64%, transparent 100%),
    radial-gradient(
      ellipse 80% 92% at 50% 0%,
      color-mix(in srgb, var(--cosmic-think-glow-1) calc(var(--cosmic-tide-alpha) * 100%), transparent),
      transparent 72%
    );
  background-size: 46% 2px, 100% 100%;
  background-position: var(--cosmic-scan-pos) 0, 50% 0;
  background-repeat: no-repeat, no-repeat;
  animation:
    orca-cosmic-scan-beam 2.5s cubic-bezier(0.4, 0, 0.2, 1) infinite alternate,
    orca-cosmic-glass-tide 2.8s ease-in-out infinite;
}
`
    : "";

  // 双态并存规则：AI 思考期间提前输入追问，同时保留顶部思考潮汐/雷达光丝与底部输入脉冲
  const dualStateCss =
    thinkingEnabled && typingEnabled
      ? `
/* 10d. 双态并行（思考中叠加打字追问）：多层背景同时保留顶部雷达潮汐与底部星轨输入脉冲 */
:root[data-theme-background] ${thinkingTarget}[data-cosmic-typing="true"] {
  box-shadow:
    inset 0 1px 0 color-mix(in srgb, var(--foreground) 24%, transparent),
    0 12px 34px -10px rgba(0, 0, 0, 0.56),
    0 0 32px -3px color-mix(in srgb, var(--cosmic-think-glow-1) 64%, transparent),
    0 0 56px -10px color-mix(in srgb, var(--cosmic-think-glow-2) 46%, transparent) !important;
}

:root[data-theme-background] ${thinkingTarget}[data-cosmic-typing="true"]::before {
  filter: brightness(1.32) saturate(1.24);
  animation:
    orca-cosmic-aurora-spin 2.1s linear infinite,
    orca-cosmic-think-breathe 2.2s ease-in-out infinite !important;
}

:root[data-theme-background] ${thinkingTarget}[data-cosmic-typing="true"]::after {
  opacity: 1;
  background-image:
    linear-gradient(90deg, transparent 0%, var(--cosmic-think-1) 36%, var(--cosmic-think-2) 64%, transparent 100%),
    radial-gradient(
      ellipse 80% 92% at 50% 0%,
      color-mix(in srgb, var(--cosmic-think-glow-1) calc(var(--cosmic-tide-alpha) * 100%), transparent),
      transparent 72%
    ),
    linear-gradient(
      90deg,
      transparent 0%,
      var(--cosmic-think-1) 28%,
      color-mix(in srgb, var(--foreground) 92%, var(--cosmic-think-1)) 50%,
      var(--cosmic-think-2) 72%,
      transparent 100%
    );
  background-size: 46% 2px, 100% 100%, 62% 2px;
  background-position: var(--cosmic-scan-pos) 0, 50% 0, var(--cosmic-typing-pos) 100%;
  background-repeat: no-repeat, no-repeat, no-repeat;
  animation:
    orca-cosmic-scan-beam 2.5s cubic-bezier(0.4, 0, 0.2, 1) infinite alternate,
    orca-cosmic-glass-tide 2.8s ease-in-out infinite,
    orca-cosmic-typing-rail 1.25s ease-in-out infinite alternate;
}
`
      : "";

  // 回答完成态（Completion Pulse）：0.85s 翡翠绿收束边框微闪与外光晕扩散
  const completionCss = completionEnabled
    ? `
/* 10e. 回答完成态（Completion Pulse）：0.85s 翡翠收束微闪后平滑回落空闲巡航 */
:root[data-theme-background] ${composerTargets}[data-cosmic-completed="true"] {
  animation: orca-cosmic-complete-glow 0.85s cubic-bezier(0.16, 1, 0.3, 1) forwards !important;
}

:root[data-theme-background] ${composerTargets}[data-cosmic-completed="true"]::before {
  opacity: 1 !important;
  background: conic-gradient(
    from var(--cosmic-aurora-angle),
    #34d399 0deg,
    #6ee7b7 120deg,
    #2dd4bf 240deg,
    #34d399 360deg
  ) !important;
  animation:
    orca-cosmic-aurora-spin 2.2s linear infinite,
    orca-cosmic-complete-ring 0.85s cubic-bezier(0.16, 1, 0.3, 1) forwards !important;
}
`
    : "";

  return `
/* 10. 聊天输入框美化：极光流光边框 + 微磨砂液态玻璃 + 三态动效（自动适配深/浅/翡翠主题） */
@property --cosmic-aurora-angle {
  syntax: "<angle>";
  inherits: false;
  initial-value: 0deg;
}

@property --cosmic-scan-pos {
  syntax: "<percentage>";
  inherits: false;
  initial-value: -20%;
}

@property --cosmic-tide-alpha {
  syntax: "<number>";
  inherits: false;
  initial-value: 0.14;
}

@property --cosmic-typing-pos {
  syntax: "<percentage>";
  inherits: false;
  initial-value: 0%;
}

@keyframes orca-cosmic-aurora-spin {
  from {
    --cosmic-aurora-angle: 0deg;
  }
  to {
    --cosmic-aurora-angle: 360deg;
  }
}

@keyframes orca-cosmic-think-breathe {
  0%, 100% {
    opacity: 0.74;
    filter: brightness(1);
  }
  50% {
    opacity: 1;
    filter: brightness(1.24);
  }
}

@keyframes orca-cosmic-scan-beam {
  0% {
    --cosmic-scan-pos: -25%;
  }
  100% {
    --cosmic-scan-pos: 125%;
  }
}

@keyframes orca-cosmic-glass-tide {
  0%, 100% {
    --cosmic-tide-alpha: 0.10;
  }
  50% {
    --cosmic-tide-alpha: 0.28;
  }
}

@keyframes orca-cosmic-typing-rail {
  0% {
    --cosmic-typing-pos: -10%;
  }
  100% {
    --cosmic-typing-pos: 110%;
  }
}

@keyframes orca-cosmic-send-breathe {
  0%, 100% {
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.24),
      0 0 14px -2px color-mix(in srgb, var(--cosmic-aurora-1) 52%, transparent);
  }
  50% {
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.32),
      0 0 20px color-mix(in srgb, var(--cosmic-aurora-1) 70%, transparent),
      0 0 0 1.5px color-mix(in srgb, var(--cosmic-aurora-1) 24%, transparent);
  }
}

@keyframes orca-cosmic-complete-glow {
  0% {
    box-shadow:
      inset 0 0 0 1px rgba(52, 211, 153, 0.28),
      0 10px 28px -10px rgba(0, 0, 0, 0.5),
      0 0 12px rgba(52, 211, 153, 0.45);
  }
  24% {
    box-shadow:
      inset 0 0 20px rgba(52, 211, 153, 0.34),
      0 12px 32px -10px rgba(0, 0, 0, 0.52),
      0 0 28px 1px rgba(52, 211, 153, 0.78),
      0 0 50px -8px rgba(45, 212, 191, 0.46);
  }
  100% {
    box-shadow:
      inset 0 1px 0 color-mix(in srgb, var(--foreground) 14%, transparent),
      0 8px 28px -12px rgba(0, 0, 0, 0.45),
      0 0 16px -6px color-mix(in srgb, var(--cosmic-aurora-1) 28%, transparent);
  }
}

@keyframes orca-cosmic-complete-ring {
  0% {
    filter: brightness(1.05);
  }
  24% {
    filter: brightness(1.42) saturate(1.25);
  }
  100% {
    filter: brightness(1);
  }
}

:root[data-theme-background] ${composerTargets} {
  --cosmic-composer-glass: color-mix(in srgb, var(--card) ${glassPct}, transparent);
  --cosmic-composer-glass-focus: color-mix(in srgb, var(--card) ${focusGlassPct}, transparent);
  --cosmic-aurora-speed: ${speedSec};
  --cosmic-aurora-idle-speed: ${idleSpeedSec};
  position: relative !important;
  isolation: isolate;
  contain: layout style !important;
  border-color: transparent !important;
  background-color: var(--cosmic-composer-glass) !important;
  background-image: linear-gradient(
    180deg,
    color-mix(in srgb, var(--foreground) 6%, transparent) 0%,
    transparent 44%
  ) !important;
  backdrop-filter: blur(${blurValue}) saturate(145%) !important;
  -webkit-backdrop-filter: blur(${blurValue}) saturate(145%) !important;
  box-shadow:
    inset 0 1px 0 color-mix(in srgb, var(--foreground) 14%, transparent),
    0 8px 28px -12px rgba(0, 0, 0, 0.45),
    0 0 16px -6px color-mix(in srgb, var(--cosmic-aurora-1) 28%, transparent) !important;
  transition:
    background-color 0.25s ease,
    box-shadow 0.28s ease,
    transform 0.16s ease !important;
}

/* 通过 mask-composite 仅在边框环渲染旋转极光渐变，保持内部玻璃清澈透出星空 */
:root[data-theme-background] ${composerTargets}::before {
  content: "";
  position: absolute;
  inset: -1px;
  border-radius: inherit;
  padding: 1.5px;
  pointer-events: none;
  z-index: 1;
  background: conic-gradient(
    from var(--cosmic-aurora-angle),
    color-mix(in srgb, var(--cosmic-aurora-1) 94%, transparent) 0deg,
    color-mix(in srgb, var(--cosmic-aurora-2) 88%, transparent) 95deg,
    color-mix(in srgb, var(--cosmic-aurora-3) 86%, transparent) 190deg,
    color-mix(in srgb, var(--cosmic-aurora-4) 90%, transparent) 280deg,
    color-mix(in srgb, var(--cosmic-aurora-1) 94%, transparent) 360deg
  );
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  -webkit-mask-composite: xor;
  mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  mask-composite: exclude;
  opacity: 0.56;
  animation: orca-cosmic-aurora-spin var(--cosmic-aurora-idle-speed) linear infinite;
  transition: opacity 0.25s ease, filter 0.25s ease;
}

/* 内部动效承载伪元素：空闲静默透明，输入态承载底部星轨脉冲，思考态承载顶部雷达光丝与潮汐呼吸 */
:root[data-theme-background] ${composerTargets}::after {
  content: "";
  position: absolute;
  inset: 1px;
  border-radius: inherit;
  pointer-events: none;
  z-index: 1;
  opacity: 0;
  transition: opacity 0.26s ease;
}

:root[data-theme-background] ${composerTargets}:hover {
  box-shadow:
    inset 0 1px 0 color-mix(in srgb, var(--foreground) 18%, transparent),
    0 10px 30px -10px rgba(0, 0, 0, 0.48),
    0 0 22px -5px color-mix(in srgb, var(--cosmic-aurora-1) 38%, transparent) !important;
}

:root[data-theme-background] ${composerTargets}:hover::before {
  opacity: 0.82;
}

:root[data-theme-background] ${composerTargets}:focus-within {
  background-color: var(--cosmic-composer-glass-focus) !important;
  background-image: linear-gradient(
    180deg,
    color-mix(in srgb, var(--foreground) 8%, transparent) 0%,
    transparent 48%
  ) !important;
  box-shadow:
    inset 0 1px 0 color-mix(in srgb, var(--foreground) 22%, transparent),
    0 12px 34px -10px rgba(0, 0, 0, 0.52),
    0 0 26px -4px color-mix(in srgb, var(--cosmic-aurora-1) 52%, transparent),
    0 0 48px -12px color-mix(in srgb, var(--cosmic-aurora-2) 38%, transparent) !important;
}

:root[data-theme-background] ${composerTargets}:focus-within::before {
  opacity: 1;
  filter: brightness(1.18) saturate(1.18);
  animation-duration: var(--cosmic-aurora-speed);
}
${typingCss}${thinkingCss}${dualStateCss}${completionCss}
/* 融合输入框上方附属托盘的微磨砂玻璃质感与衔接描边 */
:root[data-theme-background] [data-native-chat-composer-tray-frame] {
  background-color: color-mix(in srgb, var(--card) ${trayGlassPct}, transparent) !important;
  border-color: color-mix(in srgb, var(--cosmic-aurora-1) 30%, var(--border)) !important;
  backdrop-filter: blur(${blurValue}) saturate(135%) !important;
  -webkit-backdrop-filter: blur(${blurValue}) saturate(135%) !important;
}

/* 发送主按钮（有内容可发送时带柔和光环呼吸）与底部工具栏微光悬停反馈 */
:root[data-theme-background] ${composerTargets} button.bg-primary:not(:disabled) {
  background-image: linear-gradient(
    135deg,
    var(--cosmic-aurora-4) 0%,
    color-mix(in srgb, var(--cosmic-aurora-1) 78%, var(--cosmic-aurora-4)) 100%
  ) !important;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.24),
    0 0 16px -2px color-mix(in srgb, var(--cosmic-aurora-1) 56%, transparent) !important;
  animation: orca-cosmic-send-breathe 2.8s ease-in-out infinite;
  transition: transform 0.18s ease, box-shadow 0.22s ease, filter 0.18s ease !important;
}

:root[data-theme-background] ${composerTargets} button.bg-primary:not(:disabled):hover {
  transform: translateY(-0.5px);
  filter: brightness(1.12);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.34),
    0 0 22px color-mix(in srgb, var(--cosmic-aurora-1) 72%, transparent) !important;
}

:root[data-theme-background] ${composerTargets} button:not(.bg-primary):not(:disabled) {
  transition: background-color 0.18s ease, box-shadow 0.2s ease, color 0.18s ease !important;
}

:root[data-theme-background] ${composerTargets} button:not(.bg-primary):not(:disabled):hover {
  background-color: color-mix(in srgb, var(--cosmic-aurora-1) 16%, transparent) !important;
  box-shadow: 0 0 12px -4px color-mix(in srgb, var(--cosmic-aurora-1) 46%, transparent);
}

@media (prefers-reduced-motion: reduce) {
  :root[data-theme-background] ${composerTargets}::before,
  :root[data-theme-background] ${composerTargets}::after,
  :root[data-theme-background] ${composerTargets}[data-cosmic-completed="true"],
  :root[data-theme-background] ${composerTargets} button.bg-primary:not(:disabled) {
    animation: none !important;
  }
}
`;
}

/**
 * 构建对话流中「用户消息气泡」星际液态玻璃与动态效果样式片段。
 * 严格限定在 `:root[data-theme-background]` 下的 `[data-native-chat-user-bubble]`，不改动预览缩略图；
 * 支持全部气泡缓动极光描边、新消息 0.8s 入场扫光与悬停星光斜扫，均尊重 `prefers-reduced-motion`。
 * @param {{ enabled: boolean, opacity: number, blurPx: number, auroraBorder: boolean, animatedBorder?: boolean, auroraSpeedSec?: number, enterEffect?: boolean, hoverSweep?: boolean }} userMessageStyle 归一化后的用户消息气泡配置。
 * @returns {string} 用户消息气泡 CSS 规则；关闭时返回空字符串。
 */
export function buildUserMessageGlassCss(userMessageStyle) {
  if (!userMessageStyle.enabled) {
    return "";
  }

  const glassPct = formatOpacityPercent(userMessageStyle.opacity);
  const blurValue = `${userMessageStyle.blurPx}px`;
  const animatedBorder = userMessageStyle.animatedBorder !== false;
  const auroraSpeedSec = `${userMessageStyle.auroraSpeedSec ?? 12}s`;
  const enterEffect = userMessageStyle.enterEffect !== false;
  const hoverSweep = userMessageStyle.hoverSweep !== false;
  const backdropDecl =
    userMessageStyle.blurPx > 0
      ? `backdrop-filter: blur(${blurValue}) saturate(135%) !important;\n  -webkit-backdrop-filter: blur(${blurValue}) saturate(135%) !important;`
      : `backdrop-filter: none !important;\n  -webkit-backdrop-filter: none !important;`;
  const borderColorDecl = userMessageStyle.auroraBorder
    ? "transparent"
    : "color-mix(in srgb, var(--cosmic-aurora-1) 26%, var(--border))";

  // 独立声明 @property 与旋转动画，确保关闭底部输入框美化时气泡缓动仍可独立工作
  const borderKeyframesCss =
    userMessageStyle.auroraBorder && animatedBorder
      ? `
@property --cosmic-aurora-angle {
  syntax: "<angle>";
  inherits: false;
  initial-value: 0deg;
}

@keyframes orca-cosmic-aurora-spin {
  from {
    --cosmic-aurora-angle: 0deg;
  }
  to {
    --cosmic-aurora-angle: 360deg;
  }
}
`
      : "";

  const auroraBorderCss = userMessageStyle.auroraBorder
    ? `
/* ${animatedBorder ? "全部用户气泡缓动极光渐变细描边" : "静态 1px 极光渐变细描边"}（自动随深/浅/翡翠主题配色） */
:root[data-theme-background] [data-native-chat-user-bubble]::before {
  content: "";
  position: absolute;
  inset: -1px;
  border-radius: inherit;
  padding: 1px;
  pointer-events: none;
  z-index: 1;
  background: ${
    animatedBorder
      ? `conic-gradient(
    from var(--cosmic-aurora-angle),
    color-mix(in srgb, var(--cosmic-aurora-1) 82%, transparent) 0deg,
    color-mix(in srgb, var(--cosmic-aurora-2) 70%, transparent) 95deg,
    color-mix(in srgb, var(--cosmic-aurora-3) 66%, transparent) 190deg,
    color-mix(in srgb, var(--cosmic-aurora-4) 76%, transparent) 280deg,
    color-mix(in srgb, var(--cosmic-aurora-1) 82%, transparent) 360deg
  )`
      : `linear-gradient(
    135deg,
    color-mix(in srgb, var(--cosmic-aurora-1) 76%, transparent) 0%,
    color-mix(in srgb, var(--cosmic-aurora-2) 64%, transparent) 38%,
    color-mix(in srgb, var(--cosmic-aurora-3) 58%, transparent) 72%,
    color-mix(in srgb, var(--cosmic-aurora-4) 70%, transparent) 100%
  )`
  };
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  -webkit-mask-composite: xor;
  mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  mask-composite: exclude;
  opacity: 0.7;${
    animatedBorder
      ? `\n  animation: orca-cosmic-aurora-spin var(--cosmic-bubble-aurora-speed) linear infinite;`
      : ""
  }
  transition: opacity 0.24s ease, filter 0.24s ease;
}

:root[data-theme-background] [data-native-chat-user-bubble]:hover::before {
  opacity: 0.98;
  filter: brightness(1.16) saturate(1.12);
}
`
    : "";

  const sweepKeyframesCss =
    enterEffect || hoverSweep
      ? `
@keyframes orca-cosmic-bubble-enter {
  0% {
    opacity: 0.72;
    transform: translateY(6px) scale(0.988);
  }
  100% {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@keyframes orca-cosmic-bubble-sweep {
  0% {
    background-position: -140% 0;
    opacity: 0;
  }
  18% {
    opacity: 0.9;
  }
  82% {
    opacity: 0.9;
  }
  100% {
    background-position: 240% 0;
    opacity: 0;
  }
}

@keyframes orca-cosmic-bubble-hover-sweep {
  0% {
    background-position: -140% 0;
    opacity: 0;
  }
  20% {
    opacity: 0.85;
  }
  80% {
    opacity: 0.85;
  }
  100% {
    background-position: 240% 0;
    opacity: 0;
  }
}
`
      : "";

  const sweepLayerCss =
    enterEffect || hoverSweep
      ? `
/* 斜向极光扫光层（位于气泡圆角内部且 pointer-events: none，不拦截选字与点击） */
:root[data-theme-background] [data-native-chat-user-bubble]::after {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  z-index: 1;
  background-image: linear-gradient(
    112deg,
    transparent 24%,
    color-mix(in srgb, var(--cosmic-aurora-1) 24%, transparent) 44%,
    color-mix(in srgb, var(--foreground) 32%, transparent) 50%,
    color-mix(in srgb, var(--cosmic-aurora-2) 22%, transparent) 56%,
    transparent 76%
  );
  background-size: 220% 100%;
  background-repeat: no-repeat;
  background-position: -140% 0;
  opacity: 0;${
    enterEffect
      ? `\n  animation: orca-cosmic-bubble-sweep 0.8s cubic-bezier(0.22, 1, 0.36, 1) 1 both;`
      : ""
  }
}
${
  hoverSweep
    ? `
:root[data-theme-background] [data-native-chat-user-bubble]:hover::after {
  animation: orca-cosmic-bubble-hover-sweep 0.78s cubic-bezier(0.22, 1, 0.36, 1) 1 both;
}
`
    : ""
}`
      : "";

  return `
/* 11. 对话流「用户消息气泡」美化：星际液态微磨砂玻璃 + 动态极光描边 + 入场/悬停扫光 */
${borderKeyframesCss}${sweepKeyframesCss}
:root[data-theme-background] [data-native-chat-user-bubble] {
  --cosmic-bubble-aurora-speed: ${auroraSpeedSec};
  position: relative !important;
  isolation: isolate;
  border-color: ${borderColorDecl} !important;
  background-color: color-mix(in srgb, var(--card) ${glassPct}, transparent) !important;
  background-image: linear-gradient(
    135deg,
    color-mix(in srgb, var(--cosmic-aurora-1) 12%, transparent) 0%,
    color-mix(in srgb, var(--cosmic-aurora-2) 8%, transparent) 100%
  ) !important;
  ${backdropDecl}
  box-shadow:
    inset 0 1px 0 color-mix(in srgb, var(--foreground) 16%, transparent),
    0 6px 20px -10px rgba(0, 0, 0, 0.38),
    0 0 16px -6px color-mix(in srgb, var(--cosmic-aurora-1) 24%, transparent) !important;${
      enterEffect
        ? `\n  animation: orca-cosmic-bubble-enter 0.48s cubic-bezier(0.16, 1, 0.3, 1) 1 both;`
        : ""
    }
  transition:
    box-shadow 0.24s ease,
    border-color 0.22s ease,
    transform 0.22s ease !important;
}

:root[data-theme-background] [data-native-chat-user-bubble]:hover {${
    hoverSweep ? `\n  transform: translateY(-1px);` : ""
  }
  box-shadow:
    inset 0 1px 0 color-mix(in srgb, var(--foreground) 22%, transparent),
    0 10px 26px -10px rgba(0, 0, 0, 0.44),
    0 0 22px -4px color-mix(in srgb, var(--cosmic-aurora-1) 42%, transparent),
    0 0 38px -10px color-mix(in srgb, var(--cosmic-aurora-2) 30%, transparent) !important;
}
${auroraBorderCss}${sweepLayerCss}
/* 气泡内行内代码、代码块、表格与 @提及保持通透清晰，避免出现生硬纯黑底块 */
:root[data-theme-background] [data-native-chat-user-bubble] .native-chat-markdown :is(table, [data-native-chat-code-block], pre:not([data-native-chat-code-content])) {
  background-color: color-mix(in srgb, var(--background) 42%, transparent) !important;
  background-image: none !important;
  border-color: color-mix(in srgb, var(--cosmic-aurora-1) 22%, var(--border)) !important;
}

:root[data-theme-background] [data-native-chat-user-bubble] .native-chat-markdown :is(code:not(pre code), th) {
  background-color: color-mix(
    in srgb,
    var(--cosmic-aurora-1) 14%,
    color-mix(in srgb, var(--background) 32%, transparent)
  ) !important;
  border-color: color-mix(in srgb, var(--cosmic-aurora-1) 24%, transparent) !important;
}

:root[data-theme-background] [data-native-chat-user-bubble] [data-orca-mention="bot"] {
  background: color-mix(in srgb, var(--cosmic-aurora-1) 20%, transparent) !important;
  outline: 1px solid color-mix(in srgb, var(--cosmic-aurora-1) 32%, transparent) !important;
}

@media (prefers-reduced-motion: reduce) {
  :root[data-theme-background] [data-native-chat-user-bubble],
  :root[data-theme-background] [data-native-chat-user-bubble]::before,
  :root[data-theme-background] [data-native-chat-user-bubble]::after {
    animation: none !important;
  }
}

/* 滚出视口的历史用户气泡暂停极光描边旋转动画，减少长对话 GPU 合成开销 */
:root[data-theme-background] [data-native-chat-user-bubble][data-cosmic-offscreen="true"],
:root[data-theme-background] [data-native-chat-user-bubble][data-cosmic-offscreen="true"]::before,
:root[data-theme-background] [data-native-chat-user-bubble][data-cosmic-offscreen="true"]::after {
  animation-play-state: paused !important;
}
`;
}

/**
 * 构建细节视觉收口与浅色模式精校样式片段：
 * 1) 左侧栏选中会话卡与 AI 回复代码块/行内代码透光玻璃化；
 * 2) 浅色模式（Cosmic Horizon Light）亮玻璃不透明度、柔灰阴影与高对比度靛蓝极光精校；
 * 3) 原生右下角宠物按需隐藏与状态栏星光入口预留边距。
 * @param {ReturnType<typeof normalizeCosmicConfig>} config 归一化后的完整配置。
 * @returns {string} 视觉收口与浅色精校 CSS 片段。
 */
export function buildVisualPolishAndLightCss(config) {
  const lowPower = Boolean(config.performance?.lowPowerMode);
  const activeCardBlur = lowPower ? "none" : "blur(6px)";
  const codeBlockBlur = lowPower ? "none" : "blur(8px) saturate(125%)";
  const lightComposerOpacity = formatOpacityPercent(Math.min(0.86, config.composerStyle.opacity + 0.34));
  const lightComposerFocusOpacity = formatOpacityPercent(Math.min(0.92, config.composerStyle.opacity + 0.42));
  const lightBubbleOpacity = formatOpacityPercent(Math.min(0.84, config.userMessageStyle.opacity + 0.42));
  const composerTargets = `:is(.native-chat-composer-card, [data-new-workspace-message-box], [data-start-page-box])`;

  const activeCardCss = config.visualPolish.translucentActiveCard
    ? `
/* 12a. 左侧栏当前选中会话卡片改为透光星际玻璃，消除实心深色块 */
:root[data-theme-background] [data-worktree-card-surface][data-worktree-card-active="primary"],
:root[data-theme-background] [data-worktree-family-segment="primary"],
:root[data-theme-background].dark [data-worktree-card-surface][data-worktree-card-active="primary"],
:root[data-theme-background].dark [data-worktree-family-segment="primary"] {
  background: color-mix(in srgb, var(--worktree-sidebar-active) 38%, transparent) !important;
  border-color: var(--worktree-sidebar-active-border, color-mix(in srgb, var(--cosmic-aurora-1) 42%, transparent)) !important;
  backdrop-filter: ${activeCardBlur} !important;
  -webkit-backdrop-filter: ${activeCardBlur} !important;
  box-shadow:
    inset 0 1px 0 color-mix(in srgb, var(--foreground) 10%, transparent),
    0 4px 14px -8px rgba(0, 0, 0, 0.36) !important;
}
`
    : "";

  const translucentCodeCss = config.visualPolish.translucentCode
    ? `
/* 12b. AI 回复中的代码块与行内代码改为半透微磨砂玻璃，兼顾语法高亮可读性与星空通透感 */
:root[data-theme-background] [data-native-chat-code-block] {
  background-color: color-mix(in srgb, var(--chat-code-block, var(--card)) 48%, transparent) !important;
  border-color: color-mix(in srgb, var(--cosmic-aurora-1) 20%, var(--border)) !important;
  backdrop-filter: ${codeBlockBlur} !important;
  -webkit-backdrop-filter: ${codeBlockBlur} !important;
}

:root[data-theme-background] .native-chat-markdown code:not(pre code) {
  background-color: color-mix(in srgb, var(--chat-inline-code, var(--card)) 45%, transparent) !important;
  border-color: color-mix(in srgb, var(--cosmic-aurora-1) 22%, var(--border)) !important;
}
`
    : "";

  return `
/* 12. 视觉细节收口、浅色模式精校、原生宠物防双胞胎与状态栏星光入口留白 */
${activeCardCss}${translucentCodeCss}
/* 12c. 浅色模式（Cosmic Horizon Light）专项精校：柔冷灰影、亮玻璃提纯与深靛极光对比度 */
:root[data-theme-background]:not(.dark) {
  --cosmic-aurora-1: #0284c7;
  --cosmic-aurora-2: #7e22ce;
  --cosmic-aurora-3: #047857;
  --cosmic-aurora-4: #4338ca;
}
${
  config.composerStyle.enabled
    ? `
:root[data-theme-background]:not(.dark) ${composerTargets} {
  --cosmic-composer-glass: color-mix(in srgb, var(--card) ${lightComposerOpacity}, transparent);
  --cosmic-composer-glass-focus: color-mix(in srgb, var(--card) ${lightComposerFocusOpacity}, transparent);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.78),
    0 8px 24px -10px rgba(15, 23, 42, 0.14),
    0 0 18px -6px color-mix(in srgb, var(--cosmic-aurora-1) 26%, transparent) !important;
}

:root[data-theme-background]:not(.dark) ${composerTargets}:focus-within {
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.88),
    0 12px 30px -10px rgba(15, 23, 42, 0.18),
    0 0 24px -4px color-mix(in srgb, var(--cosmic-aurora-1) 36%, transparent),
    0 0 42px -12px color-mix(in srgb, var(--cosmic-aurora-2) 26%, transparent) !important;
}

:root[data-theme-background]:not(.dark) ${composerTargets}::before {
  opacity: 0.76;
}
`
    : ""
}${
  config.userMessageStyle.enabled
    ? `
:root[data-theme-background]:not(.dark) [data-native-chat-user-bubble] {
  background-color: color-mix(in srgb, var(--card) ${lightBubbleOpacity}, transparent) !important;
  background-image: linear-gradient(
    135deg,
    color-mix(in srgb, var(--cosmic-aurora-1) 10%, transparent) 0%,
    color-mix(in srgb, var(--cosmic-aurora-4) 7%, transparent) 100%
  ) !important;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.8),
    0 6px 18px -8px rgba(15, 23, 42, 0.12),
    0 0 14px -6px color-mix(in srgb, var(--cosmic-aurora-1) 22%, transparent) !important;
}

:root[data-theme-background]:not(.dark) [data-native-chat-user-bubble]:hover {
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.9),
    0 10px 24px -8px rgba(15, 23, 42, 0.16),
    0 0 20px -4px color-mix(in srgb, var(--cosmic-aurora-1) 32%, transparent) !important;
}

:root[data-theme-background]:not(.dark) [data-native-chat-user-bubble] .native-chat-markdown :is(table, [data-native-chat-code-block], pre:not([data-native-chat-code-content])) {
  background-color: color-mix(in srgb, var(--background) 78%, transparent) !important;
}
`
    : ""
}${
  config.visualPolish.translucentActiveCard
    ? `
:root[data-theme-background]:not(.dark) [data-worktree-card-surface][data-worktree-card-active="primary"],
:root[data-theme-background]:not(.dark) [data-worktree-family-segment="primary"] {
  background: color-mix(in srgb, var(--worktree-sidebar-active) 58%, transparent) !important;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.7),
    0 4px 12px -6px rgba(15, 23, 42, 0.12) !important;
}
`
    : ""
}${
  config.visualPolish.translucentCode
    ? `
:root[data-theme-background]:not(.dark) [data-native-chat-code-block] {
  background-color: color-mix(in srgb, var(--chat-code-block, #f1f5fc) 72%, transparent) !important;
  border-color: color-mix(in srgb, var(--cosmic-aurora-4) 22%, var(--border)) !important;
}

:root[data-theme-background]:not(.dark) .native-chat-markdown code:not(pre code) {
  background-color: color-mix(in srgb, var(--chat-inline-code, #e8eeff) 68%, transparent) !important;
}
`
    : ""
}
/* 12d. 上沿宠物防双胞胎（仅当 hideNativePet=true 且 mode="pet" 激活时隐藏窗口内右下角原生宠物） */
:root[data-theme-background][data-cosmic-hide-native-pet="true"] #root div[aria-hidden="true"].pointer-events-none.fixed.z-40:has(> div.pointer-events-none.flex.size-full.items-center.justify-end > div.pointer-events-auto.flex.h-fit.w-fit.select-none),
:root[data-theme-background][data-cosmic-hide-native-pet="true"] [data-orca-native-pet] {
  opacity: 0 !important;
  visibility: hidden !important;
  pointer-events: none !important;
}

/* 12e. 状态栏右下角 ✦ 星光调参按钮启用时，为状态栏右侧预留不遮挡原有图标的安全留白 */
:root[data-theme-background][data-cosmic-panel-trigger="true"] [data-orca-status-bar] {
  padding-right: 40px !important;
}
`;
}

/**
 * 根据外置配置生成全窗无蒙层透明背景、极光输入框、用户消息气泡与视觉收口 CSS。
 * 所有规则严格限定在 `:root[data-theme-background]` 下生效，切回普通主题后零残留。
 * @param {Record<string, unknown>} [rawConfig] 可选配置对象。
 * @returns {string} 完整的注入 CSS 文本。
 */
export function buildFullbleedCss(rawConfig) {
  const config = normalizeCosmicConfig(rawConfig);
  const lowPower = Boolean(config.performance?.lowPowerMode);
  const effectiveGlobalBlur = lowPower ? Math.min(config.backdropBlurPx, 6) : config.backdropBlurPx;
  const effectiveComposerStyle = lowPower
    ? { ...config.composerStyle, blurPx: Math.min(config.composerStyle.blurPx, 8) }
    : config.composerStyle;
  const effectiveUserMessageStyle = lowPower
    ? { ...config.userMessageStyle, blurPx: Math.min(config.userMessageStyle.blurPx, 6) }
    : config.userMessageStyle;

  const chatPct = formatOpacityPercent(config.chatOverlayOpacity);
  const sidebarPct = formatOpacityPercent(config.sidebarOverlayOpacity);
  const pagePct = formatOpacityPercent(config.pageOverlayOpacity);
  const cardPct = formatOpacityPercent(config.cardOverlayOpacity);
  const composerCss = buildComposerAuroraCss(effectiveComposerStyle);
  const userMessageCss = buildUserMessageGlassCss(effectiveUserMessageStyle);
  const polishAndLightCss = buildVisualPolishAndLightCss({
    ...config,
    composerStyle: effectiveComposerStyle,
    userMessageStyle: effectiveUserMessageStyle,
  });
  const blurDecl =
    effectiveGlobalBlur > 0
      ? `backdrop-filter: blur(${effectiveGlobalBlur}px) !important;\n  -webkit-backdrop-filter: blur(${effectiveGlobalBlur}px) !important;`
      : `backdrop-filter: none !important;\n  -webkit-backdrop-filter: none !important;`;

  return `/* Orca Cosmic Full-Bleed Overlay (generated by Orca Cosmic Launcher) */
:root[data-theme-background] {
  --cosmic-chat-opacity: ${chatPct};
  --cosmic-sidebar-veil: color-mix(in srgb, var(--background) ${sidebarPct}, transparent);
  --cosmic-page-veil: color-mix(in srgb, var(--background) ${pagePct}, transparent);
  --cosmic-card-veil: color-mix(in srgb, var(--card) ${cardPct}, transparent);
  --cosmic-aurora-1: var(--chart-1, var(--ring));
  --cosmic-aurora-2: var(--chart-5, var(--primary));
  --cosmic-aurora-3: var(--chart-3, var(--chart-2, var(--ring)));
  --cosmic-aurora-4: var(--primary);
  --chat-canvas-opacity: ${chatPct} !important;
  --shell-frame: var(--cosmic-sidebar-veil);
}

/* 1. 聊天画布、新建页（StartPage）、创建过程与空白占位去蒙层 */
:root:is([data-theme-background], [data-window-material]) {
  --chat-canvas-opacity: ${chatPct} !important;
}

:root[data-theme-background] :is(
  :is([data-terminal-chat-pane], [data-structured-agent-session-overlay-tab-id], [data-room-overlay-tab-id], [data-creation-surface]) [data-native-chat-root],
  [data-start-page] .native-chat-appearance.bg-chat-canvas,
  [data-creation-surface] .bg-chat-canvas
) {
  --chat-pane: transparent;
  background-color: color-mix(in srgb, var(--chat-canvas) ${chatPct}, transparent) !important;
}

:root[data-theme-background] :is([data-start-page], [data-creation-surface]):not(:has(.bg-chat-canvas)) {
  background-color: var(--cosmic-page-veil) !important;
}

:root[data-theme-background] :is([data-start-page], [data-creation-surface]):has(.bg-chat-canvas),
:root[data-theme-background] [data-creation-surface] .tab-group-canvas,
:root[data-theme-background] [data-creation-surface] .bg-chat-pane {
  background-color: transparent !important;
}

:root[data-theme-background] :is(
  [data-pane-card].bg-background,
  [data-terminal-restoring-placeholder],
  [data-terminal-restoring-placeholder] .bg-background
) {
  background-color: var(--cosmic-page-veil) !important;
}

:root[data-theme-background] :is(
  [data-start-page],
  [data-creation-surface],
  [data-landing] [data-workspace-shell-content]:not([data-shell-card-settings])
) .bg-background:not([data-start-page]):not([data-creation-surface]):not([data-pane-card]):not([data-terminal-restoring-placeholder]):not([data-rail-page]):not([data-shared-bot-pending-page]):not(span[aria-hidden="true"]):not(button):not(input):not(textarea):not(select):not([role="switch"]):not([role="checkbox"]):not([role="menu"]):not([role="listbox"]):not([role="dialog"]):not([role="alertdialog"]),
:root[data-theme-background] [data-landing] > .bg-background:not(span[aria-hidden="true"]):not(button):not([role="dialog"]):not([role="alertdialog"]) {
  background-color: transparent !important;
}

:root[data-theme-background] :is(
  [data-start-page],
  [data-creation-surface],
  [data-landing] [data-workspace-shell-content]:not([data-shell-card-settings])
) .bg-card:not(button):not([role="menu"]):not([role="listbox"]):not([role="dialog"]):not([role="alertdialog"]) {
  background-color: var(--cosmic-card-veil) !important;
}

/* 柔化对话流底部活动行渐隐条，避免底部出现一条纯色色块 */
:root[data-theme-background] [data-native-chat-following-growth] [data-native-chat-transcript-column] > [data-native-chat-activity-line][data-state="closed"]:last-child::before {
  background: linear-gradient(
    to bottom,
    transparent,
    color-mix(in srgb, var(--chat-canvas) ${chatPct}, transparent) calc(var(--spacing) * 4)
  ) !important;
}

/* 2. 清除外框与主内容卡片（含设置页与二级页壳层）的实心底色和外扩 box-shadow，保留 1px 细边框 */
:root[data-theme-background] .app-shell-frame[data-shell-card] {
  background-color: transparent !important;
  box-shadow: none !important;
}

:root[data-theme-background] [data-shell-card] [data-workspace-shell-content] {
  background-color: transparent !important;
  box-shadow: none !important;
}

:root[data-theme-background] [data-shell-card] [data-workspace-shell-content][data-shell-card-below-header]::before {
  background-color: transparent !important;
  box-shadow: none !important;
}

:root[data-theme-background] [data-shell-card] [data-workspace-shell-content] .tab-group-canvas {
  background-color: transparent !important;
}

/* 3. 左侧栏与 App Rail：由外层 [data-app-left-column] 统一承载单层遮罩，避免子层叠加变黑 */
:root[data-theme-background] [data-app-left-column] {
  background-color: var(--cosmic-sidebar-veil) !important;
  ${blurDecl}
}

:root[data-theme-background] [data-app-left-column] [data-sidebar-content-shell],
:root[data-theme-background] [data-app-left-column] [data-sidebar-content-shell] .bg-worktree-sidebar,
:root[data-theme-background] [data-app-left-column] .titlebar-left:not(.titlebar-left-floating),
:root[data-theme-background] [data-app-left-column] [data-app-rail-auto-hide="false"] > nav,
:root[data-theme-background] [data-app-left-column] nav.bg-worktree-sidebar:not([data-paints-over-native-views]) {
  background-color: transparent !important;
  box-shadow: none !important;
}

/* 自动隐藏模式悬浮滑出的 App Rail 保持高可读性，避免与背后文字混叠 */
:root[data-theme-background] [data-app-rail-auto-hide="true"] > nav {
  background-color: color-mix(in srgb, var(--worktree-sidebar) 88%, transparent) !important;
  backdrop-filter: blur(12px) !important;
  -webkit-backdrop-filter: blur(12px) !important;
}

/* 4. 右侧栏：由 [data-right-sidebar-open] 统一承载单层遮罩，内层容器、活动条与子面板均置透明避免双重叠加或切换闪黑 */
:root[data-theme-background] [data-shell-card] [data-right-sidebar-open] {
  background-color: var(--cosmic-sidebar-veil) !important;
  ${blurDecl}
}

:root[data-theme-background] [data-shell-card] :is(
  [data-right-sidebar-panel-column],
  [data-right-sidebar-panel-card],
  .side-activity-bar-windows-inset,
  .right-sidebar-activity-strip
) {
  background-color: transparent !important;
}

/* 清除 Bot 主页吸顶头 ::before 实心黑条，仅在列表滚入下方时呈现极淡微磨砂 */
:root[data-theme-background] [data-bot-panel-sticky-header]::before {
  background-color: transparent !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
}

:root[data-theme-background] [data-bot-panel-sticky-header][data-scrolled-under]::before {
  background-color: color-mix(in srgb, var(--background) 22%, transparent) !important;
  backdrop-filter: blur(10px) saturate(130%) !important;
  -webkit-backdrop-filter: blur(10px) saturate(130%) !important;
}

/* 清除事项详情页头部 --bot-item-surface 实心黑条，并同步统一详情页卡片透度 */
:root[data-theme-background] [data-shell-card] [data-right-sidebar-panel-card] {
  --bot-item-surface: transparent !important;
}

:root[data-theme-background] [data-shell-card] [data-right-sidebar-panel-card] .bg-\\[var\\(--bot-item-surface\\,var\\(--sidebar\\)\\)\\] {
  background-color: transparent !important;
}

:root[data-theme-background] [data-shell-card] [data-right-sidebar-panel-card] .sticky.bg-\\[var\\(--bot-item-surface\\,var\\(--sidebar\\)\\)\\] {
  backdrop-filter: blur(8px) saturate(125%) !important;
  -webkit-backdrop-filter: blur(8px) saturate(125%) !important;
}

:root[data-theme-background] [data-bot-item-pane] :is(div, article, section, p):is(.dark\\:bg-muted, .bg-muted):not(button):not([role="menu"]):not([role="listbox"]):not([role="dialog"]):not([role="alertdialog"]) {
  background-color: var(--cosmic-card-veil) !important;
}

/* 扫清右侧栏其余子面板的残余黑条（含 Ports 吸顶按钮与 Bot 设置悬浮条），排除文件树搜索浮层 */
:root[data-theme-background] [data-shell-card] [data-right-sidebar-panel-card] :is(
  .bg-sidebar,
  .bg-sidebar\\/95,
  .bg-sidebar\\/90,
  .bg-app-canvas,
  .bg-background,
  .bg-tab-bar
):not([data-ignore-file-explorer-keys="true"]):not(span[aria-hidden="true"]):not(button):not(input):not(textarea):not(select):not([role="switch"]):not([role="checkbox"]):not([role="menu"]):not([role="listbox"]):not([role="dialog"]):not([role="alertdialog"]),
:root[data-theme-background] [data-shell-card] [data-right-sidebar-panel-card] button.sticky.bg-background {
  background-color: transparent !important;
}

/* 文件树搜索结果浮层盖在文件树上方，保留轻度磨砂防止与底层文件树文字重影 */
:root[data-theme-background] [data-shell-card] [data-right-sidebar-panel-card] [data-ignore-file-explorer-keys="true"].bg-sidebar {
  background-color: color-mix(in srgb, var(--background) 78%, transparent) !important;
  backdrop-filter: blur(12px) saturate(135%) !important;
  -webkit-backdrop-filter: blur(12px) saturate(135%) !important;
}

:root[data-theme-background] [data-shell-card] [data-right-sidebar-panel-card] :is(.bg-card, .bg-card\\/95):not(button):not([role="menu"]):not([role="listbox"]):not([role="dialog"]):not([role="alertdialog"]) {
  background-color: var(--cosmic-card-veil) !important;
}

/* 5. 顶栏、标签条、右侧顶 Tab 活动条、分屏未聚焦组与底部状态栏 */
:root[data-theme-background] [data-shell-card] .titlebar,
:root[data-theme-background] [data-shell-card] .titlebar-left-floating,
:root[data-theme-background] [data-shell-card] [data-tab-group-strip-id],
:root[data-theme-background] [data-shell-card] [data-creation-tab-strip],
:root[data-theme-background] [data-shell-card] [data-teammate-viewing-row],
:root[data-theme-background] [data-orca-status-bar] {
  background-color: var(--cosmic-sidebar-veil) !important;
  ${blurDecl}
}

:root[data-theme-background] [data-shell-card] :is(
  [data-tab-group-strip-id],
  [data-creation-tab-strip],
  [data-right-sidebar-panel-column],
  .right-sidebar-activity-strip,
  .side-activity-bar-windows-inset
) {
  --tab-active-base: transparent !important;
  --tab-inactive: transparent !important;
  --tab-active: color-mix(in srgb, var(--foreground) 12%, transparent) !important;
  --strip-bg-unfocused-group: transparent !important;
  --pill-active-bg-unfocused-group: color-mix(in srgb, var(--foreground) 8%, transparent) !important;
  --activity-bar-surface: transparent !important;
  --tab-dock-fill: transparent !important;
  --tab-dock-base: transparent !important;
  --pane-header: var(--cosmic-sidebar-veil) !important;
}

/* 清除横向滚动标签条吸顶选中 Tab 的实心背景垫层 */
:root[data-theme-background] .terminal-tab-strip > [data-active-tab-dock]::before {
  background: transparent !important;
}

:root[data-theme-background] .terminal-tab-strip:not([data-active-tab-dock-disabled]) > [data-active-tab-dock] {
  --tab-dock-fill: transparent !important;
  --tab-dock-base: transparent !important;
  background: transparent !important;
}

/* 6. 设置页（Settings）：外层壳透明，侧边导航走 sidebar 透度，主卡片与分组卡片走 page/card 透度 */
:root[data-theme-background] [data-shell-card] [data-workspace-shell-content][data-shell-card-settings],
:root[data-theme-background] [data-shell-card] .settings-view-shell,
:root[data-theme-background] [data-shell-card] .settings-view-shell:has(> [data-settings-sidebar]) {
  background-color: transparent !important;
}

:root[data-theme-background] [data-shell-card] [data-settings-sidebar] {
  background-color: var(--cosmic-sidebar-veil) !important;
  ${blurDecl}
}

:root[data-theme-background] [data-shell-card] [data-settings-card] {
  background-color: var(--cosmic-page-veil) !important;
  ${blurDecl}
}

:root[data-theme-background] [data-settings-group-card] {
  background-color: var(--cosmic-card-veil) !important;
}

:root[data-theme-background] :is(.settings-view-shell, [data-settings-card], [data-bot-settings-root]) :is(.bg-background, .bg-worktree-sidebar, .bg-sidebar):not([data-settings-sidebar]):not([data-settings-card]):not(button):not(input):not(textarea):not(select):not([role="switch"]):not([role="checkbox"]):not([role="menu"]):not([role="listbox"]):not([role="dialog"]):not([role="alertdialog"]) {
  background-color: transparent !important;
}

:root[data-theme-background] :is(.settings-view-shell, [data-settings-card], [data-bot-settings-root]) .bg-card:not(button):not([role="menu"]):not([role="listbox"]):not([role="dialog"]):not([role="alertdialog"]) {
  background-color: var(--cosmic-card-veil) !important;
}

/* 7. 看板（Workspace Kanban）与 Agent 仪表板抽屉：全透展示底层星空并抑制底层对话重影 */
:root[data-theme-background] :is([data-workspace-board-sheet], [data-agent-dashboard-sheet], .workspace-kanban-sheet-content) {
  background-color: var(--cosmic-page-veil) !important;
  box-shadow: none !important;
  ${blurDecl}
}

:root[data-theme-background] body:has(:is([data-workspace-board-sheet], [data-agent-dashboard-sheet])[data-state="open"]) [data-slot="sheet-overlay"] {
  background-color: transparent !important;
}

/* 看板或仪表板展开时移除左侧栏模态模糊，并隐藏底层主内容与右侧栏防止文字穿透重影 */
:root[data-theme-background] body:has(:is([data-workspace-board-sheet], [data-agent-dashboard-sheet])[data-state="open"]) .app-layout {
  --app-layout-modal-blur: none !important;
}

:root[data-theme-background] body:has(:is([data-workspace-board-sheet], [data-agent-dashboard-sheet])[data-state="open"]) :is([data-workspace-shell-content], [data-right-sidebar-open]) {
  opacity: 0 !important;
  pointer-events: none !important;
}

/* 看板泳道、卡片与仪表板内部容器统一采用卡片透度，保留 1px 细边框与顶部状态条 */
:root[data-theme-background] [data-workspace-board-sheet] [data-workspace-status]:not([data-workspace-board-external-drag-target="true"]),
:root[data-theme-background] [data-workspace-board-sheet] [data-workspace-board-card-id],
:root[data-theme-background] [data-workspace-board-sheet] [data-workspace-board-card-id] > :not([aria-label="Pinned"]) {
  background-color: var(--cosmic-card-veil) !important;
}

:root[data-theme-background] [data-agent-dashboard-sheet] .bg-background:not(button):not(input):not(textarea):not(select):not([role="menu"]):not([role="listbox"]):not([role="dialog"]) {
  background-color: transparent !important;
}

:root[data-theme-background] [data-agent-dashboard-sheet] .bg-card:not(button):not([role="menu"]):not([role="listbox"]):not([role="dialog"]) {
  background-color: var(--cosmic-card-veil) !important;
}

/* 拖拽预览保留轻度可见底色，避免跨列拖拽时失去视觉落点 */
:root[data-theme-background] [data-workspace-board-sheet][data-workspace-board-drag-preview="true"] {
  background-color: color-mix(in srgb, var(--background) 28%, transparent) !important;
}

:root[data-theme-background] :is([data-workspace-board-card-drag-preview], [data-workspace-board-card-drag-card]) {
  background-color: color-mix(in srgb, var(--card) 78%, transparent) !important;
  backdrop-filter: blur(8px) !important;
  -webkit-backdrop-filter: blur(8px) !important;
}

/* 8. 全部左侧 Rail 二级页（任务/插件/自动化/技能/动态/产物等）与代码/Diff 编辑器 */
:root[data-theme-background] :is([data-rail-page], [data-shared-bot-pending-page]) {
  background-color: var(--cosmic-page-veil) !important;
  ${blurDecl}
}

:root[data-theme-background] :is([data-rail-page], [data-workspace-shell-content][data-shell-card-page]) .bg-background:not([data-rail-page]):not([data-shared-bot-pending-page]):not(button):not(input):not(textarea):not(select):not([role="switch"]):not([role="checkbox"]):not([role="menu"]):not([role="listbox"]):not([role="dialog"]):not([role="alertdialog"]) {
  background-color: transparent !important;
}

:root[data-theme-background] :is([data-rail-page], [data-workspace-shell-content][data-shell-card-page]) .bg-card:not(button):not([role="menu"]):not([role="listbox"]):not([role="dialog"]):not([role="alertdialog"]) {
  background-color: var(--cosmic-card-veil) !important;
}

:root[data-theme-background] [data-tab-group-body-id]:not([data-translucent-tab-body]),
:root[data-theme-background] .tab-group-split-resize-handle:not(.is-gutter),
:root[data-theme-background] .bg-editor-surface:not([role="dialog"]):not([role="menu"]):not([role="listbox"]) {
  background-color: var(--cosmic-page-veil) !important;
}

:root[data-theme-background] .monaco-editor,
:root[data-theme-background] .monaco-editor .monaco-editor-background,
:root[data-theme-background] .monaco-editor .margin,
:root[data-theme-background] .monaco-editor .inputarea.ime-input,
:root[data-theme-background] .monaco-diff-editor {
  background-color: transparent !important;
  --vscode-editor-background: transparent;
  --vscode-editorGutter-background: transparent;
}

/* 保留编辑器补全、悬浮文档与查找浮层可读性 */
:root[data-theme-background] .monaco-editor :is(.suggest-widget, .monaco-hover, .find-widget, .parameter-hints-widget) {
  background-color: var(--popover) !important;
}

/* 9. 可读性保护：仅对真正的弹窗、下拉菜单、命令面板与气泡浮层保持高不透明度，不误伤看板/仪表板抽屉 */
:root[data-theme-background] :is(
  [role="dialog"]:not([data-workspace-board-sheet]):not([data-agent-dashboard-sheet]):not(.workspace-kanban-sheet-content),
  [role="alertdialog"],
  [role="menu"],
  [data-radix-popper-content-wrapper] [role="listbox"],
  [cmdk-root],
  .bg-popover
) {
  background-color: var(--popover);
}
${composerCss}${userMessageCss}${polishAndLightCss}`;
}

/**
 * 构造在页面上下文中执行的幂等样式注入脚本。
 * 既可用于 Runtime.evaluate 立即生效，也可用于 Page.addScriptToEvaluateOnNewDocument 防止重载丢失。
 * @param {string} cssText 待注入的 CSS 文本。
 * @param {string} [styleId] 样式节点 ID，默认为 COSMIC_STYLE_ELEMENT_ID。
 * @returns {string} 可直接执行的 IIFE JavaScript 源码。
 */
export function buildStyleInjectionScript(cssText, styleId = COSMIC_STYLE_ELEMENT_ID) {
  const serializedCss = JSON.stringify(cssText);
  const serializedId = JSON.stringify(styleId);
  return `(() => {
    const styleId = ${serializedId};
    const cssText = ${serializedCss};
    const applyCosmicStyle = () => {
      const mountParent = document.head || document.documentElement;
      if (!mountParent) {
        return { injected: false, reason: "no_document_root" };
      }
      let styleEl = document.getElementById(styleId);
      if (!styleEl) {
        styleEl = document.createElement("style");
        styleEl.id = styleId;
        mountParent.appendChild(styleEl);
      }
      if (styleEl.textContent !== cssText) {
        styleEl.textContent = cssText;
      }
      // 保持位于 head 末尾以在同等优先级下压过后加载的异步样式块
      if (document.head && styleEl.parentNode !== document.head) {
        document.head.appendChild(styleEl);
      } else if (document.head && document.head.lastElementChild !== styleEl) {
        document.head.appendChild(styleEl);
      }
      return {
        injected: true,
        styleId,
        length: styleEl.textContent.length,
        hasThemeBackground: document.documentElement.hasAttribute("data-theme-background"),
      };
    };
    const result = applyCosmicStyle();
    if (!document.head && typeof document.addEventListener === "function") {
      document.addEventListener("DOMContentLoaded", applyCosmicStyle, { once: true });
    }
    return result;
  })()`;
}
