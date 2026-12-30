//
//  cosmicRuntimeScript.mjs
//  orca-cosmic-horizon-theme
//
//  Created by lgz987031 on 2026/12/30.
//

import { normalizeCosmicConfig } from "./cosmicConfig.mjs";

/** 全窗背景鼠标交互画布固定 DOM ID。 */
export const COSMIC_FX_CANVAS_ID = "orca-cosmic-fx-canvas";

/** 输入时光标微光星尘火花顶层画布固定 DOM ID。 */
export const COSMIC_SPARK_CANVAS_ID = "orca-cosmic-spark-canvas";

/** 挂载在 window 上的单例运行时控制句柄名。 */
export const COSMIC_RUNTIME_GLOBAL_KEY = "__orcaCosmicRuntime";

/**
 * 构造在 Orca 渲染进程内执行的运行时交互、三态输入框追踪与视频常驻动画注入脚本。
 * - 通过 window.__orcaCosmicRuntime 单例管理生命周期，每次热重注先 dispose 旧实例确保零泄漏；
 * - 独立控制 4 项鼠标背景特效（彗星尾迹、星座连线、点击引力涟漪、星环微视差）；
 * - 监听输入框打字状态、绘制 ProseMirror/textarea 光标微光星尘火花，以及 AI 回答完成 0.85s 翡翠微闪；
 * - 按 backgroundAnimationMode（always / visible / native）精准控制失焦/弹窗时的背景视频播放策略。
 * @param {Record<string, unknown>} [rawConfig] 可选配置对象。
 * @returns {string} 可直接交给 CDP Runtime.evaluate 与 Page.addScriptToEvaluateOnNewDocument 执行的 IIFE 源码。
 */
export function buildRuntimeInjectionScript(rawConfig) {
  const normalized = normalizeCosmicConfig(rawConfig);
  const runtimePayload = {
    canvasId: COSMIC_FX_CANVAS_ID,
    sparkCanvasId: COSMIC_SPARK_CANVAS_ID,
    globalKey: COSMIC_RUNTIME_GLOBAL_KEY,
    mouseEffects: normalized.mouseEffects,
    composerStyle: normalized.composerStyle,
    backgroundAnimationMode: normalized.backgroundAnimationMode,
  };

  return `(() => {
    const CONFIG = ${JSON.stringify(runtimePayload)};
    const GLOBAL_KEY = CONFIG.globalKey;
    const CANVAS_ID = CONFIG.canvasId;
    const SPARK_CANVAS_ID = CONFIG.sparkCanvasId;
    const COMPOSER_SELECTOR = ".native-chat-composer-card, [data-new-workspace-message-box], [data-start-page-box]";
    const EDITABLE_SELECTOR = '[data-native-chat-prompt-editor], .ProseMirror, [contenteditable="true"], textarea, input[type="text"], input:not([type])';
    const THINKING_SPARK_PALETTES = {
      deepspace: [[56, 189, 248], [129, 140, 248], [192, 132, 252], [224, 242, 254]],
      nebula: [[245, 158, 11], [232, 121, 249], [251, 191, 36], [254, 243, 199]],
      emerald: [[52, 211, 153], [45, 212, 191], [110, 231, 183], [236, 253, 245]],
    };

    // 热重注幂等清理：先卸载旧运行时单例，确保监听、定时器、Observer、画布与 video.pause 零残留
    const prevRuntime = window[GLOBAL_KEY];
    if (prevRuntime && typeof prevRuntime.dispose === "function") {
      try {
        prevRuntime.dispose();
      } catch {
        // 忽略旧实例清理异常，保证新实例顺利挂载
      }
    }

    const rootEl = document.documentElement;
    const fxConfig = CONFIG.mouseEffects;
    const composerConfig = CONFIG.composerStyle;
    const animMode = CONFIG.backgroundAnimationMode;
    const nativeVideoPause =
      typeof HTMLMediaElement !== "undefined" && HTMLMediaElement.prototype
        ? HTMLMediaElement.prototype.pause
        : null;

    let disposed = false;
    let rafId = null;
    let sparkRafId = null;
    let canvasEl = null;
    let ctx = null;
    let sparkCanvasEl = null;
    let sparkCtx = null;
    let viewportWidth = Math.max(1, window.innerWidth || 1);
    let viewportHeight = Math.max(1, window.innerHeight || 1);
    let dpr = Math.min(2, window.devicePixelRatio || 1);

    // 交互状态集合
    const pointer = { x: -9999, y: -9999, lastX: -9999, lastY: -9999, inside: false, lastActivityTs: 0 };
    const parallaxState = { targetX: 0, targetY: 0, currentX: 0, currentY: 0 };
    const trailPoints = [];
    const particles = [];
    const ripples = [];
    const stars = [];
    const typingSparks = [];
    const composerStateMap = new Map();
    const completionTimers = new Map();

    // 主题自适应配色（随深色、浅色、翡翠跃迁主题实时同步）
    let palette = {
      isLight: false,
      ring: [56, 189, 248],
      primary: [129, 140, 248],
      emerald: [52, 211, 153],
      nebula: [192, 132, 252],
      core: [224, 242, 254],
    };

    // 已接管的背景视频记录：用于热重注与切主题时精准还原原始 pause 描述符与样式
    const managedVideos = new Map();
    let rootObserver = null;
    let bodyObserver = null;
    let chatWorkingObserver = null;
    let paletteProbeCtx = null;

    /**
     * 检查当前窗口是否处于 Cosmic 背景主题激活态。
     * @returns {boolean} 是否带有 data-theme-background 属性。
     */
    const isThemeBackgroundActive = () => Boolean(rootEl && rootEl.hasAttribute("data-theme-background"));

    /**
     * 将任意 CSS 颜色值解析为 [r, g, b] 三元组，解析失败时回退预设色。
     * @param {string} rawColor CSS 颜色字符串。
     * @param {[number, number, number]} fallback 回退 RGB 值。
     * @returns {[number, number, number]} RGB 数值数组。
     */
    const parseCssColorToRgb = (rawColor, fallback) => {
      if (!rawColor || typeof rawColor !== "string") {
        return fallback;
      }
      const trimmed = rawColor.trim();
      const hexMatch = trimmed.match(/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
      if (hexMatch) {
        const hex = hexMatch[1];
        if (hex.length === 3) {
          return [
            parseInt(hex[0] + hex[0], 16),
            parseInt(hex[1] + hex[1], 16),
            parseInt(hex[2] + hex[2], 16),
          ];
        }
        return [
          parseInt(hex.slice(0, 2), 16),
          parseInt(hex.slice(2, 4), 16),
          parseInt(hex.slice(4, 6), 16),
        ];
      }
      const rgbMatch = trimmed.match(/rgba?\\(\\s*(\\d+(?:\\.\\d+)?)[,\\s]+(\\d+(?:\\.\\d+)?)[,\\s]+(\\d+(?:\\.\\d+)?)/i);
      if (rgbMatch) {
        return [Number(rgbMatch[1]), Number(rgbMatch[2]), Number(rgbMatch[3])];
      }
      // 对 color(...) / oklch(...) 等现代颜色格式复用离屏 1×1 画布做精准像素采样
      try {
        if (!paletteProbeCtx) {
          const probe = document.createElement("canvas");
          probe.width = 1;
          probe.height = 1;
          paletteProbeCtx = probe.getContext("2d", { willReadFrequently: true });
        }
        if (paletteProbeCtx) {
          paletteProbeCtx.clearRect(0, 0, 1, 1);
          paletteProbeCtx.fillStyle = trimmed;
          paletteProbeCtx.fillRect(0, 0, 1, 1);
          const px = paletteProbeCtx.getImageData(0, 0, 1, 1).data;
          if (px[3] > 0) {
            return [px[0], px[1], px[2]];
          }
        }
      } catch {
        // 忽略探针异常并回退默认色
      }
      return fallback;
    };

    /**
     * 格式化 RGB 数组与透明度为 rgba() 字符串。
     * @param {[number, number, number]} rgb RGB 三元组。
     * @param {number} alpha 透明度（0-1）。
     * @returns {string} CSS rgba 颜色文本。
     */
    const rgbaStr = (rgb, alpha) => {
      const clampedAlpha = Math.max(0, Math.min(1, alpha));
      return "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + "," + clampedAlpha.toFixed(3) + ")";
    };

    /**
     * 从当前文档 CSS 变量同步特效色板，使深色、浅色与翡翠主题视觉完全统一。
     * @returns {void}
     */
    const syncThemePalette = () => {
      const cs = getComputedStyle(rootEl);
      const bgRgb = parseCssColorToRgb(cs.getPropertyValue("--background"), [9, 13, 22]);
      const bgLuma = bgRgb[0] * 0.299 + bgRgb[1] * 0.587 + bgRgb[2] * 0.114;
      const isLight = bgLuma > 145 && !rootEl.classList.contains("dark");
      palette = {
        isLight,
        ring: parseCssColorToRgb(cs.getPropertyValue("--ring"), isLight ? [2, 132, 199] : [56, 189, 248]),
        primary: parseCssColorToRgb(cs.getPropertyValue("--primary"), isLight ? [67, 56, 202] : [129, 140, 248]),
        emerald: parseCssColorToRgb(cs.getPropertyValue("--chart-3"), isLight ? [4, 120, 87] : [52, 211, 153]),
        nebula: parseCssColorToRgb(cs.getPropertyValue("--chart-5"), isLight ? [126, 34, 206] : [192, 132, 252]),
        core: isLight ? [30, 27, 75] : [224, 242, 254],
      };
    };

    /**
     * 是否存在至少一项需要绘制到全窗 Canvas 的鼠标交互特效。
     * @returns {boolean} 是否需要挂载交互 Canvas。
     */
    const hasCanvasEffects = () =>
      Boolean(fxConfig.enabled && (fxConfig.cometTrail || fxConfig.constellation || fxConfig.gravityRipple));

    /**
     * 判断当前模式下是否应保持背景视频持续播放。
     * @returns {boolean} true 表示阻止原生暂停并保持播放。
     */
    const shouldKeepVideoPlaying = () => {
      if (disposed || !isThemeBackgroundActive()) {
        return false;
      }
      if (animMode === "always") {
        return true;
      }
      if (animMode === "visible") {
        return !document.hidden;
      }
      return false;
    };

    /**
     * 安全触发背景视频续播，带轻量时间间隔防抖避免媒体异常时死循环。
     * @param {HTMLVideoElement} video 目标背景视频节点。
     * @param {{ lastPlayTs: number, retryTimer: number | null }} record 绑定记录。
     * @returns {void}
     */
    const safePlayVideo = (video, record) => {
      if (disposed || !video.isConnected || !shouldKeepVideoPlaying()) {
        return;
      }
      if (!video.getAttribute("src") && !video.currentSrc) {
        return;
      }
      if (video.error) {
        return;
      }
      const now = Date.now();
      if (now - record.lastPlayTs < 120) {
        if (!record.retryTimer) {
          record.retryTimer = window.setTimeout(() => {
            record.retryTimer = null;
            safePlayVideo(video, record);
          }, 150);
        }
        return;
      }
      record.lastPlayTs = now;
      try {
        const playRes = video.play();
        if (playRes && typeof playRes.catch === "function") {
          playRes.catch(() => {});
        }
      } catch {
        // 忽略自动播放策略或媒体切换瞬间的异常
      }
    };

    /**
     * 清理单个背景视频上的微视差 transform，恢复原生位置。
     * @param {HTMLVideoElement} video 目标背景视频节点。
     * @returns {void}
     */
    const clearVideoParallax = (video) => {
      if (!video) {
        return;
      }
      video.style.transform = "";
      video.style.willChange = "";
    };

    /**
     * 解绑单个背景视频并还原其原生 pause() 方法与样式。
     * @param {HTMLVideoElement} video 目标背景视频节点。
     * @returns {void}
     */
    const unbindVideo = (video) => {
      const record = managedVideos.get(video);
      if (!record) {
        return;
      }
      if (record.retryTimer) {
        window.clearTimeout(record.retryTimer);
      }
      video.removeEventListener("pause", record.onPause);
      video.removeEventListener("loadeddata", record.onReady);
      video.removeEventListener("canplay", record.onReady);

      // 精确恢复 pause 属性：原为原型继承则删除自有覆写，否则还原原自有描述符
      if (record.patchedPause) {
        if (record.originalPauseDesc) {
          Object.defineProperty(video, "pause", record.originalPauseDesc);
        } else {
          delete video.pause;
        }
      }
      clearVideoParallax(video);
      managedVideos.delete(video);
    };

    /**
     * 接管一个 .theme-background-video > video 节点：按策略守护播放状态并准备微视差通道。
     * @param {HTMLVideoElement} video 背景视频元素。
     * @returns {void}
     */
    const bindVideo = (video) => {
      if (!video || managedVideos.has(video)) {
        return;
      }

      const record = {
        originalPauseDesc: Object.getOwnPropertyDescriptor(video, "pause") || null,
        patchedPause: false,
        lastPlayTs: 0,
        retryTimer: null,
        onPause: null,
        onReady: null,
      };

      record.onPause = () => {
        if (shouldKeepVideoPlaying()) {
          safePlayVideo(video, record);
        }
      };
      record.onReady = () => {
        if (shouldKeepVideoPlaying() && video.paused) {
          safePlayVideo(video, record);
        }
      };

      // 在 always / visible 模式下覆写该背景视频节点的 pause()，阻止失焦或弹层触发停帧
      if (animMode !== "native" && nativeVideoPause) {
        Object.defineProperty(video, "pause", {
          configurable: true,
          writable: true,
          value: function orcaCosmicGuardedPause() {
            if (shouldKeepVideoPlaying()) {
              return;
            }
            return nativeVideoPause.call(this);
          },
        });
        record.patchedPause = true;
      }

      video.addEventListener("pause", record.onPause);
      video.addEventListener("loadeddata", record.onReady);
      video.addEventListener("canplay", record.onReady);
      managedVideos.set(video, record);

      // 热重注或主题重建时，若当前已处于暂停态且策略要求播放则立即拉起
      if (shouldKeepVideoPlaying() && video.paused) {
        safePlayVideo(video, record);
      }
    };

    /**
     * 扫描文档中现有的背景视频层并同步绑定状态，自动回收已移除节点。
     * @returns {void}
     */
    const syncBackgroundVideos = () => {
      const currentVideos = new Set(document.querySelectorAll(".theme-background-video > video"));
      for (const existingVideo of Array.from(managedVideos.keys())) {
        if (!currentVideos.has(existingVideo) || !isThemeBackgroundActive()) {
          unbindVideo(existingVideo);
        }
      }
      if (!isThemeBackgroundActive()) {
        return;
      }
      for (const video of currentVideos) {
        bindVideo(video);
        const rec = managedVideos.get(video);
        if (rec && shouldKeepVideoPlaying() && video.paused) {
          safePlayVideo(video, rec);
        }
        if (!fxConfig.enabled || !fxConfig.parallax) {
          clearVideoParallax(video);
        }
      }
    };

    /**
     * 初始化星座漂浮星点阵列（按归一化坐标分布，自适应窗口缩放）。
     * @returns {void}
     */
    const initConstellationStars = () => {
      stars.length = 0;
      const count = Math.round(34 + 14 * fxConfig.intensity);
      for (let i = 0; i < count; i++) {
        // 使用确定性黄金角分布与轻量扰动，避免星点扎堆在局部角落
        const golden = (i * 0.61803398875) % 1;
        const yFrac = (i + 0.5) / count;
        const angle = (i * 2.3999632297) % (Math.PI * 2);
        const speed = 0.000018 + (i % 5) * 0.000006;
        stars.push({
          nx: (golden + (Math.sin(i * 12.9898) * 0.08 + 1)) % 1,
          ny: (yFrac + (Math.cos(i * 78.233) * 0.06 + 1)) % 1,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          radius: 1.0 + (i % 4) * 0.45,
          phase: i * 0.9,
          tintIdx: i % 3,
        });
      }
    };

    /**
     * 调整全窗背景画布与顶层星尘火花画布的物理分辨率与逻辑尺寸，保持高分屏锐利。
     * @returns {void}
     */
    const resizeCanvas = () => {
      viewportWidth = Math.max(1, window.innerWidth || 1);
      viewportHeight = Math.max(1, window.innerHeight || 1);
      dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvasEl) {
        canvasEl.width = Math.round(viewportWidth * dpr);
        canvasEl.height = Math.round(viewportHeight * dpr);
        canvasEl.style.width = viewportWidth + "px";
        canvasEl.style.height = viewportHeight + "px";
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
      }
      if (sparkCanvasEl) {
        sparkCanvasEl.width = Math.round(viewportWidth * dpr);
        sparkCanvasEl.height = Math.round(viewportHeight * dpr);
        sparkCanvasEl.style.width = viewportWidth + "px";
        sparkCanvasEl.style.height = viewportHeight + "px";
        if (sparkCtx) {
          sparkCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
      }
    };

    /**
     * 是否需要挂载顶层光标微光星尘画布。
     * @returns {boolean} 是否启用打字光标星尘。
     */
    const hasTypingSparks = () => Boolean(composerConfig.enabled && composerConfig.typingSparks);

    /**
     * 挂载或卸载顶层透明无交互星尘画布（z-index: 60 覆盖输入框磨砂玻璃，pointer-events: none 零阻挡）。
     * @returns {void}
     */
    const ensureSparkCanvasMounted = () => {
      if (!document.body || !isThemeBackgroundActive() || !hasTypingSparks()) {
        if (sparkRafId !== null) {
          window.cancelAnimationFrame(sparkRafId);
          sparkRafId = null;
        }
        typingSparks.length = 0;
        if (sparkCanvasEl && sparkCanvasEl.parentNode) {
          sparkCanvasEl.remove();
        }
        sparkCanvasEl = null;
        sparkCtx = null;
        return;
      }

      if (!sparkCanvasEl) {
        const stale = document.getElementById(SPARK_CANVAS_ID);
        if (stale) {
          stale.remove();
        }
        sparkCanvasEl = document.createElement("canvas");
        sparkCanvasEl.id = SPARK_CANVAS_ID;
        sparkCanvasEl.setAttribute("aria-hidden", "true");
        sparkCanvasEl.style.cssText =
          "position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:60;display:block;";
        sparkCtx = sparkCanvasEl.getContext("2d");
        resizeCanvas();
      }

      if (sparkCanvasEl.parentNode !== document.body) {
        document.body.appendChild(sparkCanvasEl);
      }
    };

    /**
     * 判断一个 DOMRect 是否有效（排除浏览器在空行/块边界返回的纯零矩形）。
     * @param {DOMRect | null | undefined} rect 待检查矩形。
     * @returns {boolean} 矩形是否具备有效视口坐标。
     */
    const isUsableRect = (rect) =>
      Boolean(rect && (rect.width > 0 || rect.height > 0) && (rect.left > 0 || rect.top > 0 || rect.right > 0 || rect.bottom > 0));

    /**
     * 精准测量 ProseMirror contenteditable 与原生 textarea/input 的光标视口坐标。
     * 对空行、块级边界和离屏状态均做防御性兜底，确保绝不退化到 (0, 0)。
     * @param {HTMLElement} editableEl 当前输入元素。
     * @param {HTMLElement} composerEl 所属输入框卡片容器。
     * @returns {{ x: number, y: number } | null} 视口像素坐标；不可见时返回 null。
     */
    const measureCaretViewportPos = (editableEl, composerEl) => {
      const cardRect = composerEl.getBoundingClientRect();
      const editRect = editableEl.getBoundingClientRect();
      if (cardRect.width <= 0 || cardRect.height <= 0) {
        return null;
      }

      let rawX = null;
      let rawY = null;

      // 分支 1：ProseMirror / contenteditable 富文本编辑器，通过折叠 Range 获取真实光标矩形
      if (editableEl.isContentEditable) {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          const activeRange = sel.getRangeAt(0);
          if (editableEl === activeRange.endContainer || editableEl.contains(activeRange.endContainer)) {
            const collapsed = activeRange.cloneRange();
            collapsed.collapse(false);
            const rects = collapsed.getClientRects();
            let chosen = rects && rects.length > 0 ? rects[rects.length - 1] : null;
            if (!isUsableRect(chosen)) {
              const bound = collapsed.getBoundingClientRect();
              if (isUsableRect(bound)) {
                chosen = bound;
              }
            }
            if (isUsableRect(chosen)) {
              rawX = chosen.left + Math.min(2, chosen.width);
              rawY = chosen.top + Math.max(8, chosen.height * 0.5);
            } else {
              // 空段落 <p><br></p> 或块边界回退：定位当前激活块子节点矩形
              let blockEl = null;
              if (activeRange.endContainer.nodeType === 1) {
                const containerEl = /** @type {Element} */ (activeRange.endContainer);
                const childAtOffset = containerEl.childNodes[activeRange.endOffset] || containerEl.childNodes[activeRange.endOffset - 1];
                blockEl = childAtOffset && childAtOffset.nodeType === 1 ? /** @type {Element} */ (childAtOffset) : containerEl;
              } else {
                blockEl = activeRange.endContainer.parentElement;
              }
              const blockRect = blockEl ? blockEl.getBoundingClientRect() : null;
              if (isUsableRect(blockRect)) {
                const blockCs = getComputedStyle(blockEl);
                const padLeft = Number.parseFloat(blockCs.paddingLeft) || 0;
                rawX = blockRect.left + padLeft + 6;
                rawY = blockRect.top + Math.min(18, Math.max(10, blockRect.height * 0.5));
              }
            }
          }
        }
      } else if (editableEl.tagName === "TEXTAREA" || editableEl.tagName === "INPUT") {
        // 分支 2：原生 textarea / input，通过同字体离屏镜像节点测量光标位置
        const field = /** @type {HTMLTextAreaElement | HTMLInputElement} */ (editableEl);
        const mirror = document.createElement("div");
        try {
          const style = getComputedStyle(field);
          const copyProps = [
            "fontFamily",
            "fontSize",
            "fontWeight",
            "lineHeight",
            "letterSpacing",
            "paddingTop",
            "paddingRight",
            "paddingBottom",
            "paddingLeft",
            "borderTopWidth",
            "borderLeftWidth",
            "boxSizing",
          ];
          mirror.style.position = "fixed";
          mirror.style.top = "-9999px";
          mirror.style.left = "-9999px";
          mirror.style.visibility = "hidden";
          mirror.style.pointerEvents = "none";
          mirror.style.whiteSpace = field.tagName === "TEXTAREA" ? "pre-wrap" : "pre";
          mirror.style.wordWrap = "break-word";
          mirror.style.width = Math.max(1, field.clientWidth) + "px";
          for (const prop of copyProps) {
            mirror.style[prop] = style[prop];
          }
          const pos = typeof field.selectionStart === "number" ? field.selectionStart : field.value.length;
          mirror.textContent = field.value.slice(0, pos);
          const marker = document.createElement("span");
          marker.textContent = "\u200b";
          mirror.appendChild(marker);
          document.body.appendChild(mirror);

          const lh = Number.parseFloat(style.lineHeight) || (Number.parseFloat(style.fontSize) || 14) * 1.4;
          rawX = editRect.left + marker.offsetLeft - field.scrollLeft;
          rawY = editRect.top + marker.offsetTop - field.scrollTop + lh * 0.5;
        } finally {
          if (mirror.parentNode) {
            mirror.remove();
          }
        }
      }

      // 最终兜底：若上述测量不可用，收敛到编辑器内首行位置，绝不返回 (0, 0)
      if (rawX === null || rawY === null || !Number.isFinite(rawX) || !Number.isFinite(rawY)) {
        const fallbackRect = isUsableRect(editRect) ? editRect : cardRect;
        rawX = fallbackRect.left + 16;
        rawY = fallbackRect.top + Math.min(22, Math.max(12, fallbackRect.height * 0.45));
      }

      // 将坐标安全钳制在输入框可见边界内
      const minX = cardRect.left + 8;
      const maxX = Math.max(minX, cardRect.right - 8);
      const minY = cardRect.top + 6;
      const maxY = Math.max(minY, cardRect.bottom - 6);
      return {
        x: Math.max(minX, Math.min(maxX, rawX)),
        y: Math.max(minY, Math.min(maxY, rawY)),
      };
    };

    /**
     * 渲染顶层光标微光星尘火花帧；全部粒子消散后自动停止 RAF（空闲 0 CPU）。
     * @returns {void}
     */
    const renderSparkFrame = () => {
      sparkRafId = null;
      if (disposed || !sparkCtx || !sparkCanvasEl || !isThemeBackgroundActive() || document.hidden) {
        return;
      }
      sparkCtx.clearRect(0, 0, viewportWidth, viewportHeight);

      for (let i = typingSparks.length - 1; i >= 0; i--) {
        const p = typingSparks[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.955;
        p.vy *= 0.955;
        p.life -= p.decay;
        if (p.life <= 0) {
          typingSparks.splice(i, 1);
          continue;
        }
        const glowRadius = p.r * 3.2;
        const grad = sparkCtx.createRadialGradient(p.x, p.y, 0, p.x, p.y, glowRadius);
        grad.addColorStop(0, rgbaStr(p.color, p.life * (palette.isLight ? 0.78 : 0.92)));
        grad.addColorStop(1, rgbaStr(p.color, 0));
        sparkCtx.fillStyle = grad;
        sparkCtx.beginPath();
        sparkCtx.arc(p.x, p.y, glowRadius, 0, Math.PI * 2);
        sparkCtx.fill();
      }

      if (typingSparks.length > 0) {
        sparkRafId = window.requestAnimationFrame(renderSparkFrame);
      }
    };

    /**
     * 在光标坐标旁生成 4~6 颗克制的微光星尘火花，自动同步空闲/思考态配色。
     * @param {number} x 视口 X 坐标。
     * @param {number} y 视口 Y 坐标。
     * @param {HTMLElement} composerEl 所属输入框容器。
     * @returns {void}
     */
    const spawnTypingSparks = (x, y, composerEl) => {
      if (!hasTypingSparks() || !isThemeBackgroundActive()) {
        return;
      }
      ensureSparkCanvasMounted();
      if (!sparkCtx) {
        return;
      }

      const isThinking =
        composerConfig.thinkingEffect &&
        Boolean(composerEl.closest('[data-native-chat-root][data-native-chat-working="true"]'));
      const colorPool = isThinking
        ? THINKING_SPARK_PALETTES[composerConfig.thinkingTheme] || THINKING_SPARK_PALETTES.deepspace
        : [palette.ring, palette.primary, palette.nebula, palette.core];

      const count = 4 + Math.floor(Math.random() * 3);
      for (let i = 0; i < count; i++) {
        const angle = -Math.PI * 0.9 + Math.random() * Math.PI * 1.1;
        const speed = 0.55 + Math.random() * 1.4;
        typingSparks.push({
          x: x + (Math.random() - 0.5) * 4,
          y: y + (Math.random() - 0.5) * 4,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 0.35,
          r: 1.05 + Math.random() * 1.35,
          life: 1,
          decay: 0.028 + Math.random() * 0.02,
          color: colorPool[(Math.random() * colorPool.length) | 0],
        });
      }
      if (typingSparks.length > 64) {
        typingSparks.splice(0, typingSparks.length - 64);
      }
      if (sparkRafId === null && !document.hidden) {
        sparkRafId = window.requestAnimationFrame(renderSparkFrame);
      }
    };

    /**
     * 清理所有输入框上挂载的 data-cosmic-* 瞬时状态与计时器，确保热重注/切主题零残留。
     * @returns {void}
     */
    const clearAllComposerStates = () => {
      for (const [card, state] of composerStateMap.entries()) {
        if (state.typingTimer) {
          window.clearTimeout(state.typingTimer);
        }
        if (state.kickTimer) {
          window.clearTimeout(state.kickTimer);
        }
        if (state.pendingKeyRaf) {
          window.cancelAnimationFrame(state.pendingKeyRaf);
        }
        card.removeAttribute("data-cosmic-typing");
        card.removeAttribute("data-cosmic-key-kick");
      }
      composerStateMap.clear();

      for (const [card, timerId] of completionTimers.entries()) {
        window.clearTimeout(timerId);
        card.removeAttribute("data-cosmic-completed");
      }
      completionTimers.clear();

      const lingering = document.querySelectorAll("[data-cosmic-typing], [data-cosmic-key-kick], [data-cosmic-completed]");
      for (const el of lingering) {
        el.removeAttribute("data-cosmic-typing");
        el.removeAttribute("data-cosmic-key-kick");
        el.removeAttribute("data-cosmic-completed");
      }
    };

    /**
     * 解析事件源所属的可编辑输入控件及其外层输入框卡片。
     * @param {EventTarget | null} target DOM 事件目标。
     * @returns {{ editableEl: HTMLElement, composerEl: HTMLElement } | null} 匹配对；非输入框事件返回 null。
     */
    const resolveComposerTarget = (target) => {
      if (!target) {
        return null;
      }
      const el =
        target instanceof Element
          ? target
          : target instanceof Node
            ? target.parentElement
            : null;
      if (!el) {
        return null;
      }
      const composerEl = el.closest(COMPOSER_SELECTOR);
      if (!composerEl || !(composerEl instanceof HTMLElement)) {
        return null;
      }
      const editableEl = el.closest(EDITABLE_SELECTOR);
      if (!editableEl || !(editableEl instanceof HTMLElement) || !composerEl.contains(editableEl)) {
        return null;
      }
      return { editableEl, composerEl };
    };

    /**
     * 触发输入框打字充能属性与光标微光星尘火花（带 40ms 去重防同一次击键双倍触发）。
     * @param {HTMLElement} editableEl 当前输入控件。
     * @param {HTMLElement} composerEl 所属输入框卡片。
     * @returns {void}
     */
    const triggerComposerTyping = (editableEl, composerEl) => {
      if (disposed || !isThemeBackgroundActive() || !composerConfig.enabled) {
        return;
      }
      let entry = composerStateMap.get(composerEl);
      if (!entry) {
        entry = { typingTimer: null, kickTimer: null, pendingKeyRaf: null, lastEventTs: 0, lastSparkTs: 0 };
        composerStateMap.set(composerEl, entry);
      }

      const now = performance.now();
      entry.lastEventTs = now;

      if (composerConfig.typingEffect) {
        composerEl.setAttribute("data-cosmic-typing", "true");
        composerEl.setAttribute("data-cosmic-key-kick", "true");

        if (entry.kickTimer) {
          window.clearTimeout(entry.kickTimer);
        }
        entry.kickTimer = window.setTimeout(() => {
          entry.kickTimer = null;
          composerEl.removeAttribute("data-cosmic-key-kick");
        }, 120);

        if (entry.typingTimer) {
          window.clearTimeout(entry.typingTimer);
        }
        entry.typingTimer = window.setTimeout(() => {
          entry.typingTimer = null;
          composerEl.removeAttribute("data-cosmic-typing");
          composerEl.removeAttribute("data-cosmic-key-kick");
        }, 680);
      }

      if (composerConfig.typingSparks && now - entry.lastSparkTs >= 40) {
        entry.lastSparkTs = now;
        const caretPos = measureCaretViewportPos(editableEl, composerEl);
        if (caretPos) {
          spawnTypingSparks(caretPos.x, caretPos.y, composerEl);
        }
      }
    };

    /**
     * 捕获 input / compositionupdate 事件，以最新光标位置驱动打字动效与星尘火花。
     * @param {Event} e 原生输入或组合输入事件。
     * @returns {void}
     */
    const onComposerInput = (e) => {
      if (disposed || !isThemeBackgroundActive() || !composerConfig.enabled) {
        return;
      }
      if (!composerConfig.typingEffect && !composerConfig.typingSparks) {
        return;
      }
      const resolved = resolveComposerTarget(e.target);
      if (!resolved) {
        return;
      }
      triggerComposerTyping(resolved.editableEl, resolved.composerEl);
    };

    /**
     * 捕获 keydown 兜底：过滤纯修饰键/快捷键/导航键，若下一帧未收到 input 事件则补发打字反馈。
     * @param {KeyboardEvent} e 原生键盘按下事件。
     * @returns {void}
     */
    const onComposerKeyDown = (e) => {
      if (disposed || !isThemeBackgroundActive() || !composerConfig.enabled) {
        return;
      }
      if (!composerConfig.typingEffect && !composerConfig.typingSparks) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) {
        return;
      }
      const key = e.key || "";
      const isEditingKey = key.length === 1 || key === "Backspace" || key === "Delete";
      if (!isEditingKey) {
        return;
      }
      const resolved = resolveComposerTarget(e.target);
      if (!resolved) {
        return;
      }
      const { editableEl, composerEl } = resolved;
      let entry = composerStateMap.get(composerEl);
      if (!entry) {
        entry = { typingTimer: null, kickTimer: null, pendingKeyRaf: null, lastEventTs: 0, lastSparkTs: 0 };
        composerStateMap.set(composerEl, entry);
      }
      const keyTs = performance.now();
      if (entry.pendingKeyRaf) {
        window.cancelAnimationFrame(entry.pendingKeyRaf);
      }
      // 延迟一帧检查：若本次击键已触发 input 事件则不重复触发，否则兜底补发
      entry.pendingKeyRaf = window.requestAnimationFrame(() => {
        entry.pendingKeyRaf = null;
        if (!disposed && entry.lastEventTs < keyTs) {
          triggerComposerTyping(editableEl, composerEl);
        }
      });
    };

    /**
     * 当某个对话根容器从思考态跳变为完成态时，为其内部输入框触发 0.85s 翡翠收束微闪。
     * @param {Element} chatRoot 对话根容器 [data-native-chat-root]。
     * @returns {void}
     */
    const triggerCompletionPulse = (chatRoot) => {
      if (disposed || !isThemeBackgroundActive() || !composerConfig.enabled || !composerConfig.completionPulse) {
        return;
      }
      const cards = chatRoot.querySelectorAll(".native-chat-composer-card");
      for (const card of cards) {
        if (!(card instanceof HTMLElement)) {
          continue;
        }
        const prevTimer = completionTimers.get(card);
        if (prevTimer) {
          window.clearTimeout(prevTimer);
        }
        card.removeAttribute("data-cosmic-completed");
        // 强制重排以保证连续完成时动画完整重播
        void card.offsetWidth;
        card.setAttribute("data-cosmic-completed", "true");

        const timerId = window.setTimeout(() => {
          completionTimers.delete(card);
          card.removeAttribute("data-cosmic-completed");
        }, 900);
        completionTimers.set(card, timerId);
      }
    };

    /**
     * 将交互 Canvas 精确插入到 .theme-background-video 之后、#root 之前。
     * 保证绘制在星空视频之上、全部 UI 文字与菜单之下，且 pointer-events: none 绝不拦截交互。
     * @returns {void}
     */
    const ensureCanvasMounted = () => {
      if (!document.body || !isThemeBackgroundActive() || !hasCanvasEffects()) {
        if (canvasEl && canvasEl.parentNode) {
          canvasEl.remove();
        }
        canvasEl = null;
        ctx = null;
        return;
      }

      if (!canvasEl) {
        const stale = document.getElementById(CANVAS_ID);
        if (stale) {
          stale.remove();
        }
        canvasEl = document.createElement("canvas");
        canvasEl.id = CANVAS_ID;
        canvasEl.setAttribute("aria-hidden", "true");
        canvasEl.style.cssText =
          "position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:-1;display:block;";
        ctx = canvasEl.getContext("2d");
        resizeCanvas();
      }

      const videoLayer = document.querySelector(".theme-background-video");
      const rootNode = document.getElementById("root");
      if (videoLayer && videoLayer.parentNode === document.body) {
        if (videoLayer.nextSibling !== canvasEl) {
          videoLayer.after(canvasEl);
        }
      } else if (rootNode && rootNode.parentNode === document.body) {
        if (canvasEl.nextSibling !== rootNode) {
          document.body.insertBefore(canvasEl, rootNode);
        }
      } else if (canvasEl.parentNode !== document.body) {
        document.body.prepend(canvasEl);
      }
    };

    /**
     * 生成彗星尾迹星尘粒子。
     * @param {number} x 光标 X 坐标。
     * @param {number} y 光标 Y 坐标。
     * @param {number} dx 本次水平位移。
     * @param {number} dy 本次垂直位移。
     * @returns {void}
     */
    const spawnCometDust = (x, y, dx, dy) => {
      const dist = Math.hypot(dx, dy);
      const count = Math.min(4, Math.max(1, Math.round((dist / 14) * fxConfig.intensity)));
      const paletteList = [palette.ring, palette.nebula, palette.emerald, palette.core];
      for (let i = 0; i < count; i++) {
        if (particles.length >= 140) {
          particles.shift();
        }
        const frac = count > 1 ? i / count : 0.5;
        const spread = (Math.random() - 0.5) * 1.1;
        particles.push({
          x: x - dx * frac + (Math.random() - 0.5) * 4,
          y: y - dy * frac + (Math.random() - 0.5) * 4,
          vx: -dx * 0.035 + spread,
          vy: -dy * 0.035 - 0.25 + (Math.random() - 0.5) * 0.8,
          radius: (1.2 + Math.random() * 1.9) * Math.min(1.4, 0.75 + fxConfig.intensity * 0.35),
          life: 1,
          decay: 0.018 + Math.random() * 0.016,
          color: paletteList[(Math.random() * paletteList.length) | 0],
        });
      }
    };

    /**
     * 生成点击引力透镜冲击波涟漪与少量放射星屑。
     * @param {number} x 点击 X 坐标。
     * @param {number} y 点击 Y 坐标。
     * @returns {void}
     */
    const spawnGravityRipple = (x, y) => {
      if (ripples.length >= 16) {
        ripples.shift();
      }
      ripples.push({
        x,
        y,
        bornAt: performance.now(),
        durationMs: 920,
        maxRadius: (135 + 35 * fxConfig.intensity),
      });

      // 若彗星粒子未关闭，附带一圈微弱爆发星尘增强引力反馈
      const sparkCount = Math.round(7 * fxConfig.intensity);
      const colors = [palette.ring, palette.core, palette.nebula];
      for (let i = 0; i < sparkCount; i++) {
        if (particles.length >= 140) {
          particles.shift();
        }
        const angle = (Math.PI * 2 * i) / Math.max(1, sparkCount) + (Math.random() - 0.5) * 0.3;
        const speed = 1.2 + Math.random() * 1.8;
        particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          radius: 1.4 + Math.random() * 1.2,
          life: 1,
          decay: 0.025 + Math.random() * 0.015,
          color: colors[i % colors.length],
        });
      }
    };

    /**
     * 渲染单帧全窗鼠标交互画布并推进背景视频微视差阻尼。
     * @param {number} now performance.now() 时间戳。
     * @returns {void}
     */
    const renderFrame = (now) => {
      rafId = null;
      if (disposed || !isThemeBackgroundActive() || !fxConfig.enabled || document.hidden) {
        return;
      }

      const intensity = fxConfig.intensity;
      let needsNextFrame = false;

      // 1. 推进背景视频微视差（位移严格限制在 ±14px，配合 scale(1.04) 杜绝露黑边）
      if (fxConfig.parallax) {
        const diffX = parallaxState.targetX - parallaxState.currentX;
        const diffY = parallaxState.targetY - parallaxState.currentY;
        if (Math.abs(diffX) > 0.04 || Math.abs(diffY) > 0.04) {
          parallaxState.currentX += diffX * 0.085;
          parallaxState.currentY += diffY * 0.085;
          needsNextFrame = true;
        } else {
          parallaxState.currentX = parallaxState.targetX;
          parallaxState.currentY = parallaxState.targetY;
        }
        const transformCss =
          "scale(1.04) translate3d(" +
          parallaxState.currentX.toFixed(2) +
          "px, " +
          parallaxState.currentY.toFixed(2) +
          "px, 0)";
        for (const video of managedVideos.keys()) {
          video.style.willChange = "transform";
          video.style.transform = transformCss;
        }
      }

      // 2. 绘制 Canvas 交互层（星座连线、彗星尾迹、点击引力波）
      if (ctx && canvasEl) {
        ctx.clearRect(0, 0, viewportWidth, viewportHeight);
        const alphaBoost = Math.min(1.5, 0.55 + intensity * 0.45);
        const starColors = [palette.ring, palette.nebula, palette.emerald];

        // 2a. 星座连线：漂浮微光星点 + 光标引力半径内自动连网
        if (fxConfig.constellation) {
          const connectRadius = 155 + 25 * intensity;
          const connectSq = connectRadius * connectRadius;
          const nearStars = [];

          for (let i = 0; i < stars.length; i++) {
            const s = stars[i];
            s.nx = (s.nx + s.vx + 1) % 1;
            s.ny = (s.ny + s.vy + 1) % 1;
            const sx = s.nx * viewportWidth;
            const sy = s.ny * viewportHeight;
            const twinkle = 0.55 + 0.45 * Math.sin(now * 0.0018 + s.phase);
            const starRgb = starColors[s.tintIdx];

            ctx.beginPath();
            ctx.arc(sx, sy, s.radius, 0, Math.PI * 2);
            ctx.fillStyle = rgbaStr(starRgb, (palette.isLight ? 0.34 : 0.48) * twinkle * alphaBoost);
            ctx.fill();

            if (pointer.inside) {
              const dx = sx - pointer.x;
              const dy = sy - pointer.y;
              const distSq = dx * dx + dy * dy;
              if (distSq < connectSq) {
                const dist = Math.sqrt(distSq);
                const strength = (1 - dist / connectRadius) * (1 - dist / connectRadius);
                nearStars.push({ x: sx, y: sy, strength, rgb: starRgb });

                // 星点到光标的细光线
                ctx.beginPath();
                ctx.moveTo(sx, sy);
                ctx.lineTo(pointer.x, pointer.y);
                ctx.strokeStyle = rgbaStr(palette.ring, strength * (palette.isLight ? 0.38 : 0.52) * alphaBoost);
                ctx.lineWidth = 0.9;
                ctx.stroke();
              }
            }
          }

          // 光标邻域内星点互连成星座网
          const pairMaxDist = 128;
          const pairMaxSq = pairMaxDist * pairMaxDist;
          for (let i = 0; i < nearStars.length; i++) {
            for (let j = i + 1; j < nearStars.length; j++) {
              const dx = nearStars[i].x - nearStars[j].x;
              const dy = nearStars[i].y - nearStars[j].y;
              const dSq = dx * dx + dy * dy;
              if (dSq < pairMaxSq) {
                const pStrength = (1 - Math.sqrt(dSq) / pairMaxDist) * Math.min(nearStars[i].strength, nearStars[j].strength);
                ctx.beginPath();
                ctx.moveTo(nearStars[i].x, nearStars[i].y);
                ctx.lineTo(nearStars[j].x, nearStars[j].y);
                ctx.strokeStyle = rgbaStr(palette.nebula, pStrength * (palette.isLight ? 0.34 : 0.46) * alphaBoost);
                ctx.lineWidth = 0.75;
                ctx.stroke();
              }
            }
          }
        }

        // 2b. 彗星核心流光尾迹
        if (fxConfig.cometTrail) {
          for (let i = trailPoints.length - 1; i >= 0; i--) {
            if (now - trailPoints[i].t > 260) {
              trailPoints.splice(i, 1);
            }
          }
          if (trailPoints.length >= 2) {
            for (let i = 1; i < trailPoints.length; i++) {
              const prev = trailPoints[i - 1];
              const curr = trailPoints[i];
              const frac = i / trailPoints.length;
              const ageAlpha = Math.max(0, 1 - (now - curr.t) / 260);
              ctx.beginPath();
              ctx.moveTo(prev.x, prev.y);
              ctx.lineTo(curr.x, curr.y);
              ctx.strokeStyle = rgbaStr(palette.ring, frac * ageAlpha * 0.58 * alphaBoost);
              ctx.lineWidth = Math.max(0.7, frac * 3.0 * Math.min(1.4, intensity));
              ctx.lineCap = "round";
              ctx.stroke();
            }
            needsNextFrame = true;
          }
        }

        // 2c. 彗星与涟漪星尘粒子推进
        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i];
          p.x += p.vx;
          p.y += p.vy;
          p.vx *= 0.965;
          p.vy *= 0.965;
          p.life -= p.decay;
          if (p.life <= 0) {
            particles.splice(i, 1);
            continue;
          }
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.5, p.radius * p.life), 0, Math.PI * 2);
          ctx.fillStyle = rgbaStr(p.color, p.life * 0.78 * alphaBoost);
          ctx.fill();
          needsNextFrame = true;
        }

        // 2d. 点击引力透镜涟漪（主光子环 + 延迟谐波副环）
        if (fxConfig.gravityRipple) {
          for (let i = ripples.length - 1; i >= 0; i--) {
            const rp = ripples[i];
            const progress = (now - rp.bornAt) / rp.durationMs;
            if (progress >= 1) {
              ripples.splice(i, 1);
              continue;
            }
            const eased = 1 - Math.pow(1 - progress, 3);
            const radius = 6 + rp.maxRadius * eased;
            const alpha = (1 - progress) * (1 - progress) * 0.72 * alphaBoost;

            ctx.beginPath();
            ctx.arc(rp.x, rp.y, radius, 0, Math.PI * 2);
            ctx.strokeStyle = rgbaStr(palette.ring, alpha);
            ctx.lineWidth = Math.max(0.6, 2.2 * (1 - progress));
            ctx.stroke();

            if (progress > 0.14) {
              const subProg = Math.min(1, (progress - 0.14) / 0.86);
              const subEased = 1 - Math.pow(1 - subProg, 3);
              ctx.beginPath();
              ctx.arc(rp.x, rp.y, 4 + rp.maxRadius * 0.68 * subEased, 0, Math.PI * 2);
              ctx.strokeStyle = rgbaStr(palette.nebula, (1 - subProg) * 0.52 * alphaBoost);
              ctx.lineWidth = Math.max(0.5, 1.4 * (1 - subProg));
              ctx.stroke();
            }
            needsNextFrame = true;
          }
        }
      }

      // 空闲 3.5 秒且所有尾迹/涟漪/视差均静止后自动停帧省 CPU，光标再动时瞬时唤醒
      const idleElapsed = now - pointer.lastActivityTs;
      if (needsNextFrame || (fxConfig.constellation && idleElapsed < 3500)) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    /**
     * 唤醒动画循环（若尚未在跑则注册下一帧 RAF）。
     * @returns {void}
     */
    const scheduleFrame = () => {
      if (disposed || rafId !== null || !isThemeBackgroundActive() || !fxConfig.enabled || document.hidden) {
        return;
      }
      rafId = window.requestAnimationFrame(renderFrame);
    };

    /**
     * 被动监听全局光标移动：更新视差目标、记录彗星轨迹并触发星尘生成。
     * @param {PointerEvent} e 原生指针移动事件。
     * @returns {void}
     */
    const onPointerMove = (e) => {
      if (disposed || !isThemeBackgroundActive() || !fxConfig.enabled) {
        return;
      }
      const x = e.clientX;
      const y = e.clientY;
      const dx = pointer.inside ? x - pointer.lastX : 0;
      const dy = pointer.inside ? y - pointer.lastY : 0;

      pointer.x = x;
      pointer.y = y;
      pointer.lastX = x;
      pointer.lastY = y;
      pointer.inside = true;
      pointer.lastActivityTs = performance.now();

      if (fxConfig.cometTrail) {
        trailPoints.push({ x, y, t: pointer.lastActivityTs });
        if (trailPoints.length > 16) {
          trailPoints.shift();
        }
        if (Math.hypot(dx, dy) >= 2.5) {
          spawnCometDust(x, y, dx, dy);
        }
      }

      if (fxConfig.parallax) {
        const maxShift = Math.min(14, 10 * fxConfig.intensity);
        const nx = (x / viewportWidth - 0.5) * 2;
        const ny = (y / viewportHeight - 0.5) * 2;
        parallaxState.targetX = Math.max(-14, Math.min(14, -nx * maxShift));
        parallaxState.targetY = Math.max(-14, Math.min(14, -ny * maxShift));
      }

      scheduleFrame();
    };

    /**
     * 被动监听全局点击：触发引力透镜冲击波涟漪。
     * @param {PointerEvent} e 原生指针按下事件。
     * @returns {void}
     */
    const onPointerDown = (e) => {
      if (disposed || !isThemeBackgroundActive() || !fxConfig.enabled) {
        return;
      }
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.inside = true;
      pointer.lastActivityTs = performance.now();
      if (fxConfig.gravityRipple) {
        spawnGravityRipple(e.clientX, e.clientY);
        scheduleFrame();
      }
    };

    /**
     * 光标离开窗口时柔和回正微视差并断开光标星座牵引。
     * @returns {void}
     */
    const onPointerLeave = () => {
      pointer.inside = false;
      parallaxState.targetX = 0;
      parallaxState.targetY = 0;
      if (fxConfig.parallax) {
        scheduleFrame();
      }
    };

    /**
     * 窗口尺寸变化时同步画布尺寸并重绘。
     * @returns {void}
     */
    const onResize = () => {
      resizeCanvas();
      pointer.lastActivityTs = performance.now();
      scheduleFrame();
    };

    /**
     * 页面可见性变化时按 backgroundAnimationMode 控制背景视频与交互画布。
     * @returns {void}
     */
    const onVisibilityChange = () => {
      if (disposed) {
        return;
      }
      if (animMode === "visible") {
        for (const [video, rec] of managedVideos.entries()) {
          if (document.hidden) {
            if (nativeVideoPause) {
              nativeVideoPause.call(video);
            }
          } else if (isThemeBackgroundActive()) {
            safePlayVideo(video, rec);
          }
        }
      } else if (animMode === "always" && isThemeBackgroundActive()) {
        for (const [video, rec] of managedVideos.entries()) {
          if (video.paused) {
            safePlayVideo(video, rec);
          }
        }
      }

      if (document.hidden) {
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
        if (sparkRafId !== null) {
          window.cancelAnimationFrame(sparkRafId);
          sparkRafId = null;
        }
      } else {
        if (isThemeBackgroundActive() && fxConfig.enabled) {
          pointer.lastActivityTs = performance.now();
          scheduleFrame();
        }
        if (isThemeBackgroundActive() && typingSparks.length > 0 && sparkRafId === null) {
          sparkRafId = window.requestAnimationFrame(renderSparkFrame);
        }
      }
    };

    /**
     * 同步整体激活态（响应主题切换、背景视频重建或初次加载）。
     * @returns {void}
     */
    const syncAll = () => {
      if (disposed) {
        return;
      }
      syncThemePalette();
      syncBackgroundVideos();
      ensureCanvasMounted();
      ensureSparkCanvasMounted();
      if (!isThemeBackgroundActive()) {
        clearAllComposerStates();
      }
      if (isThemeBackgroundActive() && fxConfig.enabled) {
        pointer.lastActivityTs = performance.now();
        scheduleFrame();
      } else if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    /**
     * 彻底卸载当前运行时实例，释放全部事件监听、RAF、Observer、Canvas、输入框状态与视频方法覆写。
     * @returns {void}
     */
    const dispose = () => {
      if (disposed) {
        return;
      }
      disposed = true;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (sparkRafId !== null) {
        window.cancelAnimationFrame(sparkRafId);
        sparkRafId = null;
      }
      if (rootObserver) {
        rootObserver.disconnect();
        rootObserver = null;
      }
      if (bodyObserver) {
        bodyObserver.disconnect();
        bodyObserver = null;
      }
      if (chatWorkingObserver) {
        chatWorkingObserver.disconnect();
        chatWorkingObserver = null;
      }
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerleave", onPointerLeave);
      document.removeEventListener("mouseleave", onPointerLeave);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      document.removeEventListener("input", onComposerInput, true);
      document.removeEventListener("compositionupdate", onComposerInput, true);
      document.removeEventListener("keydown", onComposerKeyDown, true);

      clearAllComposerStates();

      for (const video of Array.from(managedVideos.keys())) {
        unbindVideo(video);
      }
      if (canvasEl && canvasEl.parentNode) {
        canvasEl.remove();
      }
      if (sparkCanvasEl && sparkCanvasEl.parentNode) {
        sparkCanvasEl.remove();
      }
      canvasEl = null;
      ctx = null;
      sparkCanvasEl = null;
      sparkCtx = null;
      particles.length = 0;
      ripples.length = 0;
      trailPoints.length = 0;
      typingSparks.length = 0;

      if (window[GLOBAL_KEY] === runtimeController) {
        delete window[GLOBAL_KEY];
      }
    };

    /**
     * 返回当前运行时只读诊断快照，供启动器校验与端到端单测使用。
     * @returns {Record<string, unknown>} 运行时状态对象。
     */
    const getState = () => {
      const videos = Array.from(managedVideos.keys());
      return {
        disposed,
        themeBackgroundActive: isThemeBackgroundActive(),
        backgroundAnimationMode: animMode,
        mouseEffects: { ...fxConfig },
        composerStyle: { ...composerConfig },
        canvasMounted: Boolean(canvasEl && canvasEl.isConnected),
        canvasZIndex: canvasEl ? canvasEl.style.zIndex : null,
        sparkCanvasMounted: Boolean(sparkCanvasEl && sparkCanvasEl.isConnected),
        sparkCanvasZIndex: sparkCanvasEl ? sparkCanvasEl.style.zIndex : null,
        managedVideoCount: videos.length,
        anyVideoPlaying: videos.some((v) => !v.paused),
        particleCount: particles.length,
        rippleCount: ripples.length,
        starCount: stars.length,
        typingSparkCount: typingSparks.length,
        activeTypingComposers: document.querySelectorAll('[data-cosmic-typing="true"]').length,
        activeCompletedComposers: document.querySelectorAll('[data-cosmic-completed="true"]').length,
        parallax: { ...parallaxState },
      };
    };

    const runtimeController = {
      version: 2,
      config: CONFIG,
      dispose,
      getState,
      syncAll,
    };

    const startRuntime = () => {
      if (disposed) {
        return;
      }
      if (fxConfig.constellation) {
        initConstellationStars();
      }

      // 所有交互监听均声明 passive: true，确保零阻塞主线程滚动与输入
      window.addEventListener("pointermove", onPointerMove, { passive: true });
      window.addEventListener("pointerdown", onPointerDown, { passive: true });
      window.addEventListener("pointerleave", onPointerLeave, { passive: true });
      document.addEventListener("mouseleave", onPointerLeave, { passive: true });
      window.addEventListener("resize", onResize, { passive: true });
      document.addEventListener("visibilitychange", onVisibilityChange, { passive: true });

      // 捕获阶段被动监听输入，同时兼容 ProseMirror 富文本编辑器与原生 textarea
      if (composerConfig.enabled && (composerConfig.typingEffect || composerConfig.typingSparks)) {
        document.addEventListener("input", onComposerInput, { capture: true, passive: true });
        document.addEventListener("compositionupdate", onComposerInput, { capture: true, passive: true });
        document.addEventListener("keydown", onComposerKeyDown, { capture: true, passive: true });
      }

      // 监听主题切换与背景视频节点动态重建
      rootObserver = new MutationObserver(() => syncAll());
      rootObserver.observe(rootEl, {
        attributes: true,
        attributeFilter: ["data-theme-background", "class", "style"],
      });

      if (document.body) {
        bodyObserver = new MutationObserver(() => {
          syncBackgroundVideos();
          ensureCanvasMounted();
          ensureSparkCanvasMounted();
        });
        bodyObserver.observe(document.body, { childList: true });

        // 精准监听 [data-native-chat-root] 的思考态属性：仅在 "true" -> "false" 时触发翡翠收束微闪
        if (composerConfig.enabled && composerConfig.completionPulse) {
          chatWorkingObserver = new MutationObserver((mutations) => {
            for (const m of mutations) {
              if (
                m.type === "attributes" &&
                m.target instanceof Element &&
                m.target.hasAttribute("data-native-chat-root") &&
                m.oldValue === "true" &&
                m.target.getAttribute("data-native-chat-working") === "false"
              ) {
                triggerCompletionPulse(m.target);
              }
            }
          });
          chatWorkingObserver.observe(document.body, {
            subtree: true,
            attributes: true,
            attributeFilter: ["data-native-chat-working"],
            attributeOldValue: true,
          });
        }
      }

      syncAll();
    };

    window[GLOBAL_KEY] = runtimeController;
    if (document.body) {
      startRuntime();
    } else {
      document.addEventListener("DOMContentLoaded", startRuntime, { once: true });
    }

    return runtimeController.getState();
  })()`;
}
