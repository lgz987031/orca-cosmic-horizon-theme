//
//  cdpInjector.mjs
//  orca-cosmic-horizon-theme
//
//  Created by lgz987031 on 2026/12/29.
//

import { buildStyleInjectionScript, COSMIC_STYLE_ELEMENT_ID } from "./fullbleedCss.mjs";

const ORCA_RENDERER_HTML_RE = /\/(?:index|space|popout)\.html(?:[?#]|$)/i;

/**
 * 极简 CDP 客户端，复用 Node 22+ 原生 WebSocket 实现零外部依赖的调试指令收发。
 */
export class CosmicCdpClient {
  /**
   * 构造 CDP 客户端实例。
   * @param {string} wsUrl 目标页面的 WebSocket 调试地址。
   */
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.nextId = 1;
    this.pending = new Map();
    this.ws = null;
  }

  /**
   * 建立与目标页面的 WebSocket 连接。
   * @param {number} [timeoutMs] 连接超时时间（毫秒）。
   * @returns {Promise<void>} 连接建立后 resolve。
   */
  async connect(timeoutMs = 5000) {
    await new Promise((resolve, reject) => {
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      const timer = setTimeout(() => {
        ws.close();
        reject(new Error(`CDP WebSocket connect timed out (${timeoutMs}ms): ${this.wsUrl}`));
      }, timeoutMs);

      ws.addEventListener("open", () => {
        clearTimeout(timer);
        resolve();
      });
      ws.addEventListener("error", (err) => {
        clearTimeout(timer);
        reject(err instanceof Error ? err : new Error("CDP WebSocket connection error"));
      });
      ws.addEventListener("message", (event) => {
        // 解析并按请求 ID 分发 CDP 响应
        const msg = JSON.parse(String(event.data));
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve: res, reject: rej, timer: reqTimer } = this.pending.get(msg.id);
          clearTimeout(reqTimer);
          this.pending.delete(msg.id);
          if (msg.error) {
            rej(new Error(`CDP ${msg.error.code}: ${msg.error.message}`));
          } else {
            res(msg.result);
          }
        }
      });
    });
  }

  /**
   * 发送一条 CDP 命令并等待响应。
   * @param {string} method CDP 协议方法名。
   * @param {Record<string, unknown>} [params] 命令参数对象。
   * @param {number} [timeoutMs] 单次命令超时时间（毫秒）。
   * @returns {Promise<Record<string, unknown>>} 命令返回结果。
   */
  send(method, params = {}, timeoutMs = 5000) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP command timed out (${method})`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  /**
   * 安全关闭底层 WebSocket 连接并清理悬挂回调。
   * @returns {void}
   */
  close() {
    for (const { reject, timer } of this.pending.values()) {
      clearTimeout(timer);
      reject(new Error("CDP client closed"));
    }
    this.pending.clear();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // 忽略已关闭状态的重复关闭异常
      }
      this.ws = null;
    }
  }
}

/**
 * 判断一个 CDP target 是否属于 Orca 主/空间/弹出渲染窗口（排除 DevTools、悬浮宠物窗与内置浏览器页）。
 * @param {Record<string, unknown>} target `/json/list` 返回的单个 target 对象。
 * @returns {boolean} 是否应注入全窗透明样式。
 */
export function isOrcaRendererTarget(target) {
  if (!target || target.type !== "page" || typeof target.webSocketDebuggerUrl !== "string") {
    return false;
  }
  const url = typeof target.url === "string" ? target.url : "";
  if (!url || url.startsWith("devtools://") || url.startsWith("chrome-extension://")) {
    return false;
  }
  // 匹配打包后的 file://.../out/renderer/{index,space,popout}.html，或本地开发服务器地址
  if (url.startsWith("file://") || url.startsWith("http://127.0.0.1") || url.startsWith("http://localhost")) {
    return ORCA_RENDERER_HTML_RE.test(url);
  }
  return false;
}

/**
 * 查询本机回环调试端口上的全部页面 targets。
 * @param {number} port 本机回环调试端口号（默认 9229）。
 * @param {number} [timeoutMs] HTTP 请求超时时间（毫秒）。
 * @returns {Promise<Array<Record<string, unknown>> | null>} 端口可达时返回 targets 数组，不可达时返回 null。
 */
export async function fetchDebugTargets(port, timeoutMs = 1500) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/json/list`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      return null;
    }
    const list = await res.json();
    return Array.isArray(list) ? list : null;
  } catch {
    return null;
  }
}

/**
 * 向单个 CDP 页面 target 注入全窗透明样式与可选运行时脚本（鼠标交互 + 背景视频播放策略）。
 * 同时注册 addScriptToEvaluateOnNewDocument 防止启动阶段重载丢失，再立即执行 Runtime.evaluate 幂等写入 DOM。
 * @param {string} wsUrl 目标页面 WebSocket URL。
 * @param {string} cssText 全窗透明 CSS 文本。
 * @param {{ styleId?: string, runtimeScript?: string, waitForReady?: boolean, timeoutMs?: number }} [options] 可选注入参数。
 * @returns {Promise<{ injected: boolean, styleId: string, length: number, hasThemeBackground: boolean, runtime?: Record<string, unknown> }>} 注入验证结果。
 */
export async function injectStyleIntoTarget(wsUrl, cssText, options = {}) {
  const styleId = options.styleId ?? COSMIC_STYLE_ELEMENT_ID;
  const runtimeScript = typeof options.runtimeScript === "string" ? options.runtimeScript : null;
  const waitForReady = options.waitForReady ?? false;
  const timeoutMs = options.timeoutMs ?? 8000;
  const scriptSource = buildStyleInjectionScript(cssText, styleId);
  const client = new CosmicCdpClient(wsUrl);

  try {
    await client.connect(timeoutMs);
    await client.send("Page.enable", {}, timeoutMs);

    // 注册重载钩子，防止 Electron 窗口冷启动二次加载时冲掉样式与交互运行时
    await client.send("Page.addScriptToEvaluateOnNewDocument", { source: scriptSource }, timeoutMs);
    if (runtimeScript) {
      await client.send("Page.addScriptToEvaluateOnNewDocument", { source: runtimeScript }, timeoutMs);
    }

    // 若处于冷启动阶段，先等待文档至少完成基础解析
    if (waitForReady) {
      await client.send(
        "Runtime.evaluate",
        {
          awaitPromise: true,
          returnByValue: true,
          expression: `(async () => {
            if (document.readyState === "loading") {
              await new Promise((r) => document.addEventListener("DOMContentLoaded", r, { once: true }));
            }
            return document.readyState;
          })()`,
        },
        timeoutMs
      );
    }

    // 立即幂等创建或更新 <style id="orca-cosmic-fullbleed">
    const evalResult = await client.send(
      "Runtime.evaluate",
      {
        expression: scriptSource,
        returnByValue: true,
      },
      timeoutMs
    );

    if (evalResult.exceptionDetails) {
      throw new Error(`Style injection threw in page: ${evalResult.exceptionDetails.text}`);
    }

    const styleSummary = evalResult.result?.value ?? {
      injected: false,
      styleId,
      length: 0,
      hasThemeBackground: false,
    };

    // 若提供了运行时脚本，则同会话立即注入鼠标交互与视频守护单例
    if (runtimeScript) {
      const runtimeEval = await client.send(
        "Runtime.evaluate",
        {
          expression: runtimeScript,
          returnByValue: true,
        },
        timeoutMs
      );
      if (runtimeEval.exceptionDetails) {
        throw new Error(`Runtime injection threw in page: ${runtimeEval.exceptionDetails.text}`);
      }
      return {
        ...styleSummary,
        runtime: runtimeEval.result?.value ?? null,
      };
    }

    return styleSummary;
  } finally {
    client.close();
  }
}

/**
 * 扫描调试端口上全部 Orca 窗口并批量完成样式与运行时脚本注入。
 * @param {number} port 本机回环调试端口。
 * @param {string} cssText 全窗透明 CSS 文本。
 * @param {{ waitForReady?: boolean, runtimeScript?: string, targetFilter?: (target: Record<string, unknown>) => boolean }} [options] 可选过滤、运行时脚本与就绪配置。
 * @returns {Promise<{ reachable: boolean, matchedCount: number, results: Array<Record<string, unknown>> }>} 批量注入摘要。
 */
export async function injectAllOrcaWindows(port, cssText, options = {}) {
  const targets = await fetchDebugTargets(port);
  if (targets === null) {
    return { reachable: false, matchedCount: 0, results: [] };
  }

  const filterFn = options.targetFilter ?? isOrcaRendererTarget;
  const matched = targets.filter(filterFn);
  const results = [];

  for (const target of matched) {
    const res = await injectStyleIntoTarget(target.webSocketDebuggerUrl, cssText, {
      waitForReady: options.waitForReady,
      runtimeScript: options.runtimeScript,
    });
    results.push({
      id: target.id,
      title: target.title,
      url: target.url,
      ...res,
    });
  }

  return {
    reachable: true,
    matchedCount: matched.length,
    results,
  };
}
