//
//  cosmicConfigCore.mjs
//  orca-cosmic-horizon-theme
//
//  Created by lgz987031 on 2026/12/31.
//

/** 允许的 AI 思考态配色预设枚举。 */
export const VALID_THINKING_THEMES = Object.freeze(["deepspace", "nebula", "emerald"]);

/** 允许的输入框顶沿动态装饰模式枚举。 */
export const VALID_COMPOSER_TOP_WIDGET_MODES = Object.freeze(["pet", "comet", "waveform", "none"]);

/** 允许的背景视频动画模式枚举。 */
export const VALID_BACKGROUND_ANIMATION_MODES = Object.freeze(["always", "visible", "native"]);

/** 浏览器侧实时调参覆盖配置的 localStorage 存储键。 */
export const LIVE_OVERRIDES_STORAGE_KEY = "orca-cosmic-live-overrides-v1";

/** 默认聊天输入框极光玻璃与三态动效配置。 */
export const DEFAULT_COMPOSER_STYLE = Object.freeze({
  enabled: true,
  opacity: 0.38,
  blurPx: 14,
  auroraSpeedSec: 6,
  typingEffect: true,
  typingSparks: true,
  thinkingEffect: true,
  thinkingTheme: "deepspace",
  completionPulse: true,
});

/** 默认对话流中用户消息气泡的星际玻璃与动态效果配置。 */
export const DEFAULT_USER_MESSAGE_STYLE = Object.freeze({
  enabled: true,
  opacity: 0.24,
  blurPx: 12,
  auroraBorder: true,
  animatedBorder: true,
  auroraSpeedSec: 12,
  enterEffect: true,
  hoverSweep: true,
});

/** 默认输入框上沿动态舞台配置（支持宠物巡游 / 星际光球 / 星尘声波 / 关闭与彩蛋联动）。 */
export const DEFAULT_COMPOSER_TOP_WIDGET = Object.freeze({
  mode: "pet",
  size: 52,
  speed: 1,
  followCaret: true,
  interactive: true,
  modeCycleEasterEgg: true,
  statusBubbles: true,
  hideNativePet: false,
});

/** 默认全窗背景鼠标交互特效配置（4 项均支持独立开关）。 */
export const DEFAULT_MOUSE_EFFECTS = Object.freeze({
  enabled: true,
  cometTrail: true,
  constellation: true,
  gravityRipple: true,
  parallax: true,
  intensity: 1,
});

/** 默认 GPU 性能与续航优化配置。 */
export const DEFAULT_PERFORMANCE = Object.freeze({
  maxDpr: 1.5,
  pauseOffscreenBubbles: true,
  lowPowerMode: false,
});

/** 默认视觉细节收口配置（侧栏选中卡与对话代码块透光化）。 */
export const DEFAULT_VISUAL_POLISH = Object.freeze({
  translucentActiveCard: true,
  translucentCode: true,
});

/** 默认可视化调参浮窗配置（Cmd+Shift+G / 状态栏星光入口）。 */
export const DEFAULT_CONTROL_PANEL = Object.freeze({
  enabled: true,
  showTriggerButton: true,
});

/** 默认全窗透明配置（新装保留 10% 遮罩、卡片全透，旧配置自动继承 chatOverlayOpacity）。 */
export const DEFAULT_COSMIC_CONFIG = Object.freeze({
  chatOverlayOpacity: 0.1,
  sidebarOverlayOpacity: 0.1,
  pageOverlayOpacity: 0.1,
  cardOverlayOpacity: 0,
  backdropBlurPx: 0,
  debugPort: 9229,
  orcaAppPath: "/Applications/Orca.app",
  composerStyle: DEFAULT_COMPOSER_STYLE,
  userMessageStyle: DEFAULT_USER_MESSAGE_STYLE,
  composerTopWidget: DEFAULT_COMPOSER_TOP_WIDGET,
  mouseEffects: DEFAULT_MOUSE_EFFECTS,
  performance: DEFAULT_PERFORMANCE,
  visualPolish: DEFAULT_VISUAL_POLISH,
  controlPanel: DEFAULT_CONTROL_PANEL,
  backgroundAnimationMode: "always",
});

/** 浮窗顶部 3 套一键场景预设（保留用户端口、应用路径与浮窗开关）。 */
export const COSMIC_PRESETS = Object.freeze({
  full: Object.freeze({
    id: "full",
    label: "全效炫酷",
    patch: Object.freeze({
      chatOverlayOpacity: 0,
      sidebarOverlayOpacity: 0,
      pageOverlayOpacity: 0,
      cardOverlayOpacity: 0.35,
      backdropBlurPx: 0,
      composerStyle: Object.freeze({
        enabled: true,
        opacity: 0.38,
        blurPx: 14,
        auroraSpeedSec: 6,
        typingEffect: true,
        typingSparks: true,
        thinkingEffect: true,
        thinkingTheme: "deepspace",
        completionPulse: true,
      }),
      userMessageStyle: Object.freeze({
        enabled: true,
        opacity: 0.24,
        blurPx: 12,
        auroraBorder: true,
        animatedBorder: true,
        auroraSpeedSec: 12,
        enterEffect: true,
        hoverSweep: true,
      }),
      composerTopWidget: Object.freeze({
        mode: "pet",
        size: 52,
        speed: 1,
        followCaret: true,
        interactive: true,
        modeCycleEasterEgg: true,
        statusBubbles: true,
      }),
      mouseEffects: Object.freeze({
        enabled: true,
        cometTrail: true,
        constellation: true,
        gravityRipple: true,
        parallax: true,
        intensity: 1,
      }),
      performance: Object.freeze({
        maxDpr: 1.5,
        pauseOffscreenBubbles: true,
        lowPowerMode: false,
      }),
      visualPolish: Object.freeze({
        translucentActiveCard: true,
        translucentCode: true,
      }),
      backgroundAnimationMode: "always",
    }),
  }),
  minimal: Object.freeze({
    id: "minimal",
    label: "极简办公",
    patch: Object.freeze({
      chatOverlayOpacity: 0.14,
      sidebarOverlayOpacity: 0.14,
      pageOverlayOpacity: 0.14,
      cardOverlayOpacity: 0.32,
      backdropBlurPx: 0,
      composerStyle: Object.freeze({
        enabled: true,
        opacity: 0.45,
        blurPx: 10,
        auroraSpeedSec: 10,
        typingEffect: true,
        typingSparks: false,
        thinkingEffect: true,
        thinkingTheme: "deepspace",
        completionPulse: true,
      }),
      userMessageStyle: Object.freeze({
        enabled: true,
        opacity: 0.28,
        blurPx: 10,
        auroraBorder: true,
        animatedBorder: false,
        auroraSpeedSec: 16,
        enterEffect: true,
        hoverSweep: true,
      }),
      composerTopWidget: Object.freeze({
        mode: "waveform",
        size: 48,
        speed: 0.8,
        followCaret: true,
        interactive: false,
        modeCycleEasterEgg: true,
        statusBubbles: false,
      }),
      mouseEffects: Object.freeze({
        enabled: false,
        cometTrail: false,
        constellation: false,
        gravityRipple: false,
        parallax: false,
        intensity: 0.7,
      }),
      performance: Object.freeze({
        maxDpr: 1.5,
        pauseOffscreenBubbles: true,
        lowPowerMode: false,
      }),
      visualPolish: Object.freeze({
        translucentActiveCard: true,
        translucentCode: true,
      }),
      backgroundAnimationMode: "visible",
    }),
  }),
  powersave: Object.freeze({
    id: "powersave",
    label: "省电模式",
    patch: Object.freeze({
      chatOverlayOpacity: 0.08,
      sidebarOverlayOpacity: 0.08,
      pageOverlayOpacity: 0.08,
      cardOverlayOpacity: 0.3,
      backdropBlurPx: 0,
      composerStyle: Object.freeze({
        enabled: true,
        opacity: 0.42,
        blurPx: 6,
        auroraSpeedSec: 12,
        typingEffect: true,
        typingSparks: false,
        thinkingEffect: true,
        thinkingTheme: "deepspace",
        completionPulse: true,
      }),
      userMessageStyle: Object.freeze({
        enabled: true,
        opacity: 0.28,
        blurPx: 6,
        auroraBorder: true,
        animatedBorder: false,
        auroraSpeedSec: 18,
        enterEffect: false,
        hoverSweep: false,
      }),
      composerTopWidget: Object.freeze({
        mode: "none",
        size: 48,
        speed: 0.8,
        followCaret: false,
        interactive: false,
        modeCycleEasterEgg: false,
        statusBubbles: false,
      }),
      mouseEffects: Object.freeze({
        enabled: false,
        cometTrail: false,
        constellation: false,
        gravityRipple: false,
        parallax: false,
        intensity: 0.5,
      }),
      performance: Object.freeze({
        maxDpr: 1,
        pauseOffscreenBubbles: true,
        lowPowerMode: true,
      }),
      visualPolish: Object.freeze({
        translucentActiveCard: true,
        translucentCode: true,
      }),
      backgroundAnimationMode: "visible",
    }),
  }),
});

/**
 * 校验布尔配置字段，非布尔值严格回退默认值。
 * @param {unknown} value 待校验输入值。
 * @param {boolean} fallback 输入非法时的默认值。
 * @returns {boolean} 合法布尔值。
 */
export function normalizeBoolean(value, fallback) {
  return typeof value === "boolean" ? value : fallback;
}

/**
 * 判断输入值是否为普通键值对象（排除 null 与数组）。
 * @param {unknown} value 待判断值。
 * @returns {value is Record<string, unknown>} 是否为普通对象。
 */
export function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/**
 * 将任意数值安全钳制到指定闭区间内，非法输入回退默认值。
 * @param {unknown} value 待校验输入值。
 * @param {number} min 允许最小值。
 * @param {number} max 允许最大值。
 * @param {number} fallback 输入非法时的默认值。
 * @returns {number} 合法范围内的数值。
 */
export function clampNumber(value, min, max, fallback) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, value));
}

/**
 * 归一化 AI 思考态配色预设，未知值安全回退默认 "deepspace"。
 * @param {unknown} rawTheme 原始 thinkingTheme 配置。
 * @returns {"deepspace" | "nebula" | "emerald"} 合法思考态主题预设。
 */
export function normalizeThinkingTheme(rawTheme) {
  if (typeof rawTheme === "string" && VALID_THINKING_THEMES.includes(rawTheme)) {
    return /** @type {"deepspace" | "nebula" | "emerald"} */ (rawTheme);
  }
  return DEFAULT_COMPOSER_STYLE.thinkingTheme;
}

/**
 * 归一化聊天输入框样式与三态动效配置，对开关、枚举与数值做边界钳制。
 * @param {unknown} rawComposer 原始 composerStyle 配置。
 * @returns {{ enabled: boolean, opacity: number, blurPx: number, auroraSpeedSec: number, typingEffect: boolean, typingSparks: boolean, thinkingEffect: boolean, thinkingTheme: "deepspace" | "nebula" | "emerald", completionPulse: boolean }} 合法输入框配置。
 */
export function normalizeComposerStyle(rawComposer) {
  const source = isPlainObject(rawComposer) ? rawComposer : {};
  return {
    enabled: normalizeBoolean(source.enabled, DEFAULT_COMPOSER_STYLE.enabled),
    opacity: clampNumber(source.opacity, 0, 1, DEFAULT_COMPOSER_STYLE.opacity),
    blurPx: clampNumber(source.blurPx, 0, 40, DEFAULT_COMPOSER_STYLE.blurPx),
    auroraSpeedSec: clampNumber(source.auroraSpeedSec, 1, 60, DEFAULT_COMPOSER_STYLE.auroraSpeedSec),
    typingEffect: normalizeBoolean(source.typingEffect, DEFAULT_COMPOSER_STYLE.typingEffect),
    typingSparks: normalizeBoolean(source.typingSparks, DEFAULT_COMPOSER_STYLE.typingSparks),
    thinkingEffect: normalizeBoolean(source.thinkingEffect, DEFAULT_COMPOSER_STYLE.thinkingEffect),
    thinkingTheme: normalizeThinkingTheme(source.thinkingTheme),
    completionPulse: normalizeBoolean(source.completionPulse, DEFAULT_COMPOSER_STYLE.completionPulse),
  };
}

/**
 * 归一化对话流中用户消息气泡的星际玻璃与动态效果配置，对开关与数值做边界钳制。
 * @param {unknown} rawUserMessage 原始 userMessageStyle 配置。
 * @returns {{ enabled: boolean, opacity: number, blurPx: number, auroraBorder: boolean, animatedBorder: boolean, auroraSpeedSec: number, enterEffect: boolean, hoverSweep: boolean }} 合法用户消息气泡配置。
 */
export function normalizeUserMessageStyle(rawUserMessage) {
  const source = isPlainObject(rawUserMessage) ? rawUserMessage : {};
  return {
    enabled: normalizeBoolean(source.enabled, DEFAULT_USER_MESSAGE_STYLE.enabled),
    opacity: clampNumber(source.opacity, 0, 1, DEFAULT_USER_MESSAGE_STYLE.opacity),
    blurPx: clampNumber(source.blurPx, 0, 40, DEFAULT_USER_MESSAGE_STYLE.blurPx),
    auroraBorder: normalizeBoolean(source.auroraBorder, DEFAULT_USER_MESSAGE_STYLE.auroraBorder),
    animatedBorder: normalizeBoolean(source.animatedBorder, DEFAULT_USER_MESSAGE_STYLE.animatedBorder),
    auroraSpeedSec: clampNumber(source.auroraSpeedSec, 3, 60, DEFAULT_USER_MESSAGE_STYLE.auroraSpeedSec),
    enterEffect: normalizeBoolean(source.enterEffect, DEFAULT_USER_MESSAGE_STYLE.enterEffect),
    hoverSweep: normalizeBoolean(source.hoverSweep, DEFAULT_USER_MESSAGE_STYLE.hoverSweep),
  };
}

/**
 * 归一化输入框顶沿动态舞台模式，未知枚举值回退默认 "pet"。
 * @param {unknown} rawMode 原始 mode 配置。
 * @returns {"pet" | "comet" | "waveform" | "none"} 合法舞台模式。
 */
export function normalizeComposerTopWidgetMode(rawMode) {
  if (typeof rawMode === "string" && VALID_COMPOSER_TOP_WIDGET_MODES.includes(rawMode)) {
    return /** @type {"pet" | "comet" | "waveform" | "none"} */ (rawMode);
  }
  return DEFAULT_COMPOSER_TOP_WIDGET.mode;
}

/**
 * 归一化输入框顶沿动态舞台配置，对模式、尺寸、速率、彩蛋与交互开关做防御性边界校验。
 * @param {unknown} rawWidget 原始 composerTopWidget 配置。
 * @returns {{ mode: "pet" | "comet" | "waveform" | "none", size: number, speed: number, followCaret: boolean, interactive: boolean, modeCycleEasterEgg: boolean, statusBubbles: boolean, hideNativePet: boolean }} 合法顶沿舞台配置。
 */
export function normalizeComposerTopWidget(rawWidget) {
  const source = isPlainObject(rawWidget) ? rawWidget : {};
  return {
    mode: normalizeComposerTopWidgetMode(source.mode),
    size: Math.round(clampNumber(source.size, 32, 96, DEFAULT_COMPOSER_TOP_WIDGET.size)),
    speed: clampNumber(source.speed, 0.3, 2.5, DEFAULT_COMPOSER_TOP_WIDGET.speed),
    followCaret: normalizeBoolean(source.followCaret, DEFAULT_COMPOSER_TOP_WIDGET.followCaret),
    interactive: normalizeBoolean(source.interactive, DEFAULT_COMPOSER_TOP_WIDGET.interactive),
    modeCycleEasterEgg: normalizeBoolean(
      source.modeCycleEasterEgg,
      DEFAULT_COMPOSER_TOP_WIDGET.modeCycleEasterEgg
    ),
    statusBubbles: normalizeBoolean(source.statusBubbles, DEFAULT_COMPOSER_TOP_WIDGET.statusBubbles),
    hideNativePet: normalizeBoolean(source.hideNativePet, DEFAULT_COMPOSER_TOP_WIDGET.hideNativePet),
  };
}

/**
 * 归一化全窗鼠标交互特效配置，确保各项独立开关与强度合法。
 * @param {unknown} rawEffects 原始 mouseEffects 配置。
 * @returns {{ enabled: boolean, cometTrail: boolean, constellation: boolean, gravityRipple: boolean, parallax: boolean, intensity: number }} 合法鼠标交互配置。
 */
export function normalizeMouseEffects(rawEffects) {
  const source = isPlainObject(rawEffects) ? rawEffects : {};
  return {
    enabled: normalizeBoolean(source.enabled, DEFAULT_MOUSE_EFFECTS.enabled),
    cometTrail: normalizeBoolean(source.cometTrail, DEFAULT_MOUSE_EFFECTS.cometTrail),
    constellation: normalizeBoolean(source.constellation, DEFAULT_MOUSE_EFFECTS.constellation),
    gravityRipple: normalizeBoolean(source.gravityRipple, DEFAULT_MOUSE_EFFECTS.gravityRipple),
    parallax: normalizeBoolean(source.parallax, DEFAULT_MOUSE_EFFECTS.parallax),
    intensity: clampNumber(source.intensity, 0.2, 2, DEFAULT_MOUSE_EFFECTS.intensity),
  };
}

/**
 * 归一化 GPU 性能与续航优化配置。
 * @param {unknown} rawPerf 原始 performance 配置。
 * @returns {{ maxDpr: number, pauseOffscreenBubbles: boolean, lowPowerMode: boolean }} 合法性能配置。
 */
export function normalizePerformance(rawPerf) {
  const source = isPlainObject(rawPerf) ? rawPerf : {};
  return {
    maxDpr: Math.round(clampNumber(source.maxDpr, 1, 2, DEFAULT_PERFORMANCE.maxDpr) * 100) / 100,
    pauseOffscreenBubbles: normalizeBoolean(
      source.pauseOffscreenBubbles,
      DEFAULT_PERFORMANCE.pauseOffscreenBubbles
    ),
    lowPowerMode: normalizeBoolean(source.lowPowerMode, DEFAULT_PERFORMANCE.lowPowerMode),
  };
}

/**
 * 归一化视觉收口配置（侧栏选中卡与对话代码块透光化）。
 * @param {unknown} rawPolish 原始 visualPolish 配置。
 * @returns {{ translucentActiveCard: boolean, translucentCode: boolean }} 合法视觉收口配置。
 */
export function normalizeVisualPolish(rawPolish) {
  const source = isPlainObject(rawPolish) ? rawPolish : {};
  return {
    translucentActiveCard: normalizeBoolean(
      source.translucentActiveCard,
      DEFAULT_VISUAL_POLISH.translucentActiveCard
    ),
    translucentCode: normalizeBoolean(source.translucentCode, DEFAULT_VISUAL_POLISH.translucentCode),
  };
}

/**
 * 归一化实时可视化调参浮窗配置。
 * @param {unknown} rawPanel 原始 controlPanel 配置。
 * @returns {{ enabled: boolean, showTriggerButton: boolean }} 合法浮窗配置。
 */
export function normalizeControlPanel(rawPanel) {
  const source = isPlainObject(rawPanel) ? rawPanel : {};
  return {
    enabled: normalizeBoolean(source.enabled, DEFAULT_CONTROL_PANEL.enabled),
    showTriggerButton: normalizeBoolean(
      source.showTriggerButton,
      DEFAULT_CONTROL_PANEL.showTriggerButton
    ),
  };
}

/**
 * 归一化背景视频播放模式，未知枚举值回退默认 "always"。
 * @param {unknown} rawMode 原始 backgroundAnimationMode 配置。
 * @returns {"always" | "visible" | "native"} 合法背景动画模式。
 */
export function normalizeBackgroundAnimationMode(rawMode) {
  if (typeof rawMode === "string" && VALID_BACKGROUND_ANIMATION_MODES.includes(rawMode)) {
    return /** @type {"always" | "visible" | "native"} */ (rawMode);
  }
  return DEFAULT_COSMIC_CONFIG.backgroundAnimationMode;
}

/**
 * 归一化完整配置对象，补齐缺失字段并对越界参数做防御性兜底。
 * @param {Record<string, unknown> | null | undefined} rawConfig 原始配置对象。
 * @returns {{ chatOverlayOpacity: number, sidebarOverlayOpacity: number, pageOverlayOpacity: number, cardOverlayOpacity: number, backdropBlurPx: number, debugPort: number, orcaAppPath: string, composerStyle: ReturnType<typeof normalizeComposerStyle>, userMessageStyle: ReturnType<typeof normalizeUserMessageStyle>, composerTopWidget: ReturnType<typeof normalizeComposerTopWidget>, mouseEffects: ReturnType<typeof normalizeMouseEffects>, performance: ReturnType<typeof normalizePerformance>, visualPolish: ReturnType<typeof normalizeVisualPolish>, controlPanel: ReturnType<typeof normalizeControlPanel>, backgroundAnimationMode: "always" | "visible" | "native" }} 合法完整配置。
 */
export function normalizeCosmicConfig(rawConfig) {
  const source = isPlainObject(rawConfig) ? rawConfig : {};

  // 透明度钳制在 [0, 1]，模糊半径钳制在 [0, 40]，调试端口限制在非特权端口范围
  const chatOverlayOpacity = clampNumber(
    source.chatOverlayOpacity,
    0,
    1,
    DEFAULT_COSMIC_CONFIG.chatOverlayOpacity
  );
  const sidebarOverlayOpacity = clampNumber(
    source.sidebarOverlayOpacity,
    0,
    1,
    DEFAULT_COSMIC_CONFIG.sidebarOverlayOpacity
  );
  // 旧 config.json 未配置 pageOverlayOpacity 时自动继承 chatOverlayOpacity，无缝沿用用户当前透度
  const pageOverlayOpacity = clampNumber(
    source.pageOverlayOpacity,
    0,
    1,
    chatOverlayOpacity
  );
  const cardOverlayOpacity = clampNumber(
    source.cardOverlayOpacity,
    0,
    1,
    DEFAULT_COSMIC_CONFIG.cardOverlayOpacity
  );
  const backdropBlurPx = clampNumber(
    source.backdropBlurPx,
    0,
    40,
    DEFAULT_COSMIC_CONFIG.backdropBlurPx
  );
  const debugPort = Math.round(
    clampNumber(source.debugPort, 1024, 65535, DEFAULT_COSMIC_CONFIG.debugPort)
  );
  const orcaAppPath =
    typeof source.orcaAppPath === "string" && source.orcaAppPath.trim().length > 0
      ? source.orcaAppPath.trim()
      : DEFAULT_COSMIC_CONFIG.orcaAppPath;

  return {
    chatOverlayOpacity,
    sidebarOverlayOpacity,
    pageOverlayOpacity,
    cardOverlayOpacity,
    backdropBlurPx,
    debugPort,
    orcaAppPath,
    composerStyle: normalizeComposerStyle(source.composerStyle),
    userMessageStyle: normalizeUserMessageStyle(source.userMessageStyle),
    composerTopWidget: normalizeComposerTopWidget(source.composerTopWidget),
    mouseEffects: normalizeMouseEffects(source.mouseEffects),
    performance: normalizePerformance(source.performance),
    visualPolish: normalizeVisualPolish(source.visualPolish),
    controlPanel: normalizeControlPanel(source.controlPanel),
    backgroundAnimationMode: normalizeBackgroundAnimationMode(source.backgroundAnimationMode),
  };
}

/**
 * 将一键预设应用到当前配置（保留端口、应用路径、浮窗显示与隐藏原生宠物偏好）。
 * @param {Record<string, unknown>} currentConfig 当前配置对象。
 * @param {"full" | "minimal" | "powersave"} presetId 预设标识。
 * @returns {ReturnType<typeof normalizeCosmicConfig>} 应用预设后的完整合法配置。
 */
export function applyCosmicPreset(currentConfig, presetId) {
  const base = normalizeCosmicConfig(currentConfig);
  const preset = COSMIC_PRESETS[presetId];
  if (!preset) {
    return base;
  }
  const p = preset.patch;
  return normalizeCosmicConfig({
    ...base,
    chatOverlayOpacity: p.chatOverlayOpacity,
    sidebarOverlayOpacity: p.sidebarOverlayOpacity,
    pageOverlayOpacity: p.pageOverlayOpacity,
    cardOverlayOpacity: p.cardOverlayOpacity,
    backdropBlurPx: p.backdropBlurPx,
    composerStyle: { ...base.composerStyle, ...p.composerStyle },
    userMessageStyle: { ...base.userMessageStyle, ...p.userMessageStyle },
    composerTopWidget: {
      ...base.composerTopWidget,
      ...p.composerTopWidget,
      hideNativePet: base.composerTopWidget.hideNativePet,
    },
    mouseEffects: { ...base.mouseEffects, ...p.mouseEffects },
    performance: { ...base.performance, ...p.performance },
    visualPolish: { ...base.visualPolish, ...p.visualPolish },
    backgroundAnimationMode: p.backgroundAnimationMode,
  });
}

/**
 * 计算归一化配置的确定性短哈希（纯 JS 双 32 位 FNV-1a，无 Node 依赖，Node 与浏览器输出完全一致）。
 * 用于检测用户是否手动修改了磁盘 config.json，防止旧 localStorage 覆盖新文件。
 * @param {Record<string, unknown> | null | undefined} rawConfig 配置对象。
 * @returns {string} 16 位十六进制配置指纹。
 */
export function computeConfigHash(rawConfig) {
  const canonical = JSON.stringify(normalizeCosmicConfig(rawConfig));
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < canonical.length; i++) {
    const code = canonical.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= (code + i) & 0xffff;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0");
}

/**
 * 字符级状态机剥离 JSONC 中的 `//` 行注释与块注释。
 * 精准跳过双引号字符串及转义序列，不会误伤字符串内的 `//` 或 `/*`。
 * @param {string} rawText 原始 JSON / JSONC 文本。
 * @returns {string} 剥离注释后的标准 JSON 文本。
 */
export function stripJsonComments(rawText) {
  if (typeof rawText !== "string") {
    throw new TypeError("JSONC input must be a string");
  }

  // 去除可能存在的 UTF-8 BOM
  const text = rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;
  let result = "";
  let inString = false;
  let escaped = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    // 状态 1：双引号字符串内部，原样保留并正确跟踪反斜杠转义
    if (inString) {
      result += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === "\"") {
        inString = false;
      }
      continue;
    }

    // 状态 2：`//` 单行注释内部，遇到换行符结束并保留换行维持行号
    if (inLineComment) {
      if (ch === "\n" || ch === "\r") {
        inLineComment = false;
        result += ch;
      }
      continue;
    }

    // 状态 3：块注释内部，保留换行并在闭合处补空格防止相邻词元黏连
    if (inBlockComment) {
      if (ch === "*" && next === "/") {
        inBlockComment = false;
        i += 1;
        result += " ";
      } else if (ch === "\n" || ch === "\r") {
        result += ch;
      }
      continue;
    }

    // 状态 4：普通 JSON 词元扫描，识别字符串或注释起始
    if (ch === "\"") {
      inString = true;
      result += ch;
    } else if (ch === "/" && next === "/") {
      inLineComment = true;
      i += 1;
    } else if (ch === "/" && next === "*") {
      inBlockComment = true;
      i += 1;
    } else {
      result += ch;
    }
  }

  if (inBlockComment) {
    throw new SyntaxError("Unterminated block comment in JSONC");
  }

  return result;
}

/**
 * 解析带行注释或块注释的 JSONC 文本。
 * @param {string} rawText 原始 JSONC 文本。
 * @returns {unknown} 解析后的 JavaScript 值。
 */
export function parseJsonc(rawText) {
  return JSON.parse(stripJsonComments(rawText));
}

/**
 * 将配置对象格式化为带清晰中文行尾 `//` 注释的 JSONC 文本，并保留未知扩展字段。
 * @param {Record<string, unknown> | null | undefined} rawConfig 待格式化的配置对象。
 * @returns {string} 每项均带行尾中文注释的 JSONC 字符串（末尾含换行）。
 */
export function formatCosmicConfigWithComments(rawConfig) {
  const source = isPlainObject(rawConfig) ? rawConfig : {};
  const cfg = normalizeCosmicConfig(source);
  const knownKeys = new Set([
    "chatOverlayOpacity",
    "sidebarOverlayOpacity",
    "pageOverlayOpacity",
    "cardOverlayOpacity",
    "backdropBlurPx",
    "debugPort",
    "orcaAppPath",
    "composerStyle",
    "userMessageStyle",
    "composerTopWidget",
    "mouseEffects",
    "performance",
    "visualPolish",
    "controlPanel",
    "backgroundAnimationMode",
  ]);

  // 收集用户可能自定义保留的额外顶层字段，避免自动补齐时丢失
  const extraEntries = Object.entries(source).filter(
    ([key, val]) => !knownKeys.has(key) && val !== undefined
  );

  // 组装每个配置项的行尾中文注释（含用途说明与取值范围/枚举）
  const lines = [
    "{",
    `  "chatOverlayOpacity": ${JSON.stringify(cfg.chatOverlayOpacity)}, // 聊天主画布遮罩不透明度（0 全透 ~ 1 不透明，默认 0.1）`,
    `  "sidebarOverlayOpacity": ${JSON.stringify(cfg.sidebarOverlayOpacity)}, // 左右侧栏、顶栏与底栏遮罩不透明度（0 全透 ~ 1 不透明，默认 0.1）`,
    `  "pageOverlayOpacity": ${JSON.stringify(cfg.pageOverlayOpacity)}, // 设置页、看板、仪表板、二级页与编辑器遮罩不透明度（0 全透 ~ 1 不透明，默认继承 chatOverlayOpacity）`,
    `  "cardOverlayOpacity": ${JSON.stringify(cfg.cardOverlayOpacity)}, // 设置分组、看板与二级页卡片底色不透明度（0 全透 ~ 1 不透明，默认 0）`,
    `  "backdropBlurPx": ${JSON.stringify(cfg.backdropBlurPx)}, // 侧栏与页面层背景毛玻璃模糊半径（单位 px，0 关闭 ~ 40，默认 0）`,
    `  "debugPort": ${JSON.stringify(cfg.debugPort)}, // Orca 本机回环 CDP 调试端口（仅监听 127.0.0.1，1024 ~ 65535，默认 9229）`,
    `  "orcaAppPath": ${JSON.stringify(cfg.orcaAppPath)}, // Orca 客户端应用路径（默认 /Applications/Orca.app）`,
    `  "composerStyle": { // 聊天输入框「极光流光边框 + 微磨砂玻璃 + 三态动效」样式配置`,
    `    "enabled": ${JSON.stringify(cfg.composerStyle.enabled)}, // 是否启用聊天输入框极光玻璃美化（true 开启 / false 关闭）`,
    `    "opacity": ${JSON.stringify(cfg.composerStyle.opacity)}, // 输入框玻璃底色不透明度（0 全透 ~ 1 不透明，默认 0.38）`,
    `    "blurPx": ${JSON.stringify(cfg.composerStyle.blurPx)}, // 输入框毛玻璃模糊半径（单位 px，0 ~ 40，默认 14）`,
    `    "auroraSpeedSec": ${JSON.stringify(cfg.composerStyle.auroraSpeedSec)}, // 聚焦时极光流光边框旋转周期（单位秒，1 ~ 60，越小越快，默认 6）`,
    `    "typingEffect": ${JSON.stringify(cfg.composerStyle.typingEffect)}, // 打字时边框充能加速与底部星轨脉冲（true 开启 / false 关闭）`,
    `    "typingSparks": ${JSON.stringify(cfg.composerStyle.typingSparks)}, // 打字时光标旁微光星尘火花（true 开启 / false 关闭）`,
    `    "thinkingEffect": ${JSON.stringify(cfg.composerStyle.thinkingEffect)}, // AI 思考/生成中切换为巡航呼吸动效（true 开启 / false 关闭）`,
    `    "thinkingTheme": ${JSON.stringify(cfg.composerStyle.thinkingTheme)}, // AI 思考态配色预设（"deepspace" 深空青紫呼吸 / "nebula" 星云紫金 / "emerald" 翡翠跃迁绿）`,
    `    "completionPulse": ${JSON.stringify(cfg.composerStyle.completionPulse)} // AI 回答完成瞬间触发 0.85s 翡翠收束微闪（true 开启 / false 关闭）`,
    "  },",
    `  "userMessageStyle": { // 对话流中「用户消息气泡」星际玻璃与动态效果配置`,
    `    "enabled": ${JSON.stringify(cfg.userMessageStyle.enabled)}, // 是否启用用户消息气泡星际玻璃美化（true 开启 / false 关闭）`,
    `    "opacity": ${JSON.stringify(cfg.userMessageStyle.opacity)}, // 用户消息气泡玻璃不透明度（0 全透 ~ 1 实心，建议 0.18 ~ 0.35，默认 0.24）`,
    `    "blurPx": ${JSON.stringify(cfg.userMessageStyle.blurPx)}, // 用户消息气泡微磨砂模糊半径（单位 px，0 ~ 40，默认 12）`,
    `    "auroraBorder": ${JSON.stringify(cfg.userMessageStyle.auroraBorder)}, // 用户消息气泡柔和极光渐变描边（true 开启 / false 关闭）`,
    `    "animatedBorder": ${JSON.stringify(cfg.userMessageStyle.animatedBorder)}, // 全部用户气泡极光描边缓慢流转动画（true 开启 / false 静态）`,
    `    "auroraSpeedSec": ${JSON.stringify(cfg.userMessageStyle.auroraSpeedSec)}, // 用户气泡极光描边旋转周期（单位秒，3 ~ 60，默认 12）`,
    `    "enterEffect": ${JSON.stringify(cfg.userMessageStyle.enterEffect)}, // 新消息发出上屏时触发 0.8s 轻浮入 + 斜向极光扫光（true 开启 / false 关闭）`,
    `    "hoverSweep": ${JSON.stringify(cfg.userMessageStyle.hoverSweep)} // 鼠标悬停气泡触发星光斜扫与轻微浮起（true 开启 / false 关闭）`,
    "  },",
    `  "composerTopWidget": { // 输入框上沿动态舞台配置（联动空闲 / 打字 / AI 思考 / 答完四态与彩蛋）`,
    `    "mode": ${JSON.stringify(cfg.composerTopWidget.mode)}, // 顶沿动态模式（"pet" 宠物巡游 / "comet" 星际彗星光球 / "waveform" 星尘声波光带 / "none" 关闭）`,
    `    "size": ${JSON.stringify(cfg.composerTopWidget.size)}, // 宠物精灵显示尺寸（单位 px，32 ~ 96，仅 mode="pet" 生效，默认 52）`,
    `    "speed": ${JSON.stringify(cfg.composerTopWidget.speed)}, // 巡游或动画速度倍率（0.3 舒缓 ~ 2.5 动感，默认 1）`,
    `    "followCaret": ${JSON.stringify(cfg.composerTopWidget.followCaret)}, // 打字时是否响应光标横坐标（宠物小跑跟随 / 彗星脉冲 / 声波波峰，true / false）`,
    `    "interactive": ${JSON.stringify(cfg.composerTopWidget.interactive)}, // 是否允许鼠标悬停/点击与宠物互动（挥手 / 跳跃绽放星尘，true / false）`,
    `    "modeCycleEasterEgg": ${JSON.stringify(cfg.composerTopWidget.modeCycleEasterEgg)}, // 双击宠物或顶沿切换区按 pet → comet → waveform 循环切模式彩蛋（true / false）`,
    `    "statusBubbles": ${JSON.stringify(cfg.composerTopWidget.statusBubbles)}, // 点击互动及 AI 思考/答完瞬间浮现极简玻璃状态微泡（true / false）`,
    `    "hideNativePet": ${JSON.stringify(cfg.composerTopWidget.hideNativePet)} // 开启 mode="pet" 时自动隐藏窗口内右下角 Orca 原生宠物防双胞胎（默认 false）`,
    "  },",
    `  "mouseEffects": { // 全窗背景鼠标交互特效配置（支持独立关闭单项）`,
    `    "enabled": ${JSON.stringify(cfg.mouseEffects.enabled)}, // 鼠标交互特效总开关（true 开启 / false 全部关闭）`,
    `    "cometTrail": ${JSON.stringify(cfg.mouseEffects.cometTrail)}, // 鼠标划过彗星星尘尾迹（true 开启 / false 关闭）`,
    `    "constellation": ${JSON.stringify(cfg.mouseEffects.constellation)}, // 漂浮星点与光标邻域星座连线（true 开启 / false 关闭）`,
    `    "gravityRipple": ${JSON.stringify(cfg.mouseEffects.gravityRipple)}, // 点击扩散引力透镜双环涟漪（true 开启 / false 关闭）`,
    `    "parallax": ${JSON.stringify(cfg.mouseEffects.parallax)}, // 背景星环跟随光标 3D 微视差（true 开启 / false 关闭）`,
    `    "intensity": ${JSON.stringify(cfg.mouseEffects.intensity)} // 鼠标交互视觉强度倍率（0.2 柔和 ~ 2 强烈，默认 1）`,
    "  },",
    `  "performance": { // GPU 性能与笔记本续航优化配置`,
    `    "maxDpr": ${JSON.stringify(cfg.performance.maxDpr)}, // 交互 Canvas 像素倍率上限（1 ~ 2，Retina 屏默认 1.5 直降约 44% 显存开销）`,
    `    "pauseOffscreenBubbles": ${JSON.stringify(cfg.performance.pauseOffscreenBubbles)}, // 滚出当前视口的历史用户气泡自动暂停极光旋转动画省 GPU（true / false）`,
    `    "lowPowerMode": ${JSON.stringify(cfg.performance.lowPowerMode)} // 低功耗模式：强制 dpr=1、粒子上限减半、空闲立即停帧并收紧玻璃模糊（true / false）`,
    "  },",
    `  "visualPolish": { // 细节视觉收口配置（消除剩余实心色块，自动适配深浅主题）`,
    `    "translucentActiveCard": ${JSON.stringify(cfg.visualPolish.translucentActiveCard)}, // 左侧栏当前选中会话卡片改为透光星际玻璃（true / false）`,
    `    "translucentCode": ${JSON.stringify(cfg.visualPolish.translucentCode)} // AI 回复中的代码块与行内代码改为半透微磨砂玻璃（true / false）`,
    "  },",
    `  "controlPanel": { // 内置实时可视化调参浮窗配置（快捷键 Cmd+Shift+G / Ctrl+Shift+G）`,
    `    "enabled": ${JSON.stringify(cfg.controlPanel.enabled)}, // 是否启用可视化调参浮窗与快捷键呼出（true 开启 / false 关闭）`,
    `    "showTriggerButton": ${JSON.stringify(cfg.controlPanel.showTriggerButton)} // 是否在状态栏右下角显示极简 ✦ 星光调参入口按钮（true / false）`,
    "  },",
    `  "backgroundAnimationMode": ${JSON.stringify(cfg.backgroundAnimationMode)}${extraEntries.length > 0 ? "," : ""} // 背景视频播放策略（"always" 始终不暂停 / "visible" 仅窗口可见时播放 / "native" 恢复原生失焦暂停）`,
  ];

  // 追加未在标准 schema 中的用户扩展键
  extraEntries.forEach(([key, val], idx) => {
    const comma = idx < extraEntries.length - 1 ? "," : "";
    const serializedVal = JSON.stringify(val, null, 2).replace(/\n/g, "\n  ");
    lines.push(`  ${JSON.stringify(key)}: ${serializedVal}${comma}`);
  });

  lines.push("}");
  return `${lines.join("\n")}\n`;
}

/**
 * 非破坏性地将新增默认配置项补齐到已有用户配置中，绝不覆盖用户已经自定义的值。
 * @param {Record<string, unknown>} existingConfig 已解析的旧配置对象。
 * @returns {{ merged: Record<string, unknown>, changed: boolean }} 合并结果与是否发生补齐标记。
 */
export function mergeMissingCosmicDefaults(existingConfig) {
  const merged = { ...existingConfig };
  let changed = false;

  // 若旧配置尚未显式写出 pageOverlayOpacity，按当前生效的 chatOverlayOpacity 继承补齐
  if (merged.pageOverlayOpacity === undefined) {
    merged.pageOverlayOpacity = clampNumber(
      merged.chatOverlayOpacity,
      0,
      1,
      DEFAULT_COSMIC_CONFIG.chatOverlayOpacity
    );
    changed = true;
  }

  // 非破坏性补齐嵌套对象字段：已有字段原样保留，仅补充缺失子键
  const backfillNested = (key, defaultsObj) => {
    const current = merged[key];
    if (!isPlainObject(current)) {
      merged[key] = { ...defaultsObj };
      changed = true;
      return;
    }
    const nextNested = { ...current };
    let nestedChanged = false;
    for (const [subKey, defaultVal] of Object.entries(defaultsObj)) {
      if (nextNested[subKey] === undefined) {
        nextNested[subKey] = defaultVal;
        nestedChanged = true;
      }
    }
    if (nestedChanged) {
      merged[key] = nextNested;
      changed = true;
    }
  };

  backfillNested("composerStyle", DEFAULT_COMPOSER_STYLE);
  backfillNested("userMessageStyle", DEFAULT_USER_MESSAGE_STYLE);
  backfillNested("composerTopWidget", DEFAULT_COMPOSER_TOP_WIDGET);
  backfillNested("mouseEffects", DEFAULT_MOUSE_EFFECTS);
  backfillNested("performance", DEFAULT_PERFORMANCE);
  backfillNested("visualPolish", DEFAULT_VISUAL_POLISH);
  backfillNested("controlPanel", DEFAULT_CONTROL_PANEL);

  if (merged.backgroundAnimationMode === undefined) {
    merged.backgroundAnimationMode = DEFAULT_COSMIC_CONFIG.backgroundAnimationMode;
    changed = true;
  }

  return { merged, changed };
}
