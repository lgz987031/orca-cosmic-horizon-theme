//
//  cosmicControlPanelScript.mjs
//  orca-cosmic-horizon-theme
//
//  Created by lgz987031 on 2026/12/31.
//

/** 实时可视化调参浮窗根容器固定 ID。 */
export const COSMIC_CONTROL_PANEL_ID = "orca-cosmic-control-panel";

/** 状态栏右下角极简星光入口按钮固定 ID。 */
export const COSMIC_PANEL_TRIGGER_ID = "orca-cosmic-panel-trigger";

/** 调参浮窗专用样式表固定 ID。 */
export const COSMIC_PANEL_STYLE_ID = "orca-cosmic-control-panel-style";

/**
 * 生成运行在 Orca 渲染进程内的可视化实时调参浮窗工厂源码（`createCosmicControlPanel(deps)`）。
 * - 呼出方式：Cmd+Shift+G / Ctrl+Shift+G 快捷键 + 状态栏右下角极简 `✦` 星光按钮；
 * - 顶部 3 套一键场景预设（「全效炫酷」/「极简办公」/「省电模式」）；
 * - 分区实时滑块/开关直接驱动 `controller.applyConfig()` 实现 <5ms 热刷新与 localStorage 持久化；
 * - 底部提供「复制 JSONC 配置」（带完整中文注释）与「恢复文件默认」，深浅主题自适应，点击遮罩或 Esc 关闭。
 * @returns {string} 可内嵌到浏览器控制器脚本中的工厂函数源码。
 */
export function buildControlPanelHelperSource() {
  return `
    /**
     * 创建 Cosmic Horizon 实时可视化调参浮窗与状态栏入口控制器。
     * @param {Record<string, unknown>} deps 控制器注入的配置读写、主题检测与预设应用回调。
     * @returns {{ open: () => void, close: () => void, toggle: () => void, syncFromConfig: (cfg: Record<string, unknown>) => void, syncTheme: () => void, getState: () => Record<string, unknown>, dispose: () => void }} 浮窗控制器。
     */
    const createCosmicControlPanel = (deps) => {
      const PANEL_ID = deps.panelId;
      const TRIGGER_ID = deps.triggerId;
      const STYLE_ID = deps.styleId;
      const isThemeBackgroundActive = deps.isThemeBackgroundActive;
      const getConfig = deps.getConfig;
      const hasLiveOverrides = deps.hasLiveOverrides;
      const onApplyConfig = deps.onApplyConfig;
      const onApplyPreset = deps.onApplyPreset;
      const onResetToFile = deps.onResetToFile;
      const onExportJsonc = deps.onExportJsonc;

      let disposed = false;
      let isOpen = false;
      let styleEl = null;
      let triggerBtn = null;
      let overlayEl = null;
      let panelEl = null;
      let statusBadgeEl = null;
      let copyBtnEl = null;
      let copyFeedbackTimer = null;
      let bindings = [];

      /**
       * 生成调参浮窗与状态栏星光入口的独立作用域样式（自动适配深浅主题，绝不污染宿主样式）。
       * @returns {string} CSS 文本。
       */
      const buildPanelCss = () => [
        "#" + TRIGGER_ID + " {",
        "  position: fixed;",
        "  right: 8px;",
        "  bottom: 2px;",
        "  z-index: 58;",
        "  width: 24px;",
        "  height: 20px;",
        "  display: none;",
        "  align-items: center;",
        "  justify-content: center;",
        "  border-radius: 6px;",
        "  border: 1px solid color-mix(in srgb, var(--cosmic-aurora-1, #38bdf8) 32%, transparent);",
        "  background: color-mix(in srgb, var(--card, #101726) 55%, transparent);",
        "  color: var(--cosmic-aurora-1, #38bdf8);",
        "  font-size: 12px;",
        "  line-height: 1;",
        "  cursor: pointer;",
        "  user-select: none;",
        "  backdrop-filter: blur(8px);",
        "  -webkit-backdrop-filter: blur(8px);",
        "  box-shadow: 0 0 10px -3px color-mix(in srgb, var(--cosmic-aurora-1, #38bdf8) 55%, transparent);",
        "  transition: transform 0.16s ease, box-shadow 0.2s ease, background-color 0.2s ease;",
        "}",
        "#" + TRIGGER_ID + ":hover {",
        "  transform: scale(1.08);",
        "  background: color-mix(in srgb, var(--cosmic-aurora-1, #38bdf8) 22%, var(--card, #101726));",
        "  box-shadow: 0 0 14px -1px color-mix(in srgb, var(--cosmic-aurora-1, #38bdf8) 75%, transparent);",
        "}",
        ":root[data-theme-background]:not(.dark) #" + TRIGGER_ID + " {",
        "  background: rgba(255, 255, 255, 0.78);",
        "  color: #4338ca;",
        "  border-color: rgba(67, 56, 202, 0.28);",
        "}",
        "#" + PANEL_ID + " {",
        "  position: fixed;",
        "  inset: 0;",
        "  z-index: 95;",
        "  display: none;",
        "  align-items: flex-end;",
        "  justify-content: flex-end;",
        "  padding: 16px 16px 34px;",
        "  background: rgba(4, 7, 15, 0.28);",
        "  font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'PingFang SC', sans-serif;",
        "  font-size: 12px;",
        "  line-height: 1.4;",
        "}",
        ":root[data-theme-background]:not(.dark) #" + PANEL_ID + " {",
        "  background: rgba(15, 23, 42, 0.14);",
        "}",
        "#" + PANEL_ID + "[data-open='true'] {",
        "  display: flex;",
        "}",
        "#" + PANEL_ID + " .ocp-card {",
        "  width: 392px;",
        "  max-width: calc(100vw - 32px);",
        "  max-height: min(78vh, 660px);",
        "  display: flex;",
        "  flex-direction: column;",
        "  border-radius: 16px;",
        "  overflow: hidden;",
        "  color: var(--foreground, #e6edf7);",
        "  background: color-mix(in srgb, var(--card, #101726) 84%, transparent);",
        "  border: 1px solid color-mix(in srgb, var(--cosmic-aurora-1, #38bdf8) 38%, rgba(148,163,184,0.22));",
        "  backdrop-filter: blur(20px) saturate(145%);",
        "  -webkit-backdrop-filter: blur(20px) saturate(145%);",
        "  box-shadow: inset 0 1px 0 rgba(255,255,255,0.14), 0 22px 60px -16px rgba(0,0,0,0.62), 0 0 32px -10px color-mix(in srgb, var(--cosmic-aurora-1, #38bdf8) 36%, transparent);",
        "}",
        ":root[data-theme-background]:not(.dark) #" + PANEL_ID + " .ocp-card {",
        "  color: #0f172a;",
        "  background: rgba(255, 255, 255, 0.88);",
        "  border-color: rgba(67, 56, 202, 0.24);",
        "  box-shadow: inset 0 1px 0 rgba(255,255,255,0.9), 0 18px 48px -14px rgba(15,23,42,0.22), 0 0 24px -10px rgba(2,132,199,0.24);",
        "}",
        "#" + PANEL_ID + " .ocp-head {",
        "  display: flex;",
        "  align-items: center;",
        "  justify-content: space-between;",
        "  gap: 8px;",
        "  padding: 12px 14px 10px;",
        "  border-bottom: 1px solid color-mix(in srgb, var(--border, rgba(148,163,184,0.2)) 80%, transparent);",
        "}",
        "#" + PANEL_ID + " .ocp-title-wrap { display: flex; align-items: center; gap: 7px; min-width: 0; }",
        "#" + PANEL_ID + " .ocp-title { font-size: 13px; font-weight: 600; letter-spacing: -0.01em; }",
        "#" + PANEL_ID + " .ocp-badge {",
        "  font-size: 10px;",
        "  padding: 1px 6px;",
        "  border-radius: 999px;",
        "  background: color-mix(in srgb, var(--cosmic-aurora-1, #38bdf8) 18%, transparent);",
        "  color: var(--cosmic-aurora-1, #38bdf8);",
        "  white-space: nowrap;",
        "}",
        "#" + PANEL_ID + " .ocp-close {",
        "  border: none; background: transparent; color: inherit; opacity: 0.7;",
        "  width: 24px; height: 24px; border-radius: 6px; cursor: pointer; font-size: 14px;",
        "  display: inline-flex; align-items: center; justify-content: center;",
        "}",
        "#" + PANEL_ID + " .ocp-close:hover { opacity: 1; background: color-mix(in srgb, var(--foreground, #e6edf7) 10%, transparent); }",
        "#" + PANEL_ID + " .ocp-presets {",
        "  display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px;",
        "  padding: 10px 14px 8px;",
        "  border-bottom: 1px solid color-mix(in srgb, var(--border, rgba(148,163,184,0.18)) 65%, transparent);",
        "}",
        "#" + PANEL_ID + " .ocp-preset-btn {",
        "  appearance: none; border-radius: 8px; padding: 6px 8px; font-size: 11.5px; font-weight: 500;",
        "  cursor: pointer; color: inherit;",
        "  background: color-mix(in srgb, var(--foreground, #e6edf7) 7%, transparent);",
        "  border: 1px solid color-mix(in srgb, var(--border, rgba(148,163,184,0.22)) 90%, transparent);",
        "  transition: background-color 0.16s ease, border-color 0.16s ease, transform 0.14s ease;",
        "}",
        "#" + PANEL_ID + " .ocp-preset-btn:hover {",
        "  background: color-mix(in srgb, var(--cosmic-aurora-1, #38bdf8) 18%, transparent);",
        "  border-color: color-mix(in srgb, var(--cosmic-aurora-1, #38bdf8) 52%, transparent);",
        "  transform: translateY(-0.5px);",
        "}",
        "#" + PANEL_ID + " .ocp-body {",
        "  flex: 1 1 auto; overflow-y: auto; padding: 10px 14px 12px; display: flex; flex-direction: column; gap: 12px;",
        "}",
        "#" + PANEL_ID + " .ocp-section { display: flex; flex-direction: column; gap: 7px; }",
        "#" + PANEL_ID + " .ocp-sec-title {",
        "  font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em;",
        "  opacity: 0.68; margin-bottom: 1px;",
        "}",
        "#" + PANEL_ID + " .ocp-row {",
        "  display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 24px;",
        "}",
        "#" + PANEL_ID + " .ocp-label { font-size: 12px; opacity: 0.92; white-space: nowrap; }",
        "#" + PANEL_ID + " .ocp-slider-wrap { display: flex; align-items: center; gap: 8px; flex: 0 0 186px; }",
        "#" + PANEL_ID + " .ocp-slider { flex: 1; accent-color: var(--cosmic-aurora-1, #38bdf8); cursor: pointer; margin: 0; }",
        "#" + PANEL_ID + " .ocp-val { width: 40px; text-align: right; font-variant-numeric: tabular-nums; font-size: 11px; opacity: 0.78; }",
        "#" + PANEL_ID + " .ocp-seg-group { display: inline-flex; gap: 4px; flex-wrap: wrap; justify-content: flex-end; }",
        "#" + PANEL_ID + " .ocp-seg-btn {",
        "  appearance: none; border-radius: 6px; padding: 3px 8px; font-size: 11px; cursor: pointer; color: inherit;",
        "  background: color-mix(in srgb, var(--foreground, #e6edf7) 6%, transparent);",
        "  border: 1px solid color-mix(in srgb, var(--border, rgba(148,163,184,0.2)) 80%, transparent);",
        "  transition: background-color 0.14s ease, border-color 0.14s ease;",
        "}",
        "#" + PANEL_ID + " .ocp-seg-btn[data-active='true'] {",
        "  background: color-mix(in srgb, var(--cosmic-aurora-1, #38bdf8) 26%, transparent);",
        "  border-color: color-mix(in srgb, var(--cosmic-aurora-1, #38bdf8) 68%, transparent);",
        "  font-weight: 600;",
        "}",
        "#" + PANEL_ID + " .ocp-toggles { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px 10px; }",
        "#" + PANEL_ID + " .ocp-toggle-item {",
        "  display: flex; align-items: center; justify-content: space-between; gap: 6px;",
        "  padding: 4px 8px; border-radius: 7px; cursor: pointer; user-select: none;",
        "  background: color-mix(in srgb, var(--foreground, #e6edf7) 5%, transparent);",
        "}",
        "#" + PANEL_ID + " .ocp-toggle-item span { font-size: 11.5px; }",
        "#" + PANEL_ID + " .ocp-toggle-item input { accent-color: var(--cosmic-aurora-1, #38bdf8); cursor: pointer; margin: 0; }",
        "#" + PANEL_ID + " .ocp-foot {",
        "  display: flex; align-items: center; justify-content: space-between; gap: 8px;",
        "  padding: 10px 14px;",
        "  border-top: 1px solid color-mix(in srgb, var(--border, rgba(148,163,184,0.2)) 80%, transparent);",
        "}",
        "#" + PANEL_ID + " .ocp-btn {",
        "  appearance: none; flex: 1; border-radius: 8px; padding: 6px 10px; font-size: 11.5px; font-weight: 500; cursor: pointer;",
        "  color: inherit; background: color-mix(in srgb, var(--foreground, #e6edf7) 8%, transparent);",
        "  border: 1px solid color-mix(in srgb, var(--border, rgba(148,163,184,0.24)) 90%, transparent);",
        "  transition: background-color 0.16s ease, border-color 0.16s ease;",
        "}",
        "#" + PANEL_ID + " .ocp-btn-primary {",
        "  background: color-mix(in srgb, var(--cosmic-aurora-1, #38bdf8) 24%, transparent);",
        "  border-color: color-mix(in srgb, var(--cosmic-aurora-1, #38bdf8) 58%, transparent);",
        "}",
        "#" + PANEL_ID + " .ocp-btn:hover { background: color-mix(in srgb, var(--cosmic-aurora-1, #38bdf8) 32%, transparent); }",
      ].join("\\n");

      /**
       * 按点分路径读取嵌套配置值（如 "composerStyle.opacity"）。
       * @param {Record<string, unknown>} obj 配置对象。
       * @param {string} pathStr 点分属性路径。
       * @returns {unknown} 属性值。
       */
      const getByPath = (obj, pathStr) => {
        const parts = pathStr.split(".");
        let cur = obj;
        for (const p of parts) {
          if (!cur || typeof cur !== "object") {
            return undefined;
          }
          cur = cur[p];
        }
        return cur;
      };

      /**
       * 按点分路径不可变克隆并更新配置值，返回可直接送入 applyConfig 的新配置对象。
       * @param {Record<string, unknown>} obj 原配置对象。
       * @param {string} pathStr 点分属性路径。
       * @param {unknown} val 新值。
       * @returns {Record<string, unknown>} 更新后的新配置对象。
       */
      const setByPathImmutable = (obj, pathStr, val) => {
        const parts = pathStr.split(".");
        if (parts.length === 1) {
          return { ...obj, [parts[0]]: val };
        }
        const [head, tail] = parts;
        const nested = obj[head] && typeof obj[head] === "object" ? obj[head] : {};
        return {
          ...obj,
          [head]: {
            ...nested,
            [tail]: val,
          },
        };
      };

      /**
       * 根据当前配置刷新全部浮窗控件显示值与状态徽标。
       * @param {Record<string, unknown>} cfg 当前生效配置。
       * @returns {void}
       */
      const syncFromConfig = (cfg) => {
        if (disposed) {
          return;
        }
        syncTriggerVisibility(cfg);
        if (statusBadgeEl) {
          statusBadgeEl.textContent = hasLiveOverrides() ? "实时已改 · Cmd+Shift+G" : "同步自 config.json";
        }
        for (const b of bindings) {
          const val = getByPath(cfg, b.path);
          if (b.kind === "slider") {
            b.input.value = String(val ?? 0);
            b.valueEl.textContent = b.format(Number(val ?? 0));
          } else if (b.kind === "toggle") {
            b.input.checked = Boolean(val);
          } else if (b.kind === "segment") {
            for (const btn of b.buttons) {
              btn.setAttribute("data-active", String(btn.getAttribute("data-value") === String(val)));
            }
          }
        }
      };

      /**
       * 同步状态栏右下角 ✦ 星光触发按钮的显示与垂直位置。
       * @param {Record<string, unknown>} [cfgOverride] 可选配置对象。
       * @returns {void}
       */
      const syncTriggerVisibility = (cfgOverride) => {
        if (disposed) {
          return;
        }
        const cfg = cfgOverride || getConfig();
        const showBtn = Boolean(
          isThemeBackgroundActive() &&
          cfg.controlPanel &&
          cfg.controlPanel.enabled &&
          cfg.controlPanel.showTriggerButton
        );
        if (showBtn) {
          document.documentElement.setAttribute("data-cosmic-panel-trigger", "true");
        } else {
          document.documentElement.removeAttribute("data-cosmic-panel-trigger");
        }
        if (triggerBtn) {
          triggerBtn.style.display = showBtn ? "inline-flex" : "none";
          if (showBtn) {
            const bar = document.querySelector("[data-orca-status-bar]");
            const barRect = bar ? bar.getBoundingClientRect() : null;
            if (barRect && barRect.height >= 16 && barRect.bottom > 0) {
              triggerBtn.style.bottom = Math.max(2, Math.round(window.innerHeight - barRect.bottom + (barRect.height - 20) * 0.5)) + "px";
            } else {
              triggerBtn.style.bottom = "10px";
            }
          }
        }
      };

      /**
       * 构造单个区块容器并附加标题。
       * @param {string} title 分区中文标题。
       * @returns {HTMLDivElement} 区块元素。
       */
      const makeSection = (title) => {
        const sec = document.createElement("div");
        sec.className = "ocp-section";
        const heading = document.createElement("div");
        heading.className = "ocp-sec-title";
        heading.textContent = title;
        sec.appendChild(heading);
        return sec;
      };

      /**
       * 向区块添加一个带实时数值显示的滑块行。
       * @param {HTMLElement} parent 父容器。
       * @param {{ label: string, path: string, min: number, max: number, step: number, format: (v: number) => string }} spec 滑块规格。
       * @returns {void}
       */
      const addSlider = (parent, spec) => {
        const row = document.createElement("div");
        row.className = "ocp-row";
        const label = document.createElement("span");
        label.className = "ocp-label";
        label.textContent = spec.label;
        const wrap = document.createElement("div");
        wrap.className = "ocp-slider-wrap";
        const input = document.createElement("input");
        input.type = "range";
        input.className = "ocp-slider";
        input.min = String(spec.min);
        input.max = String(spec.max);
        input.step = String(spec.step);
        input.setAttribute("data-cosmic-control-path", spec.path);
        const valueEl = document.createElement("span");
        valueEl.className = "ocp-val";
        input.addEventListener("input", () => {
          const num = Number(input.value);
          valueEl.textContent = spec.format(num);
          const next = setByPathImmutable(getConfig(), spec.path, num);
          onApplyConfig(next, { persist: true });
        });
        wrap.appendChild(input);
        wrap.appendChild(valueEl);
        row.appendChild(label);
        row.appendChild(wrap);
        parent.appendChild(row);
        bindings.push({ kind: "slider", path: spec.path, input, valueEl, format: spec.format });
      };

      /**
       * 向区块添加一个分段枚举选择行。
       * @param {HTMLElement} parent 父容器。
       * @param {{ label: string, path: string, options: Array<{ value: string, label: string }> }} spec 分段控件规格。
       * @returns {void}
       */
      const addSegment = (parent, spec) => {
        const row = document.createElement("div");
        row.className = "ocp-row";
        const label = document.createElement("span");
        label.className = "ocp-label";
        label.textContent = spec.label;
        const grp = document.createElement("div");
        grp.className = "ocp-seg-group";
        const buttons = [];
        for (const opt of spec.options) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "ocp-seg-btn";
          btn.textContent = opt.label;
          btn.setAttribute("data-value", opt.value);
          btn.setAttribute("data-cosmic-control-path", spec.path);
          btn.addEventListener("click", () => {
            const next = setByPathImmutable(getConfig(), spec.path, opt.value);
            onApplyConfig(next, { persist: true });
          });
          grp.appendChild(btn);
          buttons.push(btn);
        }
        row.appendChild(label);
        row.appendChild(grp);
        parent.appendChild(row);
        bindings.push({ kind: "segment", path: spec.path, buttons });
      };

      /**
       * 向区块添加双列开关网格。
       * @param {HTMLElement} parent 父容器。
       * @param {Array<{ label: string, path: string }>} items 开关列表。
       * @returns {void}
       */
      const addToggleGrid = (parent, items) => {
        const grid = document.createElement("div");
        grid.className = "ocp-toggles";
        for (const item of items) {
          const lbl = document.createElement("label");
          lbl.className = "ocp-toggle-item";
          const txt = document.createElement("span");
          txt.textContent = item.label;
          const input = document.createElement("input");
          input.type = "checkbox";
          input.setAttribute("data-cosmic-control-path", item.path);
          input.addEventListener("change", () => {
            const next = setByPathImmutable(getConfig(), item.path, input.checked);
            onApplyConfig(next, { persist: true });
          });
          lbl.appendChild(txt);
          lbl.appendChild(input);
          grid.appendChild(lbl);
          bindings.push({ kind: "toggle", path: item.path, input });
        }
        parent.appendChild(grid);
      };

      /**
       * 将 JSONC 配置文本安全写入剪贴板（优先原生 Orca API / Clipboard API，兜底隐藏 textarea）。
       * @param {string} text 待复制 JSONC 文本。
       * @returns {Promise<boolean>} 是否复制成功。
       */
      const copyTextSafely = async (text) => {
        try {
          if (window.api && window.api.ui && typeof window.api.ui.writeClipboardText === "function") {
            await window.api.ui.writeClipboardText(text);
            return true;
          }
        } catch {
          // 回退标准剪贴板 API
        }
        try {
          if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
            await navigator.clipboard.writeText(text);
            return true;
          }
        } catch {
          // 回退 execCommand
        }
        try {
          const ta = document.createElement("textarea");
          ta.value = text;
          ta.style.cssText = "position:fixed;top:-9999px;left:-9999px;opacity:0;";
          document.body.appendChild(ta);
          ta.select();
          const ok = document.execCommand("copy");
          ta.remove();
          return ok;
        } catch {
          return false;
        }
      };

      /**
       * 挂载调参浮窗样式、状态栏星光按钮与完整交互 DOM。
       * @returns {void}
       */
      const ensureMounted = () => {
        if (disposed || !document.body) {
          return;
        }

        const staleStyle = document.getElementById(STYLE_ID);
        if (staleStyle) {
          staleStyle.remove();
        }
        styleEl = document.createElement("style");
        styleEl.id = STYLE_ID;
        styleEl.textContent = buildPanelCss();
        (document.head || document.documentElement).appendChild(styleEl);

        const staleTrigger = document.getElementById(TRIGGER_ID);
        if (staleTrigger) {
          staleTrigger.remove();
        }
        triggerBtn = document.createElement("button");
        triggerBtn.id = TRIGGER_ID;
        triggerBtn.type = "button";
        triggerBtn.title = "Cosmic Horizon 实时调参（Cmd+Shift+G）";
        triggerBtn.setAttribute("aria-label", "Cosmic Horizon 实时调参");
        triggerBtn.textContent = "✦";
        triggerBtn.addEventListener("click", () => toggle());
        document.body.appendChild(triggerBtn);

        const stalePanel = document.getElementById(PANEL_ID);
        if (stalePanel) {
          stalePanel.remove();
        }
        overlayEl = document.createElement("div");
        overlayEl.id = PANEL_ID;
        overlayEl.setAttribute("role", "dialog");
        overlayEl.setAttribute("aria-label", "Cosmic Horizon 实时调参面板");
        overlayEl.setAttribute("data-open", "false");
        overlayEl.addEventListener("mousedown", (ev) => {
          // 点击半透明背景遮罩空白处自动收起浮窗
          if (ev.target === overlayEl) {
            close();
          }
        });

        panelEl = document.createElement("div");
        panelEl.className = "ocp-card";

        // 头部栏
        const head = document.createElement("div");
        head.className = "ocp-head";
        const titleWrap = document.createElement("div");
        titleWrap.className = "ocp-title-wrap";
        const title = document.createElement("span");
        title.className = "ocp-title";
        title.textContent = "✦ Cosmic 实时控制台";
        statusBadgeEl = document.createElement("span");
        statusBadgeEl.className = "ocp-badge";
        titleWrap.appendChild(title);
        titleWrap.appendChild(statusBadgeEl);
        const closeBtn = document.createElement("button");
        closeBtn.type = "button";
        closeBtn.className = "ocp-close";
        closeBtn.setAttribute("aria-label", "关闭调参浮窗");
        closeBtn.textContent = "✕";
        closeBtn.addEventListener("click", () => close());
        head.appendChild(titleWrap);
        head.appendChild(closeBtn);
        panelEl.appendChild(head);

        // 顶部 3 套一键预设
        const presetsRow = document.createElement("div");
        presetsRow.className = "ocp-presets";
        const presetSpecs = [
          { id: "full", label: "✦ 全效炫酷" },
          { id: "minimal", label: "◇ 极简办公" },
          { id: "powersave", label: "⚡ 省电模式" },
        ];
        for (const ps of presetSpecs) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "ocp-preset-btn";
          btn.setAttribute("data-cosmic-preset", ps.id);
          btn.textContent = ps.label;
          btn.addEventListener("click", () => onApplyPreset(ps.id));
          presetsRow.appendChild(btn);
        }
        panelEl.appendChild(presetsRow);

        // 滚动控件主区
        const body = document.createElement("div");
        body.className = "ocp-body";
        const fmtPct = (v) => Math.round(v * 100) + "%";
        const fmtPx = (v) => Math.round(v) + "px";

        // 分区 1：全局透度
        const sOpacity = makeSection("全局透度");
        addSlider(sOpacity, { label: "聊天画布遮罩", path: "chatOverlayOpacity", min: 0, max: 0.6, step: 0.02, format: fmtPct });
        addSlider(sOpacity, { label: "侧栏与顶底栏", path: "sidebarOverlayOpacity", min: 0, max: 0.6, step: 0.02, format: fmtPct });
        addSlider(sOpacity, { label: "设置/二级页", path: "pageOverlayOpacity", min: 0, max: 0.6, step: 0.02, format: fmtPct });
        addSlider(sOpacity, { label: "卡片底色透度", path: "cardOverlayOpacity", min: 0, max: 0.85, step: 0.05, format: fmtPct });
        addSlider(sOpacity, { label: "全局毛玻璃", path: "backdropBlurPx", min: 0, max: 24, step: 1, format: fmtPx });
        body.appendChild(sOpacity);

        // 分区 2：输入框上沿动态舞台
        const sStage = makeSection("输入框上沿舞台");
        addSegment(sStage, {
          label: "舞台模式",
          path: "composerTopWidget.mode",
          options: [
            { value: "pet", label: "宠物" },
            { value: "comet", label: "彗星" },
            { value: "waveform", label: "声波" },
            { value: "none", label: "关闭" },
          ],
        });
        addSlider(sStage, { label: "宠物尺寸", path: "composerTopWidget.size", min: 32, max: 96, step: 2, format: fmtPx });
        addSlider(sStage, { label: "巡游速率", path: "composerTopWidget.speed", min: 0.3, max: 2.5, step: 0.1, format: (v) => v.toFixed(1) + "x" });
        addToggleGrid(sStage, [
          { label: "跟随打字光标", path: "composerTopWidget.followCaret" },
          { label: "宠物鼠标互动", path: "composerTopWidget.interactive" },
          { label: "双击切模式彩蛋", path: "composerTopWidget.modeCycleEasterEgg" },
          { label: "状态微泡提示", path: "composerTopWidget.statusBubbles" },
          { label: "隐藏原生宠物", path: "composerTopWidget.hideNativePet" },
        ]);
        body.appendChild(sStage);

        // 分区 3：输入框极光与思考态
        const sComposer = makeSection("输入框与思考态");
        addSegment(sComposer, {
          label: "思考态配色",
          path: "composerStyle.thinkingTheme",
          options: [
            { value: "deepspace", label: "深空青紫" },
            { value: "nebula", label: "星云紫金" },
            { value: "emerald", label: "翡翠跃迁" },
          ],
        });
        addSlider(sComposer, { label: "玻璃不透明度", path: "composerStyle.opacity", min: 0.1, max: 0.85, step: 0.02, format: fmtPct });
        addSlider(sComposer, { label: "磨砂模糊", path: "composerStyle.blurPx", min: 0, max: 28, step: 1, format: fmtPx });
        addToggleGrid(sComposer, [
          { label: "输入框美化", path: "composerStyle.enabled" },
          { label: "打字充能脉冲", path: "composerStyle.typingEffect" },
          { label: "光标星尘火花", path: "composerStyle.typingSparks" },
          { label: "AI 思考动效", path: "composerStyle.thinkingEffect" },
          { label: "答完翡翠微闪", path: "composerStyle.completionPulse" },
        ]);
        body.appendChild(sComposer);

        // 分区 4：用户消息气泡
        const sBubble = makeSection("用户消息气泡");
        addSlider(sBubble, { label: "气泡玻璃透度", path: "userMessageStyle.opacity", min: 0.05, max: 0.75, step: 0.02, format: fmtPct });
        addToggleGrid(sBubble, [
          { label: "气泡星际玻璃", path: "userMessageStyle.enabled" },
          { label: "极光渐变描边", path: "userMessageStyle.auroraBorder" },
          { label: "全部气泡缓动", path: "userMessageStyle.animatedBorder" },
          { label: "新消息入场光", path: "userMessageStyle.enterEffect" },
          { label: "悬停星光斜扫", path: "userMessageStyle.hoverSweep" },
        ]);
        body.appendChild(sBubble);

        // 分区 5：鼠标交互与背景视频
        const sMouse = makeSection("鼠标交互与背景动画");
        addSegment(sMouse, {
          label: "失焦视频策略",
          path: "backgroundAnimationMode",
          options: [
            { value: "always", label: "始终播放" },
            { value: "visible", label: "仅可见" },
            { value: "native", label: "原生" },
          ],
        });
        addSlider(sMouse, { label: "鼠标特效强度", path: "mouseEffects.intensity", min: 0.2, max: 2.0, step: 0.1, format: (v) => v.toFixed(1) + "x" });
        addToggleGrid(sMouse, [
          { label: "鼠标特效总控", path: "mouseEffects.enabled" },
          { label: "彗星尾迹", path: "mouseEffects.cometTrail" },
          { label: "星座连线", path: "mouseEffects.constellation" },
          { label: "点击引力波", path: "mouseEffects.gravityRipple" },
          { label: "背景微视差", path: "mouseEffects.parallax" },
        ]);
        body.appendChild(sMouse);

        // 分区 6：性能与视觉收口
        const sPerf = makeSection("性能续航与细节收口");
        addSlider(sPerf, { label: "画布最大 DPR", path: "performance.maxDpr", min: 1, max: 2, step: 0.25, format: (v) => v.toFixed(2) + "x" });
        addToggleGrid(sPerf, [
          { label: "离屏气泡暂停", path: "performance.pauseOffscreenBubbles" },
          { label: "低功耗模式", path: "performance.lowPowerMode" },
          { label: "侧栏选中卡透光", path: "visualPolish.translucentActiveCard" },
          { label: "代码块透光玻璃", path: "visualPolish.translucentCode" },
          { label: "状态栏 ✦ 入口", path: "controlPanel.showTriggerButton" },
        ]);
        body.appendChild(sPerf);

        panelEl.appendChild(body);

        // 底部操作栏：复制带注释 JSONC 与恢复文件默认
        const foot = document.createElement("div");
        foot.className = "ocp-foot";
        copyBtnEl = document.createElement("button");
        copyBtnEl.type = "button";
        copyBtnEl.className = "ocp-btn ocp-btn-primary";
        copyBtnEl.setAttribute("data-cosmic-action", "copy-jsonc");
        copyBtnEl.textContent = "复制 JSONC 配置";
        copyBtnEl.addEventListener("click", async () => {
          const jsoncText = onExportJsonc();
          const ok = await copyTextSafely(jsoncText);
          copyBtnEl.textContent = ok ? "✓ 已复制带注释 JSONC" : "复制失败（请用控制台导出）";
          if (copyFeedbackTimer) {
            window.clearTimeout(copyFeedbackTimer);
          }
          copyFeedbackTimer = window.setTimeout(() => {
            copyFeedbackTimer = null;
            if (copyBtnEl) {
              copyBtnEl.textContent = "复制 JSONC 配置";
            }
          }, 1800);
        });

        const resetBtn = document.createElement("button");
        resetBtn.type = "button";
        resetBtn.className = "ocp-btn";
        resetBtn.setAttribute("data-cosmic-action", "reset-file");
        resetBtn.textContent = "恢复文件默认";
        resetBtn.addEventListener("click", () => onResetToFile());

        foot.appendChild(copyBtnEl);
        foot.appendChild(resetBtn);
        panelEl.appendChild(foot);

        overlayEl.appendChild(panelEl);
        document.body.appendChild(overlayEl);
        syncFromConfig(getConfig());
      };

      /**
       * 打开实时调参浮窗。
       * @returns {void}
       */
      const open = () => {
        if (disposed || !isThemeBackgroundActive()) {
          return;
        }
        const cfg = getConfig();
        if (!cfg.controlPanel || !cfg.controlPanel.enabled) {
          return;
        }
        if (!overlayEl) {
          ensureMounted();
        }
        isOpen = true;
        if (overlayEl) {
          overlayEl.setAttribute("data-open", "true");
        }
        syncFromConfig(cfg);
      };

      /**
       * 关闭实时调参浮窗。
       * @returns {void}
       */
      const close = () => {
        isOpen = false;
        if (overlayEl) {
          overlayEl.setAttribute("data-open", "false");
        }
      };

      /**
       * 切换调参浮窗显隐。
       * @returns {void}
       */
      const toggle = () => {
        if (isOpen) {
          close();
        } else {
          open();
        }
      };

      /**
       * 捕获全局快捷键 Cmd+Shift+G / Ctrl+Shift+G 与 Esc 关闭逻辑。
       * @param {KeyboardEvent} e 键盘事件。
       * @returns {void}
       */
      const onGlobalKeyDown = (e) => {
        if (disposed) {
          return;
        }
        if (isOpen && e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          close();
          return;
        }
        const cfg = getConfig();
        if (!isThemeBackgroundActive() || !cfg.controlPanel || !cfg.controlPanel.enabled) {
          return;
        }
        const isToggleChord =
          e.shiftKey &&
          !e.altKey &&
          (e.metaKey !== e.ctrlKey) &&
          typeof e.key === "string" &&
          e.key.toLowerCase() === "g";
        if (isToggleChord) {
          e.preventDefault();
          e.stopPropagation();
          toggle();
        }
      };

      /**
       * 响应主题切换与窗口缩放。
       * @returns {void}
       */
      const syncTheme = () => {
        if (disposed) {
          return;
        }
        if (!isThemeBackgroundActive() && isOpen) {
          close();
        }
        syncTriggerVisibility();
      };

      /**
       * 彻底释放浮窗 DOM、样式节点、快捷键与定时器。
       * @returns {void}
       */
      const dispose = () => {
        if (disposed) {
          return;
        }
        disposed = true;
        isOpen = false;
        if (copyFeedbackTimer) {
          window.clearTimeout(copyFeedbackTimer);
          copyFeedbackTimer = null;
        }
        window.removeEventListener("keydown", onGlobalKeyDown, true);
        window.removeEventListener("resize", syncTheme);
        document.documentElement.removeAttribute("data-cosmic-panel-trigger");
        if (overlayEl && overlayEl.parentNode) {
          overlayEl.remove();
        }
        if (triggerBtn && triggerBtn.parentNode) {
          triggerBtn.remove();
        }
        if (styleEl && styleEl.parentNode) {
          styleEl.remove();
        }
        overlayEl = null;
        panelEl = null;
        triggerBtn = null;
        styleEl = null;
        statusBadgeEl = null;
        copyBtnEl = null;
        bindings = [];
      };

      /**
       * 返回浮窗只读状态快照。
       * @returns {Record<string, unknown>} 浮窗诊断信息。
       */
      const getState = () => ({
        open: isOpen,
        mounted: Boolean(overlayEl && overlayEl.isConnected),
        triggerVisible: Boolean(triggerBtn && triggerBtn.isConnected && triggerBtn.style.display !== "none"),
      });

      window.addEventListener("keydown", onGlobalKeyDown, true);
      window.addEventListener("resize", syncTheme, { passive: true });
      if (document.body) {
        ensureMounted();
      } else {
        document.addEventListener("DOMContentLoaded", ensureMounted, { once: true });
      }

      return {
        open,
        close,
        toggle,
        syncFromConfig,
        syncTheme,
        getState,
        dispose,
      };
    };
`;
}
