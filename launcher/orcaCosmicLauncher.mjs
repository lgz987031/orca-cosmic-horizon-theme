//
//  orcaCosmicLauncher.mjs
//  orca-cosmic-horizon-theme
//
//  Created by lgz987031 on 2026/12/29.
//

import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ensureAndLoadCosmicConfig, DEFAULT_CONFIG_PATH } from "./cosmicConfig.mjs";
import { buildFullbleedCss } from "./fullbleedCss.mjs";
import { buildRuntimeInjectionScript } from "./cosmicRuntimeScript.mjs";
import { fetchDebugTargets, injectAllOrcaWindows, isOrcaRendererTarget } from "./cdpInjector.mjs";

const ORCA_BUNDLE_ID = "com.stablyai.orca";
const LOG_FILE_PATH = path.join(os.homedir(), "Library", "Logs", "orca-cosmic-launcher.log");

/**
 * 追加一行带时间戳的运行日志，方便双击 .app 启动异常时排查。
 * @param {string} message 日志内容。
 * @returns {void}
 */
export function appendLauncherLog(message) {
  try {
    fs.mkdirSync(path.dirname(LOG_FILE_PATH), { recursive: true });
    const line = `[${new Date().toISOString()}] ${message}\n`;
    fs.appendFileSync(LOG_FILE_PATH, line, "utf8");
  } catch {
    // 日志落盘失败不影响主启动流程
  }
}

/**
 * 休眠指定毫秒数。
 * @param {number} ms 休眠时长（毫秒）。
 * @returns {Promise<void>}
 */
function sleepMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * 检查 Orca 主进程（而非辅助进程或菜单栏伴生 App）当前是否在运行。
 * @param {string} orcaAppPath Orca.app 路径，默认 /Applications/Orca.app。
 * @returns {boolean} 主进程是否存在。
 */
export function isOrcaMainProcessRunning(orcaAppPath = "/Applications/Orca.app") {
  const expectedExec = path.join(orcaAppPath, "Contents", "MacOS", "Orca");
  try {
    const output = execFileSync("/bin/ps", ["-axo", "pid=,args="], { encoding: "utf8" });
    const lines = output.split("\n");
    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed) {
        continue;
      }
      const spaceIdx = trimmed.indexOf(" ");
      if (spaceIdx === -1) {
        continue;
      }
      const argsStr = trimmed.slice(spaceIdx + 1).trim();
      // 精确匹配主二进制路径，避免误匹配 orca-provider-exec 或 Orca Menu Bar.app
      if (argsStr === expectedExec || argsStr.startsWith(`${expectedExec} `)) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * 通过原生 macOS osascript 弹窗询问用户是否平滑重启当前运行中的 Orca。
 * @param {number} debugPort 拟绑定的本机回环调试端口。
 * @returns {boolean} 用户点击「平滑重启」返回 true，取消或关闭返回 false。
 */
export function askUserConfirmRestart(debugPort) {
  const script = [
    `set promptText to "Orca 正在运行，但未开启本机界面调试端口（127.0.0.1:${debugPort}）。\\n\\n是否平滑重启 Orca 以启用 Cosmic Horizon 全窗透明星空背景？"`,
    `try`,
    `  set res to display dialog promptText with title "Orca Cosmic 启动器" buttons {"取消", "平滑重启"} default button "平滑重启" cancel button "取消" with icon note`,
    `  if button returned of res is "平滑重启" then return "RESTART"`,
    `on error number -128`,
    `  return "CANCEL"`,
    `end try`,
    `return "CANCEL"`,
  ].join("\n");

  try {
    const out = execFileSync("/usr/bin/osascript", ["-e", script], { encoding: "utf8" }).trim();
    return out === "RESTART";
  } catch {
    return false;
  }
}

/**
 * 弹出原生 macOS 提示框向用户报告关键错误。
 * @param {string} title 对话框标题。
 * @param {string} detail 简要错误描述。
 * @returns {void}
 */
export function showNativeAlert(title, detail) {
  const safeTitle = JSON.stringify(title);
  const safeDetail = JSON.stringify(detail);
  const script = `display dialog ${safeDetail} with title ${safeTitle} buttons {"好"} default button "好" with icon caution`;
  try {
    execFileSync("/usr/bin/osascript", ["-e", script], { stdio: "ignore" });
  } catch {
    // 非 GUI 环境下忽略弹窗异常
  }
}

/**
 * 向 Orca 发送平滑退出指令（AppleScript quit，绝不强杀）并等待主进程彻底释放单实例锁。
 * @param {string} orcaAppPath Orca.app 路径。
 * @param {number} [timeoutMs] 最长等待退出时间（毫秒）。
 * @returns {Promise<boolean>} 主进程是否在超时前平滑退出。
 */
export async function quitOrcaGracefully(orcaAppPath, timeoutMs = 20000) {
  execFileSync("/usr/bin/osascript", ["-e", `tell application id "${ORCA_BUNDLE_ID}" to quit`], {
    stdio: "ignore",
  });

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!isOrcaMainProcessRunning(orcaAppPath)) {
      // 额外缓冲 400ms，确保 Electron 单实例锁文件/套接字完全释放
      await sleepMs(400);
      return true;
    }
    await sleepMs(250);
  }
  return false;
}

/**
 * 前置激活已运行的 Orca 窗口。
 * @param {string} orcaAppPath Orca.app 路径。
 * @returns {void}
 */
export function activateOrcaWindow(orcaAppPath) {
  execFileSync("/usr/bin/open", ["-a", orcaAppPath], { stdio: "ignore" });
}

/**
 * 带本机回环调试参数启动 Orca（仅监听 127.0.0.1，绝不修改 Orca.app 内任何文件）。
 * @param {string} orcaAppPath Orca.app 路径。
 * @param {number} debugPort 本机回环调试端口。
 * @returns {void}
 */
export function launchOrcaWithDebugPort(orcaAppPath, debugPort) {
  const child = spawn(
    "/usr/bin/open",
    [
      "-a",
      orcaAppPath,
      "--args",
      "--remote-debugging-address=127.0.0.1",
      `--remote-debugging-port=${debugPort}`,
    ],
    {
      detached: true,
      stdio: "ignore",
    }
  );
  child.unref();
}

/**
 * 轮询等待 Orca 调试端口与主窗口渲染 target 就绪。
 * @param {number} debugPort 本机回环调试端口。
 * @param {number} [timeoutMs] 最长等待毫秒数。
 * @returns {Promise<Array<Record<string, unknown>>>} 匹配到的 Orca 渲染窗口列表。
 */
export async function waitForOrcaRendererTargets(debugPort, timeoutMs = 25000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const targets = await fetchDebugTargets(debugPort, 1000);
    if (targets) {
      const matched = targets.filter(isOrcaRendererTarget);
      if (matched.length > 0) {
        return matched;
      }
    }
    await sleepMs(250);
  }
  throw new Error(`Timed out waiting for Orca renderer targets on 127.0.0.1:${debugPort}`);
}

/**
 * 解析命令行选项，支持 --dry-run、--inject-only 与 --config <path>。
 * @param {string[]} argv 进程参数数组（不含 node 与脚本路径）。
 * @returns {{ dryRun: boolean, injectOnly: boolean, configPath: string }} 解析结果。
 */
export function parseLauncherArgs(argv) {
  let dryRun = false;
  let injectOnly = false;
  let configPath = DEFAULT_CONFIG_PATH;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--dry-run") {
      dryRun = true;
    } else if (arg === "--inject-only") {
      injectOnly = true;
    } else if (arg === "--config" && argv[i + 1]) {
      configPath = path.resolve(argv[i + 1]);
      i += 1;
    }
  }

  return { dryRun, injectOnly, configPath };
}

/**
 * 启动器主流程：
 * 1) 调试端口已开 -> 直接热重注最新 CSS 并前置 Orca；
 * 2) Orca 运行但未开调试端口 -> 弹窗确认后平滑重启；
 * 3) Orca 未运行 -> 带本机回环调试参数拉起并等待窗口就绪后注入，注完立即退出。
 * @param {string[]} [argv] 命令行参数。
 * @returns {Promise<{ mode: string, configPath: string, injectedCount: number }>} 执行结果摘要。
 */
export async function runCosmicLauncher(argv = process.argv.slice(2)) {
  const opts = parseLauncherArgs(argv);
  const { config, configPath, created, updated } = ensureAndLoadCosmicConfig(opts.configPath);
  const cssText = buildFullbleedCss(config);
  const runtimeScript = buildRuntimeInjectionScript(config);

  if (!fs.existsSync(config.orcaAppPath)) {
    throw new Error(`Orca app not found at ${config.orcaAppPath}`);
  }

  if (opts.dryRun) {
    return {
      mode: "dry-run",
      configPath,
      configCreated: created,
      configUpdated: updated,
      config,
      orcaRunning: isOrcaMainProcessRunning(config.orcaAppPath),
      cssLength: cssText.length,
      runtimeScriptLength: runtimeScript.length,
      injectedCount: 0,
    };
  }

  // 分支 1：调试端口已可达，直接热更新 CSS 与交互运行时（无需重启即可即时预览新参数）
  const hotSummary = await injectAllOrcaWindows(config.debugPort, cssText, {
    waitForReady: false,
    runtimeScript,
  });
  if (hotSummary.reachable) {
    appendLauncherLog(`Hot-reinjected ${hotSummary.matchedCount} Orca window(s) on 127.0.0.1:${config.debugPort}`);
    if (!opts.injectOnly) {
      activateOrcaWindow(config.orcaAppPath);
    }
    return {
      mode: "hot-reinject",
      configPath,
      injectedCount: hotSummary.matchedCount,
    };
  }

  if (opts.injectOnly) {
    return {
      mode: "inject-only-unreachable",
      configPath,
      injectedCount: 0,
    };
  }

  // 分支 2：Orca 已运行但未开调试端口，弹窗征得用户同意后平滑退出
  if (isOrcaMainProcessRunning(config.orcaAppPath)) {
    const confirmed = askUserConfirmRestart(config.debugPort);
    if (!confirmed) {
      appendLauncherLog("User canceled graceful restart.");
      return { mode: "canceled", configPath, injectedCount: 0 };
    }
    appendLauncherLog("User confirmed graceful restart; sending AppleScript quit to Orca.");
    const exited = await quitOrcaGracefully(config.orcaAppPath);
    if (!exited) {
      const msg = "等待 Orca 平滑退出超时（20 秒）。请先手动退出 Orca 后再双击 Orca Cosmic 启动。";
      appendLauncherLog(msg);
      showNativeAlert("Orca Cosmic 启动器", msg);
      return { mode: "quit-timeout", configPath, injectedCount: 0 };
    }
  }

  // 分支 3：带本机回环调试参数拉起 Orca，等待主窗口就绪后注入并退出（零常驻）
  appendLauncherLog(`Launching Orca with 127.0.0.1:${config.debugPort}`);
  launchOrcaWithDebugPort(config.orcaAppPath, config.debugPort);
  await waitForOrcaRendererTargets(config.debugPort);
  const firstPass = await injectAllOrcaWindows(config.debugPort, cssText, {
    waitForReady: true,
    runtimeScript,
  });

  // 短暂二次补注：覆盖冷启动后 800ms 内二次挂载或恢复的多窗口
  await sleepMs(800);
  const finalPass = await injectAllOrcaWindows(config.debugPort, cssText, {
    waitForReady: false,
    runtimeScript,
  });
  const injectedCount = Math.max(firstPass.matchedCount, finalPass.matchedCount);

  appendLauncherLog(`Cold-launch injected ${injectedCount} Orca window(s); exiting launcher cleanly.`);
  return {
    mode: "cold-launch",
    configPath,
    injectedCount,
  };
}

/**
 * 判断当前模块是否作为主入口脚本直接执行（兼容路径中的空格、相对段 `..` 与符号链接）。
 * @returns {boolean} 是否为直接执行的入口脚本。
 */
function isDirectMainExecution() {
  if (!process.argv[1]) {
    return false;
  }
  try {
    return fs.realpathSync(fileURLToPath(import.meta.url)) === fs.realpathSync(process.argv[1]);
  } catch {
    return path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1]);
  }
}

// 仅在作为主脚本直接执行时触发主流程，便于单测按模块导入
if (isDirectMainExecution()) {
  runCosmicLauncher()
    .then((summary) => {
      if (process.argv.includes("--dry-run") || process.argv.includes("--json")) {
        console.log(JSON.stringify(summary, null, 2));
      }
    })
    .catch((err) => {
      const message = err instanceof Error ? err.message : String(err);
      appendLauncherLog(`Fatal error: ${message}`);
      console.error(message);
      if (!process.argv.includes("--dry-run") && !process.argv.includes("--inject-only")) {
        showNativeAlert("Orca Cosmic 启动失败", `${message}\n\n日志位置：${LOG_FILE_PATH}`);
      }
      process.exit(1);
    });
}
