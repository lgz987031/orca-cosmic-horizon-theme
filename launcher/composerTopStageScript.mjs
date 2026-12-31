//
//  composerTopStageScript.mjs
//  orca-cosmic-horizon-theme
//
//  Created by lgz987031 on 2026/12/31.
//

/** 输入框上沿独立动态舞台 DOM 固定 ID（挂在 document.body，绝不侵入 React 输入框子树）。 */
export const COSMIC_COMPOSER_STAGE_ID = "orca-cosmic-composer-stage";

/**
 * 生成运行在 Orca 渲染进程内的输入框上沿动态舞台子模块源码（工厂函数 `createComposerTopStage(deps)`）。
 * 完整支持 3 种活动模式（`pet` / `comet` / `waveform`）与 `none` 关闭态，全部联动空闲 / 打字 / AI 思考 / 答完四态：
 * 1) `pet`：零硬编码调用 `window.api.ui.get()` / `window.api.pet.read(id, fileName, kind)` / `onStateChanged` 动态加载用户当前宠物（如 9 动作精灵图），并附内置星际小精灵兜底；
 * 2) `comet`：28px 星际彗星光球轨道（空闲单星往返、打字向光标脉冲、思考双星雷达扫描、答完翡翠光环汇聚）；
 * 3) `waveform`：24px 星尘声波光带（空闲深空微澜、打字按光标位置激起波峰、思考双频潮汐光浪、答完翡翠涟漪收束）。
 * @returns {string} 可内嵌到运行时脚本中的 `createComposerTopStage` 函数源码。
 */
export function buildComposerTopStageHelperSource() {
  return `
    /**
     * 创建输入框上沿独立动态舞台控制器。
     * @param {Record<string, unknown>} deps 主运行时注入的配置、色板与联动回调依赖。
     * @returns {{ sync: () => void, notifyTyping: (composerEl: HTMLElement, caretViewportX: number | null) => void, notifyCompletion: (chatRoot: Element) => void, getState: () => Record<string, unknown>, dispose: () => void }} 舞台生命周期控制器。
     */
    const createComposerTopStage = (deps) => {
      const STAGE_ID = deps.stageId;
      const widgetCfg = deps.widgetConfig;
      const thinkingTheme = deps.thinkingTheme || "deepspace";
      const thinkingPalettes = deps.thinkingPalettes;
      const composerSelector = deps.composerSelector;
      const isThemeBackgroundActive = deps.isThemeBackgroundActive;
      const getPalette = deps.getPalette;
      const rgbaStr = deps.rgbaStr;
      const spawnCelebrationSparks = deps.spawnCelebrationSparks;
      const getEffectiveDpr =
        typeof deps.getEffectiveDpr === "function"
          ? deps.getEffectiveDpr
          : () => Math.min(2, window.devicePixelRatio || 1);
      const onCycleMode = typeof deps.onCycleMode === "function" ? deps.onCycleMode : null;
      const initialBubbleText = typeof deps.initialBubbleText === "string" ? deps.initialBubbleText : null;
      const mode = widgetCfg.mode;
      const MODE_CYCLE_ORDER = ["pet", "comet", "waveform"];
      const MODE_DISPLAY_LABELS = {
        pet: "✦ 宠物巡游",
        comet: "✦ 星际彗星",
        waveform: "✦ 星尘声波",
      };
      const CLICK_SPARK_BUBBLES = ["✨", "🎵", "💜", "⭐"];

      // mode="none" 时确保释放隐藏原生宠物标记，零 DOM、零订阅、零 RAF
      if (mode === "none") {
        document.documentElement.removeAttribute("data-cosmic-hide-native-pet");
        const staleStage = document.getElementById(STAGE_ID);
        if (staleStage) {
          staleStage.remove();
        }
        return {
          sync: () => {},
          notifyTyping: () => {},
          notifyCompletion: () => {},
          getState: () => ({
            mode: "none",
            mounted: false,
            visible: false,
            petLoaded: false,
            petSource: "none",
            petLabel: null,
            currentAnim: null,
            isThinking: false,
            isTyping: false,
            statusBubbleText: null,
            nativePetHidden: false,
            effectiveDpr: getEffectiveDpr(),
          }),
          dispose: () => {
            document.documentElement.removeAttribute("data-cosmic-hide-native-pet");
          },
        };
      }

      let stageDisposed = false;
      let stageRafId = null;
      let stageEl = null;
      let stageVisible = false;
      let stageWidth = 0;
      let stageLeft = 0;
      let stageTop = 0;
      let stageHeight = mode === "pet" ? widgetCfg.size : mode === "comet" ? 28 : 24;
      let lastFrameTs = 0;
      let activeComposerEl = null;
      let isThinking = false;
      let prevIsThinking = false;
      let typingUntil = 0;
      let cheerUntil = 0;
      let lastCaretStageX = null;

      // 状态微泡与模式切换彩蛋命中区
      let statusBubbleEl = null;
      let statusBubbleTimer = null;
      let currentBubbleText = null;
      let cycleHitboxEl = null;
      let clickBubbleIdx = 0;

      // Pet 模式专属状态
      let petHitboxEl = null;
      let petCanvasEl = null;
      let petCtx = null;
      let petWidth = Math.round(widgetCfg.size * 0.92);
      let petHeight = widgetCfg.size;
      let petX = 24;
      let petDir = 1;
      let petCurrentAnim = "idle";
      let petFrameIndex = 0;
      let petFrameElapsedMs = 0;
      let petPatrolMode = "walk"; // "walk" | "pause"
      let petPatrolUntil = 0;
      let petInteractAnim = null;
      let petInteractUntil = 0;
      let petHoverCooldownUntil = 0;
      let petSource = "fallback"; // "custom" | "fallback"
      let petLabel = null;
      let petSpriteMeta = null;
      let petImage = null;
      let petBlobUrl = null;
      let petLoadSeq = 0;
      let activePetKey = "";
      let unsubUiState = null;

      // Comet / Waveform 模式共用顶沿画布与状态
      let railCanvasEl = null;
      let railCtx = null;
      let cometX = 0.25;
      let cometDir = 1;
      const cometTrail = [];
      const cometPulses = [];
      const waveEnergies = new Float32Array(48);

      /**
       * 获取当前生效的思考态 RGB 色板。
       * @returns {Array<[number, number, number]>} RGB 色板数组。
       */
      const getThinkingColors = () => thinkingPalettes[thinkingTheme] || thinkingPalettes.deepspace;

      /**
       * 检查页面是否处于全屏设置或看板/仪表板抽屉展开态（此时自动隐藏顶沿舞台）。
       * @returns {boolean} 是否应抑制舞台显示。
       */
      const isOccludedByOverlayOrSettings = () => {
        if (document.querySelector('[data-workspace-board-sheet][data-state="open"], [data-agent-dashboard-sheet][data-state="open"]')) {
          return true;
        }
        const settingsShell = document.querySelector("[data-workspace-shell-content][data-shell-card-settings]");
        if (settingsShell) {
          const sr = settingsShell.getBoundingClientRect();
          if (sr.width > 0 && sr.height > 0 && getComputedStyle(settingsShell).display !== "none") {
            return true;
          }
        }
        return false;
      };

      /**
       * 检测元素是否在视口内真实可见。
       * @param {Element | null} el 待检测元素。
       * @returns {DOMRect | null} 可见时返回其 BoundingClientRect，否则返回 null。
       */
      const getVisibleRect = (el) => {
        if (!el || !(el instanceof HTMLElement) || !el.isConnected) {
          return null;
        }
        if (el.hidden || el.closest("[hidden], [inert]")) {
          return null;
        }
        const cs = getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden" || Number.parseFloat(cs.opacity) <= 0.05) {
          return null;
        }
        const rect = el.getBoundingClientRect();
        if (rect.width < 120 || rect.height < 20) {
          return null;
        }
        if (rect.bottom < 0 || rect.top > window.innerHeight || rect.right < 0 || rect.left > window.innerWidth) {
          return null;
        }
        return rect;
      };

      /**
       * 查找当前活跃可见的主输入框，并自动避让其正上方可见的附件/排队托盘（[data-native-chat-composer-tray-frame]）。
       * @returns {{ composerEl: HTMLElement, left: number, top: number, width: number, isWorking: boolean } | null} 锚定几何与思考态信息。
       */
      const resolveAnchorRect = () => {
        if (!isThemeBackgroundActive() || isOccludedByOverlayOrSettings()) {
          return null;
        }
        const candidates = Array.from(document.querySelectorAll(composerSelector));
        let chosen = null;
        let chosenRect = null;
        let chosenScore = -1;
        const activeEl = document.activeElement;

        for (const el of candidates) {
          const rect = getVisibleRect(el);
          if (!rect) {
            continue;
          }
          // 优先选择当前拥有焦点的输入框，其次优先原生主聊框与可见面积最大的框
          let score = rect.width * rect.height;
          if (el.classList.contains("native-chat-composer-card")) {
            score += 500000;
          }
          if (activeEl && el.contains(activeEl)) {
            score += 2000000;
          }
          if (score > chosenScore) {
            chosenScore = score;
            chosen = el;
            chosenRect = rect;
          }
        }

        if (!chosen || !chosenRect) {
          return null;
        }

        // 若输入框正上方存在可见的附件/排队托盘，舞台贴合到托盘顶沿之上，绝不遮挡托盘按钮与文本
        let anchorTop = chosenRect.top;
        const scopeContainer = chosen.closest("[data-native-chat-dock], [data-native-chat-root], [data-start-page]") || chosen.parentElement;
        if (scopeContainer) {
          const trays = scopeContainer.querySelectorAll("[data-native-chat-composer-tray-frame]");
          for (const tray of trays) {
            if (!(tray instanceof HTMLElement) || tray.hidden || tray.closest("[hidden], [inert]")) {
              continue;
            }
            const tcs = getComputedStyle(tray);
            if (tcs.display === "none" || tcs.visibility === "hidden" || Number.parseFloat(tcs.opacity) <= 0.05) {
              continue;
            }
            const trayRect = tray.getBoundingClientRect();
            const horizontalOverlap = trayRect.right > chosenRect.left + 10 && trayRect.left < chosenRect.right - 10;
            if (
              horizontalOverlap &&
              trayRect.width > 40 &&
              trayRect.height > 4 &&
              trayRect.bottom <= chosenRect.top + 18 &&
              trayRect.top >= 0
            ) {
              anchorTop = Math.min(anchorTop, trayRect.top);
            }
          }
        }

        const chatRoot = chosen.closest("[data-native-chat-root]");
        const isWorking = Boolean(chatRoot && chatRoot.getAttribute("data-native-chat-working") === "true");

        return {
          composerEl: chosen,
          left: chosenRect.left,
          top: anchorTop,
          width: chosenRect.width,
          isWorking,
        };
      };

      /**
       * 安全释放当前自定义宠物的 Blob URL，杜绝多次热重注或换宠造成的内存泄漏。
       * @returns {void}
       */
      const revokePetBlobUrl = () => {
        if (petBlobUrl) {
          try {
            URL.revokeObjectURL(petBlobUrl);
          } catch {
            // 忽略已释放 URL 的异常
          }
          petBlobUrl = null;
        }
      };

      /**
       * 对自带品红抠像底的自定义 bundle 精灵图执行与 Orca 原生一致的去底处理；若角落已透明则零开销原样返回。
       * @param {HTMLImageElement} img 已加载的精灵图元素。
       * @returns {HTMLCanvasElement | HTMLImageElement} 可直接 drawImage 的透明图源。
       */
      const preparePetDrawableSource = (img) => {
        try {
          const probe = document.createElement("canvas");
          probe.width = 1;
          probe.height = 1;
          const pctx = probe.getContext("2d", { willReadFrequently: true });
          if (!pctx) {
            return img;
          }
          pctx.drawImage(img, 0, 0, 1, 1, 0, 0, 1, 1);
          const corner = pctx.getImageData(0, 0, 1, 1).data;
          // 角落像素已透明时（例如原生 RGBA WebP），直接返回原图避免误伤角色紫色舞台光
          const minRB = Math.min(corner[0], corner[2]);
          const isOpaqueMagenta = corner[3] > 200 && minRB > corner[1] && (minRB - corner[1]) / 255 > 0.4;
          if (!isOpaqueMagenta) {
            return img;
          }
          const off = document.createElement("canvas");
          off.width = img.naturalWidth;
          off.height = img.naturalHeight;
          const octx = off.getContext("2d", { willReadFrequently: true });
          if (!octx) {
            return img;
          }
          octx.drawImage(img, 0, 0);
          const imgData = octx.getImageData(0, 0, off.width, off.height);
          const d = imgData.data;
          for (let i = 0; i < d.length; i += 4) {
            const m = Math.min(d[i], d[i + 2]);
            if (d[i + 1] >= m) {
              continue;
            }
            const score = (m - d[i + 1]) / 255;
            if (score <= 0.4) {
              continue;
            }
            const k = Math.min(1, score * 1.4);
            if (k >= 0.5) {
              d[i] = 0;
              d[i + 1] = 0;
              d[i + 2] = 0;
              d[i + 3] = 0;
            } else {
              d[i + 3] = Math.round(d[i + 3] * Math.max(0, 1 - k * 2));
            }
          }
          octx.putImageData(imgData, 0, 0);
          return off;
        } catch {
          return img;
        }
      };

      /**
       * 根据 Orca 持久化 UI 状态动态解析并加载当前选中宠物（零硬编码，切换宠物自动热更新）。
       * @param {Record<string, unknown> | null | undefined} uiState window.api.ui.get() 或 onStateChanged 返回的状态。
       * @returns {Promise<void>}
       */
      const loadPetFromUiState = async (uiState) => {
        if (stageDisposed || mode !== "pet") {
          return;
        }
        const petId = typeof uiState?.petId === "string" ? uiState.petId : "";
        const customPets = Array.isArray(uiState?.customPets) ? uiState.customPets : [];
        const matched = customPets.find((p) => p && p.id === petId) || null;
        const nextKey = matched ? matched.id + ":" + (matched.fileName || "") + ":" + (matched.kind || "") : "fallback:" + petId;
        if (nextKey === activePetKey && (petSource === "custom" ? Boolean(petImage) : true)) {
          return;
        }
        activePetKey = nextKey;
        const seq = ++petLoadSeq;

        if (!matched || !window.api?.pet || typeof window.api.pet.read !== "function") {
          revokePetBlobUrl();
          petImage = null;
          petSpriteMeta = null;
          petSource = "fallback";
          petLabel = null;
          petHeight = widgetCfg.size;
          petWidth = Math.round(widgetCfg.size * 0.92);
          syncPetBoxSize();
          return;
        }

        try {
          // 严格按 Orca 原生 3 参数签名读取精灵图二进制数据
          const rawBuf = await window.api.pet.read(matched.id, matched.fileName, matched.kind);
          if (stageDisposed || seq !== petLoadSeq || !rawBuf) {
            return;
          }
          const blob = new Blob([rawBuf], { type: matched.mimeType || "image/webp" });
          const nextUrl = URL.createObjectURL(blob);
          const img = await new Promise((resolve, reject) => {
            const el = new Image();
            el.onload = () => resolve(el);
            el.onerror = () => reject(new Error("Pet spritesheet image decode failed"));
            el.src = nextUrl;
          });

          if (stageDisposed || seq !== petLoadSeq) {
            URL.revokeObjectURL(nextUrl);
            return;
          }

          const drawable = preparePetDrawableSource(img);
          revokePetBlobUrl();
          petBlobUrl = nextUrl;
          petImage = drawable;
          petSpriteMeta = matched.sprite || null;
          petSource = "custom";
          petLabel = matched.label || matched.id;

          // 按原精灵帧宽高比精确计算画布尺寸，防止角色拉伸变形
          const fw = Number(petSpriteMeta?.frameWidth) || img.naturalWidth || 192;
          const fh = Number(petSpriteMeta?.frameHeight) || img.naturalHeight || 208;
          petHeight = widgetCfg.size;
          petWidth = Math.max(24, Math.round((widgetCfg.size * fw) / Math.max(1, fh)));
          petFrameIndex = 0;
          petFrameElapsedMs = 0;
          syncPetBoxSize();
        } catch {
          if (stageDisposed || seq !== petLoadSeq) {
            return;
          }
          revokePetBlobUrl();
          petImage = null;
          petSpriteMeta = null;
          petSource = "fallback";
          petLabel = null;
          petHeight = widgetCfg.size;
          petWidth = Math.round(widgetCfg.size * 0.92);
          syncPetBoxSize();
        }
      };

      /**
       * 同步宠物交互小盒与内部高清 Canvas 尺寸。
       * @returns {void}
       */
      const syncPetBoxSize = () => {
        stageHeight = petHeight;
        if (stageEl) {
          stageEl.style.height = stageHeight + "px";
        }
        if (petHitboxEl) {
          petHitboxEl.style.width = petWidth + "px";
          petHitboxEl.style.height = petHeight + "px";
        }
        if (petCanvasEl) {
          const curDpr = getEffectiveDpr();
          petCanvasEl.width = Math.max(1, Math.round(petWidth * curDpr));
          petCanvasEl.height = Math.max(1, Math.round(petHeight * curDpr));
          petCanvasEl.style.width = petWidth + "px";
          petCanvasEl.style.height = petHeight + "px";
          if (petCtx) {
            petCtx.setTransform(curDpr, 0, 0, curDpr, 0, 0);
          }
        }
      };

      /**
       * 同步 Comet / Waveform 顶沿全宽 Canvas 的物理像素尺寸（受 maxDpr 与低功耗模式约束）。
       * @param {number} width 当前输入框宽度。
       * @returns {void}
       */
      const syncRailCanvasSize = (width) => {
        if (!railCanvasEl) {
          return;
        }
        const curDpr = getEffectiveDpr();
        const targetW = Math.max(1, Math.round(width * curDpr));
        const targetH = Math.max(1, Math.round(stageHeight * curDpr));
        if (railCanvasEl.width !== targetW || railCanvasEl.height !== targetH) {
          railCanvasEl.width = targetW;
          railCanvasEl.height = targetH;
          railCanvasEl.style.width = width + "px";
          railCanvasEl.style.height = stageHeight + "px";
          if (railCtx) {
            railCtx.setTransform(curDpr, 0, 0, curDpr, 0, 0);
          }
        }
      };

      /**
       * 同步窗口内右下角 Orca 原生宠物可见性（仅 mode="pet" 且 hideNativePet=true 时生效）。
       * @returns {void}
       */
      const syncNativePetVisibility = () => {
        const shouldHide = Boolean(!stageDisposed && isThemeBackgroundActive() && mode === "pet" && widgetCfg.hideNativePet);
        if (shouldHide) {
          document.documentElement.setAttribute("data-cosmic-hide-native-pet", "true");
        } else {
          document.documentElement.removeAttribute("data-cosmic-hide-native-pet");
        }
      };

      /**
       * 在舞台上方浮现极简液态玻璃状态微泡，并按指定毫秒数自动淡出（绝不阻挡点击）。
       * @param {string} text 微泡显示文本。
       * @param {number} [durationMs] 停留时长（毫秒）。
       * @param {boolean} [forceShow] 模式切换彩蛋等强制反馈（不受 statusBubbles 关闭影响）。
       * @returns {void}
       */
      const showStatusBubble = (text, durationMs = 1600, forceShow = false) => {
        if (stageDisposed || !stageEl || !text) {
          return;
        }
        if (!forceShow && !widgetCfg.statusBubbles) {
          return;
        }
        if (!statusBubbleEl) {
          statusBubbleEl = document.createElement("div");
          statusBubbleEl.setAttribute("data-cosmic-status-bubble", "true");
          statusBubbleEl.style.cssText =
            "position:absolute;bottom:calc(100% + 4px);left:12px;pointer-events:none;white-space:nowrap;" +
            "padding:2px 9px;border-radius:999px;font-size:11px;font-weight:500;line-height:1.45;" +
            "color:var(--foreground,#e6edf7);background:color-mix(in srgb,var(--card,#101726) 76%,transparent);" +
            "border:1px solid color-mix(in srgb,var(--cosmic-aurora-1,#38bdf8) 42%,transparent);" +
            "backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);" +
            "box-shadow:0 4px 14px -4px rgba(0,0,0,0.4);opacity:0;transform:translateY(4px);" +
            "transition:opacity 0.2s ease,transform 0.2s ease;z-index:48;";
          stageEl.appendChild(statusBubbleEl);
        }

        // 将微泡横向对齐到宠物上方或舞台右侧切换区上方
        const anchorX =
          mode === "pet"
            ? Math.max(8, Math.min(Math.max(8, stageWidth - 110), petX + petWidth * 0.5 - 38))
            : Math.max(8, stageWidth * 0.5 - 46);
        statusBubbleEl.style.left = Math.round(anchorX) + "px";
        statusBubbleEl.textContent = text;
        statusBubbleEl.style.opacity = "1";
        statusBubbleEl.style.transform = "translateY(0)";
        currentBubbleText = text;

        if (statusBubbleTimer) {
          window.clearTimeout(statusBubbleTimer);
        }
        statusBubbleTimer = window.setTimeout(() => {
          statusBubbleTimer = null;
          currentBubbleText = null;
          if (statusBubbleEl) {
            statusBubbleEl.style.opacity = "0";
            statusBubbleEl.style.transform = "translateY(-3px)";
          }
        }, durationMs);
      };

      /**
       * 执行双击彩蛋模式循环（pet → comet → waveform → pet），绽放星尘并交由控制器实时热切。
       * @param {Event} [ev] 原生双击事件。
       * @returns {void}
       */
      const triggerModeCycleEasterEgg = (ev) => {
        if (stageDisposed || !widgetCfg.modeCycleEasterEgg || !onCycleMode) {
          return;
        }
        if (ev && typeof ev.stopPropagation === "function") {
          ev.stopPropagation();
        }
        const curIdx = MODE_CYCLE_ORDER.indexOf(mode);
        const nextMode = MODE_CYCLE_ORDER[(curIdx + 1) % MODE_CYCLE_ORDER.length];
        if (typeof spawnCelebrationSparks === "function" && activeComposerEl) {
          const cx =
            mode === "pet"
              ? stageLeft + petX + petWidth * 0.5
              : stageLeft + Math.max(24, stageWidth - 28);
          const cy = stageTop - stageHeight * 0.5;
          spawnCelebrationSparks(cx, cy, activeComposerEl);
        }
        onCycleMode(nextMode, MODE_DISPLAY_LABELS[nextMode] || ("✦ " + nextMode));
      };

      /**
       * 解析精灵动画名并附带安全回退链，确保任意动作请求都能找到合法帧序列。
       * @param {string} desiredName 期望动画名（如 running-right / waiting / jumping）。
       * @returns {{ name: string, spec: { row: number, frames: number, frameDurationsMs?: number[], fps?: number } } | null} 匹配的动画规格。
       */
      const resolveSpriteAnimation = (desiredName) => {
        const anims = petSpriteMeta?.animations;
        if (!anims || typeof anims !== "object") {
          return null;
        }
        const fallbacks = {
          "running-right": ["running-right", "running", "idle"],
          "running-left": ["running-left", "running", "idle"],
          running: ["running", "running-right", "idle"],
          waiting: ["waiting", "review", "idle"],
          waving: ["waving", "jumping", "idle"],
          jumping: ["jumping", "waving", "idle"],
          idle: ["idle", petSpriteMeta.defaultAnimation || "idle"],
        };
        const candidates = fallbacks[desiredName] || [desiredName, "idle"];
        for (const name of candidates) {
          if (anims[name] && Number(anims[name].frames) > 0) {
            return { name, spec: anims[name] };
          }
        }
        const firstKey = Object.keys(anims)[0];
        return firstKey ? { name: firstKey, spec: anims[firstKey] } : null;
      };

      /**
       * 宠物鼠标悬停交互：触发挥手动作（带冷却防止频繁抖动）。
       * @returns {void}
       */
      const onPetMouseEnter = () => {
        if (stageDisposed || !widgetCfg.interactive) {
          return;
        }
        const now = performance.now();
        if (now < petHoverCooldownUntil || (petInteractAnim === "jumping" && now < petInteractUntil)) {
          return;
        }
        petInteractAnim = "waving";
        petInteractUntil = now + 1050;
        petHoverCooldownUntil = now + 2000;
      };

      /**
       * 宠物鼠标点击交互：触发原地欢呼跳跃、绽放星尘火花并冒出克制微泡。
       * @returns {void}
       */
      const onPetClick = () => {
        if (stageDisposed || !widgetCfg.interactive) {
          return;
        }
        const now = performance.now();
        petInteractAnim = "jumping";
        petInteractUntil = now + 1150;
        if (typeof spawnCelebrationSparks === "function" && activeComposerEl) {
          const cx = stageLeft + petX + petWidth * 0.5;
          const cy = stageTop - petHeight * 0.45;
          spawnCelebrationSparks(cx, cy, activeComposerEl);
        }
        if (widgetCfg.statusBubbles) {
          const icon = CLICK_SPARK_BUBBLES[clickBubbleIdx % CLICK_SPARK_BUBBLES.length];
          clickBubbleIdx += 1;
          showStatusBubble(icon, 1300);
        }
      };

      /**
       * 挂载独立顶沿舞台 DOM 容器及对应模式画布。
       * @returns {void}
       */
      const ensureStageMounted = () => {
        if (!document.body || !isThemeBackgroundActive()) {
          if (stageEl && stageEl.parentNode) {
            stageEl.remove();
          }
          stageEl = null;
          petHitboxEl = null;
          petCanvasEl = null;
          petCtx = null;
          railCanvasEl = null;
          railCtx = null;
          cycleHitboxEl = null;
          statusBubbleEl = null;
          stageVisible = false;
          syncNativePetVisibility();
          return;
        }

        if (!stageEl) {
          const stale = document.getElementById(STAGE_ID);
          if (stale) {
            stale.remove();
          }
          stageEl = document.createElement("div");
          stageEl.id = STAGE_ID;
          stageEl.setAttribute("data-cosmic-stage-mode", mode);
          stageEl.setAttribute("aria-hidden", "true");
          stageEl.style.cssText =
            "position:fixed;left:0;top:0;width:0;height:" +
            stageHeight +
            "px;pointer-events:none;z-index:45;overflow:visible;display:none;";

          if (mode === "pet") {
            const petClickable = Boolean(widgetCfg.interactive || widgetCfg.modeCycleEasterEgg);
            petHitboxEl = document.createElement("div");
            petHitboxEl.setAttribute("data-cosmic-pet-hitbox", "true");
            if (widgetCfg.modeCycleEasterEgg) {
              petHitboxEl.title = "单击跳跃互动 · 双击切换舞台模式";
            }
            petHitboxEl.style.cssText =
              "position:absolute;bottom:0;left:0;width:" +
              petWidth +
              "px;height:" +
              petHeight +
              "px;pointer-events:" +
              (petClickable ? "auto" : "none") +
              ";cursor:" +
              (petClickable ? "pointer" : "default") +
              ";will-change:transform;user-select:none;";
            petCanvasEl = document.createElement("canvas");
            petCanvasEl.style.cssText = "display:block;pointer-events:none;";
            petCtx = petCanvasEl.getContext("2d");
            petHitboxEl.appendChild(petCanvasEl);
            if (widgetCfg.interactive) {
              petHitboxEl.addEventListener("mouseenter", onPetMouseEnter, { passive: true });
              petHitboxEl.addEventListener("click", onPetClick, { passive: true });
            }
            if (widgetCfg.modeCycleEasterEgg) {
              petHitboxEl.addEventListener("dblclick", triggerModeCycleEasterEgg);
            }
            stageEl.appendChild(petHitboxEl);
            syncPetBoxSize();
          } else {
            railCanvasEl = document.createElement("canvas");
            railCanvasEl.style.cssText = "display:block;pointer-events:none;";
            railCtx = railCanvasEl.getContext("2d");
            stageEl.appendChild(railCanvasEl);

            // 在 comet / waveform 轨道右端提供极简不遮字的双击切模式命中区
            if (widgetCfg.modeCycleEasterEgg) {
              cycleHitboxEl = document.createElement("div");
              cycleHitboxEl.setAttribute("data-cosmic-stage-cycle-hitbox", "true");
              cycleHitboxEl.title = "双击切换顶沿模式（宠物 / 彗星 / 声波）";
              cycleHitboxEl.style.cssText =
                "position:absolute;right:8px;bottom:2px;width:44px;height:20px;" +
                "pointer-events:auto;cursor:pointer;border-radius:999px;";
              cycleHitboxEl.addEventListener("dblclick", triggerModeCycleEasterEgg);
              stageEl.appendChild(cycleHitboxEl);
            }
          }

          document.body.appendChild(stageEl);
        }
        syncNativePetVisibility();
      };

      /**
       * 绘制内置星际小精灵兜底形态（当用户未选自定义宠物或使用内置宠物时自动启用）。
       * @param {CanvasRenderingContext2D} c 宠物画布 2D 上下文。
       * @param {number} now 当前高精度时间戳。
       * @param {string} animName 当前动作态名称。
       * @returns {void}
       */
      const drawFallbackCosmicSpirit = (c, now, animName) => {
        const pal = getPalette();
        const w = petWidth;
        const h = petHeight;
        const cx = w * 0.5;
        const isJumping = animName === "jumping";
        const isWaving = animName === "waving";
        const isWaiting = animName === "waiting";
        const isRunning = animName === "running" || animName === "running-left" || animName === "running-right";

        const bob = isJumping
          ? -Math.abs(Math.sin(now * 0.012)) * (h * 0.22)
          : isRunning
            ? -Math.abs(Math.sin(now * 0.015)) * (h * 0.08)
            : Math.sin(now * 0.004) * (h * 0.05);
        const cy = h * 0.56 + bob;
        const r = Math.min(w, h) * 0.29;

        // 底部柔和星尘投影
        c.beginPath();
        c.ellipse(cx, h - 3, r * 0.85, 2.8, 0, 0, Math.PI * 2);
        c.fillStyle = rgbaStr(isWaiting ? getThinkingColors()[0] : pal.ring, 0.26);
        c.fill();

        // 倾斜迷你星环
        c.save();
        c.translate(cx, cy + r * 0.12);
        c.rotate(isWaving ? Math.sin(now * 0.018) * 0.22 : -0.22);
        c.beginPath();
        c.ellipse(0, 0, r * 1.42, r * 0.38, 0, 0, Math.PI * 2);
        c.strokeStyle = rgbaStr(isWaiting ? getThinkingColors()[1] : pal.nebula, 0.72);
        c.lineWidth = 1.6;
        c.stroke();
        c.restore();

        // 主体星际微光核心球
        const bodyGrad = c.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.15, cx, cy, r * 1.15);
        bodyGrad.addColorStop(0, rgbaStr(pal.core, 0.96));
        bodyGrad.addColorStop(0.55, rgbaStr(isWaiting ? getThinkingColors()[0] : pal.ring, 0.9));
        bodyGrad.addColorStop(1, rgbaStr(pal.primary, 0.92));
        c.beginPath();
        c.arc(cx, cy, r, 0, Math.PI * 2);
        c.fillStyle = bodyGrad;
        c.fill();

        // 灵动双眼（朝向运动方向微偏 + 周期眨眼）
        const blink = Math.sin(now * 0.0022) > 0.96;
        const eyeShiftX = animName === "running-left" ? -r * 0.16 : animName === "running-right" ? r * 0.16 : 0;
        const eyeY = cy - r * 0.06;
        c.fillStyle = "rgba(9, 13, 22, 0.88)";
        for (const side of [-1, 1]) {
          const ex = cx + side * r * 0.32 + eyeShiftX;
          if (blink) {
            c.fillRect(ex - 2.2, eyeY, 4.4, 1.3);
          } else {
            c.beginPath();
            c.arc(ex, eyeY, Math.max(1.6, r * 0.14), 0, Math.PI * 2);
            c.fill();
          }
        }
      };

      /**
       * 推进并绘制宠物巡游舞台单帧（含 4 态动作状态机 + 精准帧时序精灵渲染）。
       * @param {number} now 当前高精度时间戳。
       * @param {number} dtMs 距上一帧的毫秒差。
       * @returns {void}
       */
      const tickPetMode = (now, dtMs) => {
        if (!petCtx || !petHitboxEl) {
          return;
        }
        const pad = 12;
        const maxPetX = Math.max(pad, stageWidth - petWidth - pad);
        const isTypingActive = now < typingUntil;
        const isCheering = now < cheerUntil;
        const isInteracting = now < petInteractUntil && Boolean(petInteractAnim);
        let desiredAnim = "idle";

        // 动作状态机优先级：答完欢呼/点击跳跃 > 悬停挥手 > 打字陪跑 > AI 思考等待 > 空闲巡游
        if (isCheering || (isInteracting && petInteractAnim === "jumping")) {
          desiredAnim = "jumping";
        } else if (isInteracting && petInteractAnim === "waving") {
          desiredAnim = "waving";
        } else if (isTypingActive) {
          if (widgetCfg.followCaret && typeof lastCaretStageX === "number") {
            const targetX = Math.max(pad, Math.min(maxPetX, lastCaretStageX - petWidth * 0.5));
            const diff = targetX - petX;
            const chaseSpeed = (115 * widgetCfg.speed * dtMs) / 1000;
            if (Math.abs(diff) > 6) {
              petDir = diff >= 0 ? 1 : -1;
              petX += Math.sign(diff) * Math.min(Math.abs(diff), chaseSpeed);
              desiredAnim = petDir > 0 ? "running-right" : "running-left";
            } else {
              desiredAnim = "running";
            }
          } else {
            desiredAnim = "running";
          }
        } else if (isThinking) {
          desiredAnim = "waiting";
        } else {
          // 空闲沿输入框顶沿悠闲来回巡游，偶尔停步休息或挥手打招呼
          if (petPatrolUntil === 0) {
            petPatrolMode = "walk";
            petPatrolUntil = now + 4200;
          }
          if (now >= petPatrolUntil) {
            if (petPatrolMode === "walk") {
              petPatrolMode = Math.random() < 0.35 ? "wave" : "pause";
              petPatrolUntil = now + (petPatrolMode === "wave" ? 1300 : 1800 + Math.random() * 1400);
            } else {
              petPatrolMode = "walk";
              if (Math.random() < 0.35) {
                petDir = -petDir;
              }
              petPatrolUntil = now + 3600 + Math.random() * 2800;
            }
          }

          if (petPatrolMode === "walk") {
            const walkSpeed = (44 * widgetCfg.speed * dtMs) / 1000;
            petX += petDir * walkSpeed;
            if (petX >= maxPetX) {
              petX = maxPetX;
              petDir = -1;
            } else if (petX <= pad) {
              petX = pad;
              petDir = 1;
            }
            desiredAnim = petDir > 0 ? "running-right" : "running-left";
          } else if (petPatrolMode === "wave") {
            desiredAnim = "waving";
          } else {
            desiredAnim = "idle";
          }
        }

        petX = Math.max(pad, Math.min(maxPetX, petX));
        const jumpLift = desiredAnim === "jumping" ? -Math.abs(Math.sin(now * 0.011)) * 7 : 0;
        petHitboxEl.style.transform = "translate3d(" + petX.toFixed(1) + "px, " + jumpLift.toFixed(1) + "px, 0)";

        // 切换动作时从第 0 帧重新起播
        if (desiredAnim !== petCurrentAnim) {
          petCurrentAnim = desiredAnim;
          petFrameIndex = 0;
          petFrameElapsedMs = 0;
        }

        petCtx.clearRect(0, 0, petWidth, petHeight);

        if (petSource === "custom" && petImage && petSpriteMeta) {
          const resolved = resolveSpriteAnimation(petCurrentAnim);
          const animSpec = resolved ? resolved.spec : null;
          const totalFrames = Math.max(1, Number(animSpec?.frames) || 1);
          const row = Math.max(0, Number(animSpec?.row) || 0);
          const durations = Array.isArray(animSpec?.frameDurationsMs) ? animSpec.frameDurationsMs : null;
          const defaultFps = Number(animSpec?.fps) || Number(petSpriteMeta.fps) || 8;
          const speedScale =
            petCurrentAnim === "running-right" || petCurrentAnim === "running-left" || petCurrentAnim === "running"
              ? widgetCfg.speed
              : Math.max(0.7, Math.min(1.4, widgetCfg.speed));

          const curFrameDur =
            (durations && durations[petFrameIndex] > 0 ? durations[petFrameIndex] : 1000 / Math.max(1, defaultFps)) /
            Math.max(0.3, speedScale);

          petFrameElapsedMs += dtMs;
          if (petFrameElapsedMs >= curFrameDur) {
            petFrameElapsedMs = petFrameElapsedMs % Math.max(16, curFrameDur);
            petFrameIndex = (petFrameIndex + 1) % totalFrames;
          }

          const fw = Number(petSpriteMeta.frameWidth) || 192;
          const fh = Number(petSpriteMeta.frameHeight) || 208;
          const sx = petFrameIndex * fw;
          const sy = row * fh;

          // 在思考态或答完欢呼态于脚底补充柔和环境星环光晕
          if (isThinking || isCheering) {
            const glowColor = isCheering ? [52, 211, 153] : getThinkingColors()[0];
            petCtx.beginPath();
            petCtx.ellipse(petWidth * 0.5, petHeight - 3, petWidth * 0.34, 3, 0, 0, Math.PI * 2);
            petCtx.fillStyle = rgbaStr(glowColor, 0.38);
            petCtx.fill();
          }

          petCtx.imageSmoothingEnabled = true;
          petCtx.drawImage(petImage, sx, sy, fw, fh, 0, 0, petWidth, petHeight);
        } else {
          drawFallbackCosmicSpirit(petCtx, now, petCurrentAnim);
        }
      };

      /**
       * 推进并绘制星际彗星光球轨道（mode: "comet"）：
       * 空闲单星丝滑往返；打字向光标脉冲；思考分裂双星对向雷达扫描；答完汇聚绽放翡翠光环。
       * @param {number} now 当前高精度时间戳。
       * @param {number} dtMs 距上一帧的毫秒差。
       * @returns {void}
       */
      const tickCometMode = (now, dtMs) => {
        if (!railCtx || stageWidth <= 0) {
          return;
        }
        syncRailCanvasSize(stageWidth);
        const pal = getPalette();
        const thinkCols = getThinkingColors();
        const h = stageHeight;
        const pad = 16;
        const usableW = Math.max(20, stageWidth - pad * 2);
        const isTypingActive = now < typingUntil;
        const isCheering = now < cheerUntil;

        railCtx.clearRect(0, 0, stageWidth, h);

        // 极细星轨底线
        railCtx.beginPath();
        railCtx.moveTo(pad, h - 5);
        railCtx.lineTo(stageWidth - pad, h - 5);
        railCtx.strokeStyle = rgbaStr(isThinking ? thinkCols[0] : pal.ring, 0.14);
        railCtx.lineWidth = 1;
        railCtx.stroke();

        const step = (0.19 * widgetCfg.speed * dtMs) / 1000;
        if (isCheering) {
          // 答完瞬间汇聚至轨道中心并绽放翡翠光环
          cometX += (0.5 - cometX) * Math.min(1, dtMs * 0.012);
          const cx = pad + cometX * usableW;
          const cy = h * 0.52;
          const prog = 1 - Math.max(0, cheerUntil - now) / 1200;
          const haloR = 6 + prog * 34;
          railCtx.beginPath();
          railCtx.arc(cx, cy, haloR, 0, Math.PI * 2);
          railCtx.strokeStyle = rgbaStr([52, 211, 153], (1 - prog) * 0.85);
          railCtx.lineWidth = 1.8;
          railCtx.stroke();
          const coreGrad = railCtx.createRadialGradient(cx, cy, 0, cx, cy, 10);
          coreGrad.addColorStop(0, "rgba(236, 253, 245, 0.96)");
          coreGrad.addColorStop(0.5, rgbaStr([52, 211, 153], 0.8));
          coreGrad.addColorStop(1, "rgba(52, 211, 153, 0)");
          railCtx.fillStyle = coreGrad;
          railCtx.beginPath();
          railCtx.arc(cx, cy, 10, 0, Math.PI * 2);
          railCtx.fill();
        } else if (isThinking) {
          // AI 思考态：分裂双星对向雷达扫描
          cometX = (cometX + step * 1.35) % 2;
          const wave = cometX <= 1 ? cometX : 2 - cometX;
          const x1 = pad + wave * usableW;
          const x2 = pad + (1 - wave) * usableW;
          const cy1 = h * 0.5 + Math.sin(now * 0.005) * 3.5;
          const cy2 = h * 0.5 - Math.sin(now * 0.005) * 3.5;

          // 双星间引力连线
          railCtx.beginPath();
          railCtx.moveTo(x1, cy1);
          railCtx.lineTo(x2, cy2);
          railCtx.strokeStyle = rgbaStr(thinkCols[1], 0.24);
          railCtx.lineWidth = 1;
          railCtx.stroke();

          for (const [px, py, col] of [
            [x1, cy1, thinkCols[0]],
            [x2, cy2, thinkCols[2]],
          ]) {
            const g = railCtx.createRadialGradient(px, py, 0, px, py, 10);
            g.addColorStop(0, rgbaStr(pal.core, 0.95));
            g.addColorStop(0.42, rgbaStr(col, 0.82));
            g.addColorStop(1, rgbaStr(col, 0));
            railCtx.fillStyle = g;
            railCtx.beginPath();
            railCtx.arc(px, py, 10, 0, Math.PI * 2);
            railCtx.fill();
          }
        } else {
          // 空闲往返 / 打字跟随光标
          if (isTypingActive && widgetCfg.followCaret && typeof lastCaretStageX === "number") {
            const targetFrac = Math.max(0, Math.min(1, (lastCaretStageX - pad) / usableW));
            cometX += (targetFrac - cometX) * Math.min(1, dtMs * 0.015);
          } else {
            cometX += cometDir * (isTypingActive ? step * 1.45 : step);
            if (cometX >= 1) {
              cometX = 1;
              cometDir = -1;
            } else if (cometX <= 0) {
              cometX = 0;
              cometDir = 1;
            }
          }

          const px = pad + cometX * usableW;
          const py = h * 0.54 + Math.sin(now * 0.0042) * 3;
          cometTrail.push({ x: px, y: py, t: now });
          while (cometTrail.length > 22) {
            cometTrail.shift();
          }

          // 绘制渐变彗星尾迹
          for (let i = 1; i < cometTrail.length; i++) {
            const prev = cometTrail[i - 1];
            const curr = cometTrail[i];
            const frac = i / cometTrail.length;
            railCtx.beginPath();
            railCtx.moveTo(prev.x, prev.y);
            railCtx.lineTo(curr.x, curr.y);
            railCtx.strokeStyle = rgbaStr(pal.ring, frac * 0.62);
            railCtx.lineWidth = Math.max(0.8, frac * 3.2);
            railCtx.lineCap = "round";
            railCtx.stroke();
          }

          const orbGrad = railCtx.createRadialGradient(px, py, 0, px, py, 9.5);
          orbGrad.addColorStop(0, rgbaStr(pal.core, 0.96));
          orbGrad.addColorStop(0.45, rgbaStr(pal.ring, 0.85));
          orbGrad.addColorStop(1, rgbaStr(pal.nebula, 0));
          railCtx.fillStyle = orbGrad;
          railCtx.beginPath();
          railCtx.arc(px, py, 9.5, 0, Math.PI * 2);
          railCtx.fill();
        }

        // 绘制打字触发的局部脉冲微环
        for (let i = cometPulses.length - 1; i >= 0; i--) {
          const pl = cometPulses[i];
          const prog = (now - pl.bornAt) / 520;
          if (prog >= 1) {
            cometPulses.splice(i, 1);
            continue;
          }
          railCtx.beginPath();
          railCtx.arc(pl.x, h * 0.54, 3 + prog * 14, 0, Math.PI * 2);
          railCtx.strokeStyle = rgbaStr(pal.ring, (1 - prog) * 0.72);
          railCtx.lineWidth = 1.2;
          railCtx.stroke();
        }
      };

      /**
       * 推进并绘制星尘声波光带（mode: "waveform"）：
       * 空闲深空微澜；打字在光标处激起波峰并向两侧衰减；思考双频正弦潮汐；答完翡翠波纹收束。
       * @param {number} now 当前高精度时间戳。
       * @param {number} dtMs 距上一帧的毫秒差。
       * @returns {void}
       */
      const tickWaveformMode = (now, dtMs) => {
        if (!railCtx || stageWidth <= 0) {
          return;
        }
        syncRailCanvasSize(stageWidth);
        const pal = getPalette();
        const thinkCols = getThinkingColors();
        const h = stageHeight;
        const pad = 14;
        const usableW = Math.max(20, stageWidth - pad * 2);
        const barCount = waveEnergies.length;
        const isCheering = now < cheerUntil;
        const decayFactor = Math.pow(0.88, dtMs / 16.6);

        railCtx.clearRect(0, 0, stageWidth, h);

        const points = [];
        for (let i = 0; i < barCount; i++) {
          waveEnergies[i] *= decayFactor;
          const frac = i / (barCount - 1);
          const x = pad + frac * usableW;
          const edgeFade = Math.sin(frac * Math.PI);
          let baseAmp = (0.14 + 0.08 * Math.sin(now * 0.0024 * widgetCfg.speed + i * 0.35)) * edgeFade;

          if (isCheering) {
            const prog = 1 - Math.max(0, cheerUntil - now) / 1200;
            const waveDist = Math.abs(frac - 0.5) - prog * 0.65;
            baseAmp += Math.exp(-(waveDist * waveDist) * 48) * (1 - prog) * 0.85;
          } else if (isThinking) {
            const s1 = Math.sin(now * 0.0046 * widgetCfg.speed + i * 0.38);
            const s2 = Math.cos(now * 0.0031 * widgetCfg.speed - i * 0.24);
            baseAmp = (0.28 + 0.24 * ((s1 + s2) * 0.5 + 0.5)) * (0.35 + 0.65 * edgeFade);
          }

          const totalAmp = Math.min(1, baseAmp + waveEnergies[i]);
          const barH = Math.max(1.5, totalAmp * (h - 5));
          const yTop = h - 2 - barH;
          points.push({ x, y: yTop });

          const barCol = isCheering
            ? [52, 211, 153]
            : isThinking
              ? i % 2 === 0
                ? thinkCols[0]
                : thinkCols[2]
              : i % 3 === 0
                ? pal.nebula
                : pal.ring;
          railCtx.fillStyle = rgbaStr(barCol, 0.28 + totalAmp * 0.62);
          railCtx.fillRect(x - 1, yTop, 2, barH);
        }

        // 顶部丝滑星光包络连线
        if (points.length >= 2) {
          railCtx.beginPath();
          railCtx.moveTo(points[0].x, points[0].y);
          for (let i = 1; i < points.length; i++) {
            railCtx.lineTo(points[i].x, points[i].y);
          }
          railCtx.strokeStyle = rgbaStr(isCheering ? [52, 211, 153] : isThinking ? thinkCols[0] : pal.ring, 0.56);
          railCtx.lineWidth = 1.1;
          railCtx.stroke();
        }
      };

      /**
       * 顶沿舞台主渲染循环：实时同步输入框/托盘锚点，并驱动当前模式帧更新。
       * @param {number} now performance.now() 时间戳。
       * @returns {void}
       */
      const renderStageFrame = (now) => {
        stageRafId = null;
        if (stageDisposed || document.hidden || !isThemeBackgroundActive()) {
          return;
        }
        const dtMs = lastFrameTs > 0 ? Math.min(64, Math.max(1, now - lastFrameTs)) : 16.6;
        lastFrameTs = now;

        const anchor = resolveAnchorRect();
        if (!anchor || !stageEl) {
          if (stageEl && stageVisible) {
            stageEl.style.display = "none";
            stageVisible = false;
          }
          activeComposerEl = null;
          isThinking = false;
          stageRafId = window.requestAnimationFrame(renderStageFrame);
          return;
        }

        activeComposerEl = anchor.composerEl;
        isThinking = anchor.isWorking;
        // 首次从空闲切入 AI 思考态时冒出极简「✦ 思考中…」玻璃微泡（2.2s 自动淡出）
        if (isThinking && !prevIsThinking && widgetCfg.statusBubbles) {
          showStatusBubble("✦ 思考中…", 2200);
        }
        prevIsThinking = isThinking;

        const nextLeft = Math.round(anchor.left * 10) / 10;
        const nextTop = Math.round(anchor.top * 10) / 10;
        const nextWidth = Math.round(anchor.width * 10) / 10;
        const stageTopPos = Math.max(0, nextTop - stageHeight + (mode === "pet" ? 3 : 0));

        if (!stageVisible) {
          stageEl.style.display = "block";
          stageVisible = true;
        }
        if (Math.abs(nextLeft - stageLeft) >= 0.5 || Math.abs(nextTop - stageTop) >= 0.5 || Math.abs(nextWidth - stageWidth) >= 0.5) {
          stageLeft = nextLeft;
          stageTop = nextTop;
          stageWidth = nextWidth;
          stageEl.style.left = stageLeft + "px";
          stageEl.style.top = stageTopPos + "px";
          stageEl.style.width = stageWidth + "px";
          stageEl.style.height = stageHeight + "px";
        }

        if (mode === "pet") {
          tickPetMode(now, dtMs);
        } else if (mode === "comet") {
          tickCometMode(now, dtMs);
        } else if (mode === "waveform") {
          tickWaveformMode(now, dtMs);
        }

        stageRafId = window.requestAnimationFrame(renderStageFrame);
      };

      /**
       * 唤醒顶沿舞台动画循环。
       * @returns {void}
       */
      const scheduleStageLoop = () => {
        if (stageDisposed || stageRafId !== null || document.hidden || !isThemeBackgroundActive()) {
          return;
        }
        lastFrameTs = 0;
        stageRafId = window.requestAnimationFrame(renderStageFrame);
      };

      /**
       * 接收输入框敲字事件：更新打字活跃态、记录光标相对横坐标并触发对应模式的即时反馈。
       * @param {HTMLElement} composerEl 触发输入的输入框卡片。
       * @param {number | null} caretViewportX 光标视口 X 坐标。
       * @returns {void}
       */
      const notifyTyping = (composerEl, caretViewportX) => {
        if (stageDisposed || !isThemeBackgroundActive()) {
          return;
        }
        const now = performance.now();
        typingUntil = now + 820;
        const rect = composerEl.getBoundingClientRect();
        if (typeof caretViewportX === "number" && Number.isFinite(caretViewportX) && rect.width > 0) {
          lastCaretStageX = Math.max(8, Math.min(rect.width - 8, caretViewportX - rect.left));
        } else if (rect.width > 0) {
          lastCaretStageX = rect.width * 0.5;
        }

        if (mode === "comet" && widgetCfg.followCaret && typeof lastCaretStageX === "number") {
          cometPulses.push({ x: lastCaretStageX, bornAt: now });
          if (cometPulses.length > 12) {
            cometPulses.shift();
          }
        } else if (mode === "waveform") {
          const barCount = waveEnergies.length;
          const frac =
            widgetCfg.followCaret && typeof lastCaretStageX === "number" && rect.width > 0
              ? Math.max(0, Math.min(1, lastCaretStageX / rect.width))
              : 0.5;
          const centerIdx = frac * (barCount - 1);
          // 高斯分布波峰向两侧柔和衰减，营造弹琴般的星尘起伏
          for (let i = 0; i < barCount; i++) {
            const dist = i - centerIdx;
            const boost = Math.exp(-(dist * dist) / 9) * 0.72;
            waveEnergies[i] = Math.min(1, waveEnergies[i] + boost);
          }
        }

        scheduleStageLoop();
      };

      /**
       * 接收 AI 回答完成事件（data-native-chat-working "true" -> "false"），触发欢呼跳跃/翡翠光环/收束涟漪。
       * @param {Element} chatRoot 对话根容器。
       * @returns {void}
       */
      const notifyCompletion = (chatRoot) => {
        if (stageDisposed || !isThemeBackgroundActive()) {
          return;
        }
        if (activeComposerEl && chatRoot && !chatRoot.contains(activeComposerEl)) {
          return;
        }
        cheerUntil = performance.now() + 1200;
        if (widgetCfg.statusBubbles) {
          showStatusBubble("✦ 已就绪 ✨", 1600);
        }
        scheduleStageLoop();
      };

      /**
       * 同步舞台挂载与循环状态（响应主题切换、页面可见性变化或初次初始化）。
       * @returns {void}
       */
      const sync = () => {
        if (stageDisposed) {
          return;
        }
        ensureStageMounted();
        if (!isThemeBackgroundActive() || document.hidden) {
          if (stageRafId !== null) {
            window.cancelAnimationFrame(stageRafId);
            stageRafId = null;
          }
          return;
        }
        scheduleStageLoop();
      };

      /**
       * 彻底清理舞台 DOM、定时器、RAF、宠物状态订阅、原生宠物隐藏标记与 Blob URL，保证热重注零泄漏。
       * @returns {void}
       */
      const dispose = () => {
        if (stageDisposed) {
          return;
        }
        stageDisposed = true;
        petLoadSeq += 1;
        if (stageRafId !== null) {
          window.cancelAnimationFrame(stageRafId);
          stageRafId = null;
        }
        if (statusBubbleTimer) {
          window.clearTimeout(statusBubbleTimer);
          statusBubbleTimer = null;
        }
        currentBubbleText = null;
        document.documentElement.removeAttribute("data-cosmic-hide-native-pet");
        if (typeof unsubUiState === "function") {
          try {
            unsubUiState();
          } catch {
            // 忽略取消订阅异常
          }
          unsubUiState = null;
        }
        if (petHitboxEl) {
          petHitboxEl.removeEventListener("mouseenter", onPetMouseEnter);
          petHitboxEl.removeEventListener("click", onPetClick);
          petHitboxEl.removeEventListener("dblclick", triggerModeCycleEasterEgg);
        }
        if (cycleHitboxEl) {
          cycleHitboxEl.removeEventListener("dblclick", triggerModeCycleEasterEgg);
        }
        revokePetBlobUrl();
        if (stageEl && stageEl.parentNode) {
          stageEl.remove();
        }
        stageEl = null;
        petHitboxEl = null;
        petCanvasEl = null;
        petCtx = null;
        railCanvasEl = null;
        railCtx = null;
        cycleHitboxEl = null;
        statusBubbleEl = null;
        petImage = null;
        petSpriteMeta = null;
        activeComposerEl = null;
        cometTrail.length = 0;
        cometPulses.length = 0;
      };

      /**
       * 返回顶沿舞台只读诊断快照，供实机验收与端到端单测查询。
       * @returns {Record<string, unknown>} 舞台状态快照。
       */
      const getState = () => ({
        mode,
        mounted: Boolean(stageEl && stageEl.isConnected),
        visible: stageVisible,
        stageWidth,
        stageHeight,
        stageLeft,
        stageTop,
        petLoaded: petSource === "custom" && Boolean(petImage),
        petSource,
        petLabel,
        petX: Math.round(petX),
        currentAnim: mode === "pet" ? petCurrentAnim : isThinking ? "thinking" : performance.now() < typingUntil ? "typing" : "idle",
        isThinking,
        isTyping: performance.now() < typingUntil,
        isCheering: performance.now() < cheerUntil,
        statusBubbleText: currentBubbleText,
        nativePetHidden: document.documentElement.getAttribute("data-cosmic-hide-native-pet") === "true",
        effectiveDpr: getEffectiveDpr(),
      });

      // 初始化宠物加载与 Orca UI 状态变化监听（支持用户换宠物自动热同步）
      if (mode === "pet") {
        if (window.api?.ui && typeof window.api.ui.get === "function") {
          Promise.resolve(window.api.ui.get())
            .then((state) => loadPetFromUiState(state))
            .catch(() => {});
        }
        if (window.api?.ui && typeof window.api.ui.onStateChanged === "function") {
          try {
            unsubUiState = window.api.ui.onStateChanged((nextState) => {
              loadPetFromUiState(nextState);
            });
          } catch {
            unsubUiState = null;
          }
        }
      }

      sync();

      // 若由双击彩蛋切换进入新模式，首帧定位完成后浮现 1.6s 极简模式微泡提示
      if (initialBubbleText) {
        window.requestAnimationFrame(() => {
          if (!stageDisposed) {
            showStatusBubble(initialBubbleText, 1600, true);
          }
        });
      }

      return {
        sync,
        notifyTyping,
        notifyCompletion,
        getState,
        dispose,
      };
    };
`;
}
