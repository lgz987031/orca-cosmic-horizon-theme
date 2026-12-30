//
//  cosmicConfig.mjs
//  orca-cosmic-horizon-theme
//
//  Created by lgz987031 on 2026/12/29.
//

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** 默认外置配置文件路径。 */
export const DEFAULT_CONFIG_PATH = path.join(os.homedir(), ".config", "orca-cosmic", "config.json");

/** 允许的 AI 思考态配色预设枚举。 */
export const VALID_THINKING_THEMES = Object.freeze(["deepspace", "nebula", "emerald"]);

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

/** 默认全窗背景鼠标交互特效配置（4 项均支持独立开关）。 */
export const DEFAULT_MOUSE_EFFECTS = Object.freeze({
  enabled: true,
  cometTrail: true,
  constellation: true,
  gravityRipple: true,
  parallax: true,
  intensity: 1,
});

/** 允许的背景视频动画模式枚举。 */
export const VALID_BACKGROUND_ANIMATION_MODES = Object.freeze(["always", "visible", "native"]);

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
  mouseEffects: DEFAULT_MOUSE_EFFECTS,
  backgroundAnimationMode: "always",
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
function isPlainObject(value) {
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
 * 归一化配置对象，补齐缺失字段并对越界参数做防御性兜底。
 * @param {Record<string, unknown> | null | undefined} rawConfig 原始配置对象。
 * @returns {{ chatOverlayOpacity: number, sidebarOverlayOpacity: number, pageOverlayOpacity: number, cardOverlayOpacity: number, backdropBlurPx: number, debugPort: number, orcaAppPath: string, composerStyle: ReturnType<typeof normalizeComposerStyle>, mouseEffects: ReturnType<typeof normalizeMouseEffects>, backgroundAnimationMode: "always" | "visible" | "native" }} 合法完整配置。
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
    mouseEffects: normalizeMouseEffects(source.mouseEffects),
    backgroundAnimationMode: normalizeBackgroundAnimationMode(source.backgroundAnimationMode),
  };
}

/**
 * 字符级状态机剥离 JSONC 中的 `//` 行注释与 `/* ... *\/` 块注释。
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

    // 状态 3：`/* ... */` 块注释内部，保留换行并在闭合处补空格防止相邻词元黏连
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
 * 解析带 `//` 或 `/* ... *\/` 注释的 JSONC 文本。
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
    "mouseEffects",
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
    `  "mouseEffects": { // 全窗背景鼠标交互特效配置（支持独立关闭单项）`,
    `    "enabled": ${JSON.stringify(cfg.mouseEffects.enabled)}, // 鼠标交互特效总开关（true 开启 / false 全部关闭）`,
    `    "cometTrail": ${JSON.stringify(cfg.mouseEffects.cometTrail)}, // 鼠标划过彗星星尘尾迹（true 开启 / false 关闭）`,
    `    "constellation": ${JSON.stringify(cfg.mouseEffects.constellation)}, // 漂浮星点与光标邻域星座连线（true 开启 / false 关闭）`,
    `    "gravityRipple": ${JSON.stringify(cfg.mouseEffects.gravityRipple)}, // 点击扩散引力透镜双环涟漪（true 开启 / false 关闭）`,
    `    "parallax": ${JSON.stringify(cfg.mouseEffects.parallax)}, // 背景星环跟随光标 3D 微视差（true 开启 / false 关闭）`,
    `    "intensity": ${JSON.stringify(cfg.mouseEffects.intensity)} // 鼠标交互视觉强度倍率（0.2 柔和 ~ 2 强烈，默认 1）`,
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
  backfillNested("mouseEffects", DEFAULT_MOUSE_EFFECTS);

  if (merged.backgroundAnimationMode === undefined) {
    merged.backgroundAnimationMode = DEFAULT_COSMIC_CONFIG.backgroundAnimationMode;
    changed = true;
  }

  return { merged, changed };
}

/**
 * 读取用户外置配置（支持 JSONC 注释）；首次使用时自动写入带中文注释的默认配置，旧配置缺失新字段时非破坏性补齐并回写。
 * @param {string} [configPath] 配置文件绝对路径，默认 ~/.config/orca-cosmic/config.json。
 * @returns {{ config: ReturnType<typeof normalizeCosmicConfig>, configPath: string, created: boolean, updated: boolean }} 归一化后的配置与元信息。
 */
export function ensureAndLoadCosmicConfig(configPath = DEFAULT_CONFIG_PATH) {
  let created = false;
  let updated = false;

  // 首次使用时自动落盘带行尾中文注释的完整默认配置
  if (!fs.existsSync(configPath)) {
    fs.mkdirSync(path.dirname(configPath), { recursive: true });
    fs.writeFileSync(configPath, formatCosmicConfigWithComments(DEFAULT_COSMIC_CONFIG), "utf8");
    created = true;
    return {
      config: normalizeCosmicConfig(DEFAULT_COSMIC_CONFIG),
      configPath,
      created,
      updated,
    };
  }

  // 解析用户 JSONC 配置，缺失新字段时以带注释格式无损回写；语法损坏时安全回退且不覆盖原文件
  try {
    const rawText = fs.readFileSync(configPath, "utf8");
    const parsed = parseJsonc(rawText);
    if (!isPlainObject(parsed)) {
      return {
        config: normalizeCosmicConfig(DEFAULT_COSMIC_CONFIG),
        configPath,
        created,
        updated,
      };
    }

    const { merged, changed } = mergeMissingCosmicDefaults(parsed);
    if (changed) {
      fs.writeFileSync(configPath, formatCosmicConfigWithComments(merged), "utf8");
      updated = true;
    }

    return {
      config: normalizeCosmicConfig(merged),
      configPath,
      created,
      updated,
    };
  } catch {
    return {
      config: normalizeCosmicConfig(DEFAULT_COSMIC_CONFIG),
      configPath,
      created,
      updated,
    };
  }
}
