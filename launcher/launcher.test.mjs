//
//  launcher.test.mjs
//  orca-cosmic-horizon-theme
//
//  Created by lgz987031 on 2026/12/29.
//

import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  DEFAULT_COMPOSER_STYLE,
  DEFAULT_COSMIC_CONFIG,
  DEFAULT_MOUSE_EFFECTS,
  ensureAndLoadCosmicConfig,
  formatCosmicConfigWithComments,
  normalizeCosmicConfig,
  parseJsonc,
  stripJsonComments,
} from "./cosmicConfig.mjs";
import {
  buildComposerAuroraCss,
  buildFullbleedCss,
  buildStyleInjectionScript,
  COSMIC_STYLE_ELEMENT_ID,
  formatOpacityPercent,
} from "./fullbleedCss.mjs";
import {
  buildRuntimeInjectionScript,
  COSMIC_FX_CANVAS_ID,
  COSMIC_RUNTIME_GLOBAL_KEY,
  COSMIC_SPARK_CANVAS_ID,
} from "./cosmicRuntimeScript.mjs";
import {
  CosmicCdpClient,
  injectStyleIntoTarget,
  isOrcaRendererTarget,
} from "./cdpInjector.mjs";
import { parseLauncherArgs } from "./orcaCosmicLauncher.mjs";

const CHROME_BIN = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

/**
 * 启动一个隔离临时目录的 Headless Chrome 实例用于端到端验证真实 CDP 注入效果。
 * @returns {Promise<{ proc: import("node:child_process").ChildProcess, userDataDir: string, pageWsUrl: string }>} Chrome 进程与 page target WebSocket URL。
 */
async function launchEphemeralChromeForTest() {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "orca-cosmic-test-chrome-"));
  const proc = spawn(
    CHROME_BIN,
    [
      "--headless=new",
      "--no-sandbox",
      "--disk-cache-size=1",
      "--remote-debugging-address=127.0.0.1",
      "--remote-debugging-port=0",
      `--user-data-dir=${userDataDir}`,
      "about:blank",
    ],
    { stdio: ["ignore", "pipe", "pipe"] }
  );

  const browserWsUrl = await new Promise((resolve, reject) => {
    let stderrBuf = "";
    const timer = setTimeout(() => reject(new Error(`Chrome startup timeout: ${stderrBuf}`)), 15000);
    proc.stderr.on("data", (chunk) => {
      stderrBuf += chunk.toString("utf8");
      const match = stderrBuf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    });
    proc.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Chrome exited early (${code})`));
    });
  });

  const debugOrigin = browserWsUrl.replace(/^ws:\/\//, "http://").replace(/\/devtools\/.*$/, "");
  const targets = await (await fetch(`${debugOrigin}/json/list`)).json();
  const pageTarget = targets.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
  assert.ok(pageTarget, "Headless Chrome should expose a page target");
  return { proc, userDataDir, pageWsUrl: pageTarget.webSocketDebuggerUrl };
}

/**
 * 优雅终止临时 Headless Chrome 并带重试清理其用户数据目录，规避子进程异步刷盘竞态。
 * @param {{ proc: import("node:child_process").ChildProcess, userDataDir: string }} chrome 临时 Chrome 实例句柄。
 * @returns {Promise<void>}
 */
async function cleanupEphemeralChrome(chrome) {
  if (chrome.proc.exitCode === null) {
    const exitPromise = new Promise((resolve) => chrome.proc.once("exit", resolve));
    chrome.proc.kill("SIGKILL");
    await exitPromise;
  }
  try {
    fs.rmSync(chrome.userDataDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 120 });
  } catch {
    // 偶发子进程释放锁延迟时再补清理一次
    await new Promise((r) => setTimeout(r, 250));
    fs.rmSync(chrome.userDataDir, { recursive: true, force: true, maxRetries: 4, retryDelay: 150 });
  }
}

test("testCosmicConfigDefaultsAndClamping", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "orca-cosmic-cfg-"));
  const cfgFile = path.join(tmpDir, "config.json");
  try {
    // 首次加载应自动落盘默认配置（含 pageOverlayOpacity 与默认全透的 cardOverlayOpacity）
    const first = ensureAndLoadCosmicConfig(cfgFile);
    assert.equal(first.created, true);
    assert.deepEqual(first.config, DEFAULT_COSMIC_CONFIG);
    assert.equal(fs.existsSync(cfgFile), true);

    // 旧配置未声明 pageOverlayOpacity 时，应继承 chatOverlayOpacity 且 cardOverlayOpacity 默认为 0
    const inherited = normalizeCosmicConfig({
      chatOverlayOpacity: 0,
      sidebarOverlayOpacity: 0,
    });
    assert.equal(inherited.pageOverlayOpacity, 0);
    assert.equal(inherited.cardOverlayOpacity, 0);

    // 越界与非法类型应被安全钳制或回退
    const normalized = normalizeCosmicConfig({
      chatOverlayOpacity: -0.5,
      sidebarOverlayOpacity: 2.5,
      pageOverlayOpacity: 1.8,
      cardOverlayOpacity: -0.2,
      backdropBlurPx: 99,
      debugPort: 80,
      orcaAppPath: "  ",
    });
    assert.equal(normalized.chatOverlayOpacity, 0);
    assert.equal(normalized.sidebarOverlayOpacity, 1);
    assert.equal(normalized.pageOverlayOpacity, 1);
    assert.equal(normalized.cardOverlayOpacity, 0);
    assert.equal(normalized.backdropBlurPx, 40);
    assert.equal(normalized.debugPort, 1024);
    assert.equal(normalized.orcaAppPath, "/Applications/Orca.app");

    // 损坏 JSON 应安全回退默认值而非抛错
    fs.writeFileSync(cfgFile, "{ broken json", "utf8");
    const fallback = ensureAndLoadCosmicConfig(cfgFile);
    assert.equal(fallback.created, false);
    assert.deepEqual(fallback.config, DEFAULT_COSMIC_CONFIG);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("testFullbleedCssGenerationAndScoping", () => {
  assert.equal(formatOpacityPercent(0.1), "10%");
  assert.equal(formatOpacityPercent(0), "0%");
  assert.equal(formatOpacityPercent(0.125), "12.5%");

  const fullTransparentCss = buildFullbleedCss({
    chatOverlayOpacity: 0,
    sidebarOverlayOpacity: 0,
    pageOverlayOpacity: 0,
    cardOverlayOpacity: 0,
    backdropBlurPx: 0,
  });

  // 所有核心覆盖点必须齐全且严格限定在 data-theme-background 下
  assert.match(fullTransparentCss, /:root\[data-theme-background\]/);
  assert.match(fullTransparentCss, /--chat-canvas-opacity:\s*0%\s*!important/);
  assert.match(fullTransparentCss, /--cosmic-page-veil:\s*color-mix\(in srgb,\s*var\(--background\)\s*0%,\s*transparent\)/);
  assert.match(fullTransparentCss, /--cosmic-card-veil:\s*color-mix\(in srgb,\s*var\(--card\)\s*0%,\s*transparent\)/);
  assert.match(fullTransparentCss, /\[data-app-left-column\]/);
  assert.match(fullTransparentCss, /\[data-sidebar-content-shell\]/);
  assert.match(fullTransparentCss, /\[data-right-sidebar-open\]/);
  assert.match(fullTransparentCss, /\[data-right-sidebar-panel-card\]/);
  assert.match(fullTransparentCss, /\[data-shell-card\] \[data-workspace-shell-content\] \{/);
  assert.match(fullTransparentCss, /\[data-orca-status-bar\]/);
  // 设置页、看板/仪表板 + :has() 防重影、二级页与编辑器规则
  assert.match(fullTransparentCss, /\.settings-view-shell/);
  assert.match(fullTransparentCss, /\[data-settings-sidebar\]/);
  assert.match(fullTransparentCss, /\[data-settings-card\]/);
  assert.match(fullTransparentCss, /\[data-settings-group-card\]/);
  assert.match(fullTransparentCss, /\[data-workspace-board-sheet\]/);
  assert.match(fullTransparentCss, /\[data-agent-dashboard-sheet\]/);
  assert.match(fullTransparentCss, /\.workspace-kanban-sheet-content/);
  assert.match(fullTransparentCss, /\[data-slot="sheet-overlay"\]/);
  assert.match(
    fullTransparentCss,
    /body:has\(:is\(\[data-workspace-board-sheet\], \[data-agent-dashboard-sheet\]\)\[data-state="open"\]\) :is\(\[data-workspace-shell-content\], \[data-right-sidebar-open\]\)/
  );
  assert.match(fullTransparentCss, /\[data-rail-page\]/);
  assert.match(fullTransparentCss, /\[data-shared-bot-pending-page\]/);
  assert.match(fullTransparentCss, /\[data-tab-group-body-id\]:not\(\[data-translucent-tab-body\]\)/);
  assert.match(fullTransparentCss, /\.bg-editor-surface/);
  assert.match(fullTransparentCss, /\.monaco-editor-background/);
  assert.match(
    fullTransparentCss,
    /\[role="dialog"\]:not\(\[data-workspace-board-sheet\]\):not\(\[data-agent-dashboard-sheet\]\):not\(\.workspace-kanban-sheet-content\)/
  );
  assert.match(fullTransparentCss, /backdrop-filter:\s*none\s*!important/);

  // 开启毛玻璃与独立 page/card 透度时应生成对应变量与 blur 声明
  const blurCss = buildFullbleedCss({
    chatOverlayOpacity: 0.15,
    sidebarOverlayOpacity: 0.2,
    pageOverlayOpacity: 0.12,
    cardOverlayOpacity: 0.22,
    backdropBlurPx: 8,
  });
  assert.match(blurCss, /--chat-canvas-opacity:\s*15%\s*!important/);
  assert.match(blurCss, /--cosmic-sidebar-veil:\s*color-mix\(in srgb,\s*var\(--background\)\s*20%,\s*transparent\)/);
  assert.match(blurCss, /--cosmic-page-veil:\s*color-mix\(in srgb,\s*var\(--background\)\s*12%,\s*transparent\)/);
  assert.match(blurCss, /--cosmic-card-veil:\s*color-mix\(in srgb,\s*var\(--card\)\s*22%,\s*transparent\)/);
  assert.match(blurCss, /backdrop-filter:\s*blur\(8px\)\s*!important/);
});

test("testOrcaRendererTargetFiltering", () => {
  assert.equal(
    isOrcaRendererTarget({
      type: "page",
      url: "file:///Applications/Orca.app/Contents/Resources/app.asar.unpacked/out/renderer/index.html",
      webSocketDebuggerUrl: "ws://127.0.0.1:9229/devtools/page/1",
    }),
    true
  );
  assert.equal(
    isOrcaRendererTarget({
      type: "page",
      url: "file:///Applications/Orca.app/Contents/Resources/app.asar.unpacked/out/renderer/space.html#chat",
      webSocketDebuggerUrl: "ws://127.0.0.1:9229/devtools/page/2",
    }),
    true
  );
  assert.equal(
    isOrcaRendererTarget({
      type: "page",
      url: "file:///Applications/Orca.app/Contents/Resources/app.asar.unpacked/out/renderer/pet-window.html",
      webSocketDebuggerUrl: "ws://127.0.0.1:9229/devtools/page/3",
    }),
    false
  );
  assert.equal(
    isOrcaRendererTarget({
      type: "page",
      url: "devtools://devtools/bundled/inspector.html",
      webSocketDebuggerUrl: "ws://127.0.0.1:9229/devtools/page/4",
    }),
    false
  );
  assert.equal(
    isOrcaRendererTarget({
      type: "page",
      url: "https://example.com/index.html",
      webSocketDebuggerUrl: "ws://127.0.0.1:9229/devtools/page/5",
    }),
    false
  );
  assert.equal(
    isOrcaRendererTarget({
      type: "worker",
      url: "file:///Applications/Orca.app/out/renderer/index.html",
      webSocketDebuggerUrl: "ws://127.0.0.1:9229/devtools/page/6",
    }),
    false
  );
});

test("testLauncherArgParsing", () => {
  const parsed = parseLauncherArgs(["--dry-run", "--inject-only", "--config", "/tmp/demo.json"]);
  assert.equal(parsed.dryRun, true);
  assert.equal(parsed.injectOnly, true);
  assert.equal(parsed.configPath, path.resolve("/tmp/demo.json"));
  assert.match(buildStyleInjectionScript("body{}"), new RegExp(COSMIC_STYLE_ELEMENT_ID));
});

test("testLauncherDirectExecutionWithSpacesAndParentSegments", () => {
  // 验证从含空格和 `..` 的路径（与 /Applications/Orca Cosmic.app 相同）直接执行不会静默跳过
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "orca cosmic space "));
  const subDir = path.join(tmpDir, "MacOS");
  const cfgPath = path.join(tmpDir, "cfg.json");
  fs.mkdirSync(subDir, { recursive: true });
  const launcherCopyDir = path.join(tmpDir, "Resources", "launcher");
  fs.mkdirSync(launcherCopyDir, { recursive: true });
  const srcDir = path.dirname(new URL(import.meta.url).pathname);
  for (const name of [
    "cosmicConfig.mjs",
    "fullbleedCss.mjs",
    "cosmicRuntimeScript.mjs",
    "cdpInjector.mjs",
    "orcaCosmicLauncher.mjs",
  ]) {
    fs.copyFileSync(path.join(srcDir, name), path.join(launcherCopyDir, name));
  }
  try {
    const targetWithDots = path.join(subDir, "..", "Resources", "launcher", "orcaCosmicLauncher.mjs");
    const stdout = execFileSync(process.execPath, [targetWithDots, "--dry-run", "--config", cfgPath], {
      encoding: "utf8",
    });
    const result = JSON.parse(stdout);
    assert.equal(result.mode, "dry-run");
    assert.equal(result.configCreated, true);
    assert.equal(result.config.chatOverlayOpacity, 0.1);
    assert.equal(result.config.sidebarOverlayOpacity, 0.1);
    assert.equal(result.config.backgroundAnimationMode, "always");
    assert.ok(result.runtimeScriptLength > 1000);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("testCosmicConfigNonDestructiveBackfillAndNewFields", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "orca-cosmic-merge-"));
  const cfgFile = path.join(tmpDir, "config.json");
  try {
    // 模拟用户已修改过的旧版配置，包含自定义 cardOverlayOpacity 与部分 mouseEffects
    fs.writeFileSync(
      cfgFile,
      JSON.stringify(
        {
          chatOverlayOpacity: 0,
          cardOverlayOpacity: 0.5,
          sidebarOverlayOpacity: 0,
          backdropBlurPx: 0,
          debugPort: 9229,
          orcaAppPath: "/Applications/Orca.app",
          mouseEffects: {
            cometTrail: false,
          },
        },
        null,
        2
      ),
      "utf8"
    );

    // 首次读取应非破坏性补齐缺失新字段，同时 100% 保留用户已有值
    const first = ensureAndLoadCosmicConfig(cfgFile);
    assert.equal(first.created, false);
    assert.equal(first.updated, true);
    assert.equal(first.config.chatOverlayOpacity, 0);
    assert.equal(first.config.cardOverlayOpacity, 0.5);
    assert.equal(first.config.pageOverlayOpacity, 0);
    assert.deepEqual(first.config.composerStyle, DEFAULT_COMPOSER_STYLE);
    assert.equal(first.config.mouseEffects.cometTrail, false);
    assert.equal(first.config.mouseEffects.constellation, true);
    assert.equal(first.config.mouseEffects.gravityRipple, true);
    assert.equal(first.config.mouseEffects.parallax, true);
    assert.equal(first.config.backgroundAnimationMode, "always");

    // 回写后的磁盘 JSONC 应保留用户自定义值、包含新增字段且附带中文行尾注释
    const rawOnDisk = fs.readFileSync(cfgFile, "utf8");
    assert.match(rawOnDisk, /\/\/\s*聊天主画布遮罩不透明度/);
    const onDisk = parseJsonc(rawOnDisk);
    assert.equal(onDisk.cardOverlayOpacity, 0.5);
    assert.equal(onDisk.pageOverlayOpacity, 0);
    assert.equal(onDisk.mouseEffects.cometTrail, false);
    assert.equal(onDisk.mouseEffects.parallax, true);
    assert.equal(onDisk.composerStyle.auroraSpeedSec, 6);
    assert.equal(onDisk.backgroundAnimationMode, "always");

    // 二次读取不应重复改写文件
    const second = ensureAndLoadCosmicConfig(cfgFile);
    assert.equal(second.updated, false);

    // 非法布尔、越界数值和未知模式应被安全钳制与回退
    const clamped = normalizeCosmicConfig({
      composerStyle: {
        enabled: "yes",
        opacity: -1,
        blurPx: 88,
        auroraSpeedSec: 0.2,
        typingEffect: "no",
        typingSparks: 0,
        thinkingEffect: null,
        thinkingTheme: "solar-flare",
        completionPulse: "yes",
      },
      mouseEffects: { enabled: 1, cometTrail: "no", intensity: 9.5 },
      backgroundAnimationMode: "unknown-mode",
    });
    assert.equal(clamped.composerStyle.enabled, true);
    assert.equal(clamped.composerStyle.opacity, 0);
    assert.equal(clamped.composerStyle.blurPx, 40);
    assert.equal(clamped.composerStyle.auroraSpeedSec, 1);
    assert.equal(clamped.composerStyle.typingEffect, true);
    assert.equal(clamped.composerStyle.typingSparks, true);
    assert.equal(clamped.composerStyle.thinkingEffect, true);
    assert.equal(clamped.composerStyle.thinkingTheme, "deepspace");
    assert.equal(clamped.composerStyle.completionPulse, true);
    assert.equal(normalizeCosmicConfig({ composerStyle: { thinkingTheme: "nebula" } }).composerStyle.thinkingTheme, "nebula");
    assert.equal(normalizeCosmicConfig({ composerStyle: { thinkingTheme: "emerald" } }).composerStyle.thinkingTheme, "emerald");
    assert.equal(clamped.mouseEffects.enabled, DEFAULT_MOUSE_EFFECTS.enabled);
    assert.equal(clamped.mouseEffects.cometTrail, true);
    assert.equal(clamped.mouseEffects.intensity, 2);
    assert.equal(clamped.backgroundAnimationMode, "always");
    assert.equal(normalizeCosmicConfig({ backgroundAnimationMode: "visible" }).backgroundAnimationMode, "visible");
    assert.equal(normalizeCosmicConfig({ backgroundAnimationMode: "native" }).backgroundAnimationMode, "native");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("testJsoncCommentStrippingAndCommentedConfigRoundTrip", () => {
  // 1. 校验行注释、单/多行块注释，以及字符串内含 //、/*、*/、转义引号与反斜杠不被误伤
  const sampleJsonc = `\uFEFF{
    // 顶部行注释
    "url": "https://example.com//path/*keep*/end", // URL 后行注释
    "escaped": "quote \\" // inside \\\\ /* still string */", /* 紧随的块注释 */
    "trailingSlash": "C:\\\\dir\\\\", // 末尾双反斜杠后正确闭合字符串
    /*
     * 多行块注释
     * "ignored": 123,
     */
    "num": 42/* 词元间块注释 */
  }`;
  const parsed = parseJsonc(sampleJsonc);
  assert.deepEqual(parsed, {
    url: "https://example.com//path/*keep*/end",
    escaped: 'quote " // inside \\ /* still string */',
    trailingSlash: "C:\\dir\\",
    num: 42,
  });

  // 未闭合块注释应抛出 SyntaxError（在 ensureAndLoadCosmicConfig 内安全回退）
  assert.throws(() => stripJsonComments('{"a": 1} /* unclosed'), SyntaxError);

  // 2. 校验 formatCosmicConfigWithComments 生成每项同行尾中文注释且 round-trip 完全保真
  const customInput = {
    chatOverlayOpacity: 0,
    sidebarOverlayOpacity: 0,
    pageOverlayOpacity: 0,
    cardOverlayOpacity: 0.5,
    backdropBlurPx: 4,
    debugPort: 9333,
    orcaAppPath: "/Applications/Orca // Custom.app",
    composerStyle: {
      enabled: true,
      opacity: 0.42,
      blurPx: 18,
      auroraSpeedSec: 8,
      typingEffect: true,
      typingSparks: false,
      thinkingEffect: true,
      thinkingTheme: "nebula",
      completionPulse: true,
    },
    mouseEffects: {
      enabled: true,
      cometTrail: false,
      constellation: true,
      gravityRipple: true,
      parallax: false,
      intensity: 1.4,
    },
    backgroundAnimationMode: "visible",
  };
  const formatted = formatCosmicConfigWithComments(customInput);

  // 每一个配置属性行都必须在同行末尾附带 `//` 中文注释（25 个配置键）
  const keyLines = formatted.split("\n").filter((line) => /^\s*"[^"]+":/.test(line));
  assert.equal(keyLines.length, 25);
  for (const line of keyLines) {
    assert.match(line, /\/\/\s*\S+/, `Config line should carry inline comment: ${line}`);
  }

  // 写入临时文件并经 ensureAndLoadCosmicConfig 完整加载，验证零回退、数值 100% 保真
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "orca-cosmic-jsonc-"));
  const cfgFile = path.join(tmpDir, "config.json");
  try {
    fs.writeFileSync(cfgFile, formatted, "utf8");
    const loaded = ensureAndLoadCosmicConfig(cfgFile);
    assert.equal(loaded.created, false);
    assert.equal(loaded.updated, false);
    assert.deepEqual(loaded.config, customInput);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("testComposerAuroraCssGenerationAndToggle", () => {
  const enabledCss = buildFullbleedCss({
    composerStyle: {
      enabled: true,
      opacity: 0.42,
      blurPx: 16,
      auroraSpeedSec: 5,
      typingEffect: true,
      thinkingEffect: true,
      thinkingTheme: "deepspace",
      completionPulse: true,
    },
  });
  assert.match(enabledCss, /@property --cosmic-aurora-angle/);
  assert.match(enabledCss, /@property --cosmic-scan-pos/);
  assert.match(enabledCss, /@property --cosmic-tide-alpha/);
  assert.match(enabledCss, /@property --cosmic-typing-pos/);
  assert.match(enabledCss, /@keyframes orca-cosmic-aurora-spin/);
  assert.match(enabledCss, /@keyframes orca-cosmic-complete-glow/);
  assert.match(enabledCss, /\.native-chat-composer-card/);
  assert.match(enabledCss, /\[data-new-workspace-message-box\]/);
  assert.match(enabledCss, /\[data-start-page-box\]/);
  assert.match(enabledCss, /\[data-native-chat-composer-tray-frame\]/);
  assert.match(enabledCss, /\[data-cosmic-typing="true"\]/);
  assert.match(enabledCss, /\[data-cosmic-key-kick="true"\]/);
  assert.match(enabledCss, /\[data-native-chat-root\]\[data-native-chat-working="true"\] \.native-chat-composer-card/);
  assert.match(enabledCss, /\[data-cosmic-completed="true"\]/);
  assert.match(enabledCss, /contain:\s*layout style\s*!important/);
  assert.match(enabledCss, /mask-composite:\s*exclude/);
  assert.match(enabledCss, /color-mix\(in srgb,\s*var\(--card\)\s*42%,\s*transparent\)/);
  assert.match(enabledCss, /blur\(16px\)/);
  assert.match(enabledCss, /--cosmic-aurora-speed:\s*5s/);
  // 验证三套思考态预设色板
  assert.match(enabledCss, /--cosmic-think-1:\s*#38bdf8/);
  assert.match(enabledCss, /--cosmic-think-2:\s*#818cf8/);
  assert.match(enabledCss, /--cosmic-think-3:\s*#c084fc/);

  const nebulaCss = buildFullbleedCss({
    composerStyle: { enabled: true, thinkingTheme: "nebula" },
  });
  assert.match(nebulaCss, /--cosmic-think-1:\s*#f59e0b/);
  assert.match(nebulaCss, /--cosmic-think-2:\s*#e879f9/);

  const emeraldCss = buildFullbleedCss({
    composerStyle: { enabled: true, thinkingTheme: "emerald" },
  });
  assert.match(emeraldCss, /--cosmic-think-1:\s*#34d399/);
  assert.match(emeraldCss, /--cosmic-think-2:\s*#2dd4bf/);

  // 独立关闭各子动效开关时不应输出对应规则块
  const minimalCss = buildFullbleedCss({
    composerStyle: {
      enabled: true,
      typingEffect: false,
      thinkingEffect: false,
      completionPulse: false,
    },
  });
  assert.doesNotMatch(minimalCss, /\[data-cosmic-typing="true"\]/);
  assert.doesNotMatch(minimalCss, /data-native-chat-working="true"/);
  assert.doesNotMatch(minimalCss, /10e\. 回答完成态/);

  // 关闭输入框美化时不应输出任何输入框极光样式
  assert.equal(
    buildComposerAuroraCss({ enabled: false, opacity: 0.38, blurPx: 14, auroraSpeedSec: 6 }),
    ""
  );
  const disabledCss = buildFullbleedCss({
    composerStyle: { enabled: false },
  });
  assert.doesNotMatch(disabledCss, /@property --cosmic-aurora-angle/);
  assert.doesNotMatch(disabledCss, /orca-cosmic-aurora-spin/);
});

test("testRealCdpStyleInjectionAndComputedStyles", async () => {
  const chrome = await launchEphemeralChromeForTest();
  const helperClient = new CosmicCdpClient(chrome.pageWsUrl);
  try {
    await helperClient.connect();
    await helperClient.send("Page.enable");
    const frameTree = await helperClient.send("Page.getFrameTree");
    const frameId = frameTree.frameTree.frame.id;

    // 构造模拟 Orca 主窗、设置页、看板/仪表板抽屉、二级页、编辑器与确认弹窗的最小真实 DOM 与原生样式
    const mockOrcaHtml = `<!DOCTYPE html>
<html data-theme-background="">
<head>
<style>
  :root {
    --background: rgb(9, 13, 22);
    --card: rgb(16, 23, 38);
    --chat-canvas: rgb(9, 13, 22);
    --worktree-sidebar: rgb(5, 7, 13);
    --sidebar: rgb(6, 9, 17);
    --popover: rgb(19, 28, 46);
    --editor-surface: rgb(10, 15, 28);
    --shell-frame: var(--worktree-sidebar);
    --sidebar-border: rgba(148, 163, 184, 0.2);
  }
  :root[data-theme-background] {
    --chat-canvas-opacity: 80%;
  }
  body[data-modal-overlay-open] .app-layout {
    --app-layout-modal-blur: blur(2px);
  }
  .bg-background { background-color: var(--background); }
  .bg-card { background-color: var(--card); }
  .bg-worktree-sidebar { background-color: var(--worktree-sidebar); }
  .bg-editor-surface { background-color: var(--editor-surface); }
  .app-shell-frame[data-shell-card] {
    box-shadow: inset -6px 0 0 var(--shell-frame);
    background-color: var(--shell-frame);
  }
  [data-app-left-column] [data-sidebar-content-shell] {
    background-color: var(--worktree-sidebar);
  }
  [data-shell-card] [data-workspace-shell-content] {
    background-color: var(--background);
    box-shadow: 0 0 0 14px var(--shell-frame);
  }
  [data-room-overlay-tab-id] [data-native-chat-root] {
    background-color: color-mix(in srgb, var(--chat-canvas) var(--chat-canvas-opacity), transparent);
  }
  [data-shell-card] [data-right-sidebar-panel-column] {
    background-color: var(--shell-frame);
  }
  [data-right-sidebar-panel-card] {
    background-color: var(--sidebar);
  }
  [data-orca-status-bar] {
    background-color: var(--shell-frame);
  }
  [data-shell-card] .settings-view-shell:has(> [data-settings-sidebar]) {
    background-color: var(--shell-frame);
  }
  [data-shell-card] [data-settings-card] {
    background-color: var(--background);
  }
  [data-settings-group-card] {
    background-color: var(--card);
  }
  [data-slot="sheet-overlay"] {
    background-color: rgba(0, 0, 0, 0.55);
  }
  [data-tab-group-body-id]:not([data-translucent-tab-body]) {
    background-color: var(--background);
  }
  .monaco-editor, .monaco-editor .monaco-editor-background, .monaco-editor .margin {
    background-color: rgb(10, 15, 28);
  }
  [role="dialog"] {
    background-color: var(--popover);
  }
</style>
</head>
<body data-modal-overlay-open="">
  <div id="root">
    <div class="app-layout">
      <div class="app-shell-frame" data-shell-card="">
        <div data-app-left-column="">
          <div data-app-rail-auto-hide="false"><nav class="bg-worktree-sidebar"></nav></div>
          <div data-sidebar-content-shell=""></div>
        </div>
        <div data-workspace-shell-content="" id="chat-shell">
          <div data-tab-group-strip-id=""></div>
          <div data-room-overlay-tab-id="room-1">
            <div data-native-chat-root=""></div>
          </div>
          <div data-tab-group-body-id="editor-tab">
            <div class="bg-editor-surface">
              <div class="monaco-editor">
                <div class="monaco-editor-background"></div>
                <div class="margin"></div>
                <div class="suggest-widget"></div>
              </div>
            </div>
          </div>
        </div>
        <div data-workspace-shell-content="" data-shell-card-settings="" id="settings-shell">
          <div class="settings-view-shell bg-background">
            <aside data-settings-sidebar="" class="bg-worktree-sidebar"></aside>
            <div data-settings-card="">
              <div data-settings-group-card="" class="bg-card"></div>
              <div class="bg-background" id="settings-inner-box"></div>
            </div>
          </div>
        </div>
        <div data-workspace-shell-content="" data-shell-card-page="" id="rail-shell">
          <div data-rail-page="" class="bg-background">
            <div class="bg-background" id="rail-inner-bg"></div>
            <div class="bg-card" id="rail-inner-card"></div>
          </div>
          <div data-shared-bot-pending-page="" class="bg-background"></div>
        </div>
        <div data-right-sidebar-open="">
          <div data-right-sidebar-panel-column="">
            <div data-right-sidebar-panel-card=""></div>
          </div>
        </div>
        <div data-orca-status-bar=""></div>
      </div>
    </div>
  </div>
  <!-- 模拟 Radix SheetPortal 挂载在 body 下、#root 之外 -->
  <div data-slot="sheet-overlay" data-state="open"></div>
  <div role="dialog" data-workspace-board-sheet="" data-state="open" class="workspace-kanban-sheet-content bg-worktree-sidebar">
    <section data-workspace-status="active" class="bg-worktree-sidebar">
      <div data-workspace-board-card-id="card-1"><div class="bg-background" id="kanban-card-inner"></div></div>
    </section>
  </div>
  <div data-workspace-board-card-drag-card="" id="kanban-drag-card"></div>
  <div role="dialog" data-agent-dashboard-sheet="" data-state="closed" class="workspace-kanban-sheet-content bg-worktree-sidebar">
    <div class="bg-background" id="dashboard-inner-bg"></div>
    <div class="bg-card" id="dashboard-inner-card"></div>
  </div>
  <div role="dialog" id="confirm-dialog"></div>
</body>
</html>`;

    await helperClient.send("Page.setDocumentContent", { frameId, html: mockOrcaHtml });
    helperClient.close();

    // 1. 注入全透配置（全 0），验证全部页面、卡片、编辑器透明，且看板展开时防重影隐藏底层对话区
    const cssZero = buildFullbleedCss({
      chatOverlayOpacity: 0,
      sidebarOverlayOpacity: 0,
      pageOverlayOpacity: 0,
      cardOverlayOpacity: 0,
      backdropBlurPx: 0,
    });
    const firstInject = await injectStyleIntoTarget(chrome.pageWsUrl, cssZero, { waitForReady: true });
    assert.equal(firstInject.injected, true);
    assert.equal(firstInject.hasThemeBackground, true);

    const inspectClient = new CosmicCdpClient(chrome.pageWsUrl);
    await inspectClient.connect();
    try {
      const readStyles = async () => {
        const res = await inspectClient.send("Runtime.evaluate", {
          returnByValue: true,
          expression: `(() => {
            const g = (sel) => getComputedStyle(document.querySelector(sel));
            return {
              styleNodeCount: document.querySelectorAll('#${COSMIC_STYLE_ELEMENT_ID}').length,
              chatOpacityVar: getComputedStyle(document.documentElement).getPropertyValue('--chat-canvas-opacity').trim(),
              chatBg: g('[data-native-chat-root]').backgroundColor,
              leftColBg: g('[data-app-left-column]').backgroundColor,
              leftShellBg: g('[data-sidebar-content-shell]').backgroundColor,
              rightOpenBg: g('[data-right-sidebar-open]').backgroundColor,
              rightColBg: g('[data-right-sidebar-panel-column]').backgroundColor,
              rightCardBg: g('[data-right-sidebar-panel-card]').backgroundColor,
              shellContentShadow: g('#chat-shell').boxShadow,
              chatShellOpacity: g('#chat-shell').opacity,
              chatShellPointerEvents: g('#chat-shell').pointerEvents,
              rightOpenOpacity: g('[data-right-sidebar-open]').opacity,
              leftColOpacity: g('[data-app-left-column]').opacity,
              appLayoutModalBlur: g('.app-layout').getPropertyValue('--app-layout-modal-blur').trim(),
              statusBarBg: g('[data-orca-status-bar]').backgroundColor,
              settingsShellBg: g('.settings-view-shell').backgroundColor,
              settingsSidebarBg: g('[data-settings-sidebar]').backgroundColor,
              settingsCardBg: g('[data-settings-card]').backgroundColor,
              settingsGroupCardBg: g('[data-settings-group-card]').backgroundColor,
              settingsInnerBg: g('#settings-inner-box').backgroundColor,
              sheetOverlayBg: g('[data-slot="sheet-overlay"]').backgroundColor,
              kanbanSheetBg: g('[data-workspace-board-sheet]').backgroundColor,
              kanbanLaneBg: g('[data-workspace-status="active"]').backgroundColor,
              kanbanCardInnerBg: g('#kanban-card-inner').backgroundColor,
              kanbanDragCardBg: g('#kanban-drag-card').backgroundColor,
              dashboardSheetBg: g('[data-agent-dashboard-sheet]').backgroundColor,
              dashboardInnerBg: g('#dashboard-inner-bg').backgroundColor,
              dashboardInnerCardBg: g('#dashboard-inner-card').backgroundColor,
              railPageBg: g('[data-rail-page]').backgroundColor,
              railInnerBg: g('#rail-inner-bg').backgroundColor,
              railInnerCardBg: g('#rail-inner-card').backgroundColor,
              pendingPageBg: g('[data-shared-bot-pending-page]').backgroundColor,
              editorTabBg: g('[data-tab-group-body-id="editor-tab"]').backgroundColor,
              editorSurfaceBg: g('.bg-editor-surface').backgroundColor,
              monacoBg: g('.monaco-editor').backgroundColor,
              monacoInnerBg: g('.monaco-editor-background').backgroundColor,
              monacoMarginBg: g('.monaco-editor .margin').backgroundColor,
              monacoSuggestBg: g('.monaco-editor .suggest-widget').backgroundColor,
              confirmDialogBg: g('#confirm-dialog').backgroundColor,
            };
          })()`,
        });
        return res.result.value;
      };

      const assertTransparentBg = (actual) => {
        // Chromium 将 literal transparent 序列化为 rgba(0, 0, 0, 0)，将 0% color-mix 序列化为 color(srgb ... / 0)
        assert.match(actual, /^(?:rgba\(0, 0, 0, 0\)|color\(srgb [^/]+\/ 0\))$/);
      };

      const s0 = await readStyles();
      assert.equal(s0.styleNodeCount, 1);
      assert.equal(s0.chatOpacityVar, "0%");
      assertTransparentBg(s0.chatBg);
      assertTransparentBg(s0.leftColBg);
      assertTransparentBg(s0.leftShellBg);
      assertTransparentBg(s0.rightOpenBg);
      assertTransparentBg(s0.rightColBg);
      assertTransparentBg(s0.rightCardBg);
      assert.equal(s0.shellContentShadow, "none");
      assertTransparentBg(s0.statusBarBg);
      // 设置页全透
      assertTransparentBg(s0.settingsShellBg);
      assertTransparentBg(s0.settingsSidebarBg);
      assertTransparentBg(s0.settingsCardBg);
      assertTransparentBg(s0.settingsGroupCardBg);
      assertTransparentBg(s0.settingsInnerBg);
      // 看板与仪表板全透 + 防重影隐藏底层对话与右侧栏，左侧栏保持清晰可见
      assertTransparentBg(s0.sheetOverlayBg);
      assertTransparentBg(s0.kanbanSheetBg);
      assertTransparentBg(s0.kanbanLaneBg);
      assertTransparentBg(s0.kanbanCardInnerBg);
      assert.match(s0.kanbanDragCardBg, /0\.78\)$/);
      assertTransparentBg(s0.dashboardSheetBg);
      assertTransparentBg(s0.dashboardInnerBg);
      assertTransparentBg(s0.dashboardInnerCardBg);
      assert.equal(s0.chatShellOpacity, "0");
      assert.equal(s0.chatShellPointerEvents, "none");
      assert.equal(s0.rightOpenOpacity, "0");
      assert.equal(s0.leftColOpacity, "1");
      assert.equal(s0.appLayoutModalBlur, "none");
      // 二级页与编辑器全透，但补全浮层与确认弹窗保持不透明
      assertTransparentBg(s0.railPageBg);
      assertTransparentBg(s0.railInnerBg);
      assertTransparentBg(s0.railInnerCardBg);
      assertTransparentBg(s0.pendingPageBg);
      assertTransparentBg(s0.editorTabBg);
      assertTransparentBg(s0.editorSurfaceBg);
      assertTransparentBg(s0.monacoBg);
      assertTransparentBg(s0.monacoInnerBg);
      assertTransparentBg(s0.monacoMarginBg);
      assert.equal(s0.monacoSuggestBg, "rgb(19, 28, 46)");
      assert.equal(s0.confirmDialogBg, "rgb(19, 28, 46)");

      // 2. 关闭看板抽屉：底层聊天与右侧栏立即恢复可见可交互
      await inspectClient.send("Runtime.evaluate", {
        expression: `document.querySelector('[data-workspace-board-sheet]').setAttribute('data-state', 'closed')`,
      });
      const sClosed = await readStyles();
      assert.equal(sClosed.chatShellOpacity, "1");
      assert.equal(sClosed.chatShellPointerEvents, "auto");
      assert.equal(sClosed.rightOpenOpacity, "1");

      // 3. 热重注独立 page/card 遮罩比例：必须幂等更新同一 <style> 节点并独立生效
      const cssTinted = buildFullbleedCss({
        chatOverlayOpacity: 0.25,
        sidebarOverlayOpacity: 0.2,
        pageOverlayOpacity: 0.15,
        cardOverlayOpacity: 0.3,
        backdropBlurPx: 0,
      });
      await injectStyleIntoTarget(chrome.pageWsUrl, cssTinted);
      const sTinted = await readStyles();
      assert.equal(sTinted.styleNodeCount, 1);
      assert.equal(sTinted.chatOpacityVar, "25%");
      assert.match(sTinted.chatBg, /0\.25\)$/);
      assert.match(sTinted.leftColBg, /0\.2\)$/);
      assert.match(sTinted.settingsSidebarBg, /0\.2\)$/);
      assert.match(sTinted.settingsCardBg, /0\.15\)$/);
      assert.match(sTinted.settingsGroupCardBg, /0\.3\)$/);
      assert.match(sTinted.kanbanSheetBg, /0\.15\)$/);
      assert.match(sTinted.kanbanCardInnerBg, /0\.3\)$/);
      assert.match(sTinted.railPageBg, /0\.15\)$/);
      assert.match(sTinted.railInnerCardBg, /0\.3\)$/);

      // 4. 切回普通主题（移除 data-theme-background）：应立即恢复原生实心样式，零残留
      await inspectClient.send("Runtime.evaluate", {
        expression: `document.documentElement.removeAttribute('data-theme-background')`,
      });
      const sPlain = await readStyles();
      assert.equal(sPlain.leftShellBg, "rgb(5, 7, 13)");
      assert.equal(sPlain.rightCardBg, "rgb(6, 9, 17)");
      assert.equal(sPlain.settingsCardBg, "rgb(9, 13, 22)");
      assert.notEqual(sPlain.shellContentShadow, "none");
    } finally {
      inspectClient.close();
    }
  } finally {
    await cleanupEphemeralChrome(chrome);
  }
});

test("testRealCdpComposerMouseEffectsAndVideoAnimationModes", async () => {
  const chrome = await launchEphemeralChromeForTest();
  const setupClient = new CosmicCdpClient(chrome.pageWsUrl);
  try {
    await setupClient.connect();
    await setupClient.send("Page.enable");
    const frameTree = await setupClient.send("Page.getFrameTree");
    const frameId = frameTree.frameTree.frame.id;

    // 构造带背景视频层、#root 与聊天输入框的真实页面，并在原型上埋设 pause 计数探针以精确验证三种模式
    const mockHtml = `<!DOCTYPE html>
<html class="dark" data-theme-background="">
<head>
<style>
  :root {
    --background: #090d16;
    --card: #101726;
    --foreground: #e6edf7;
    --primary: #4f46e5;
    --ring: #38bdf8;
    --border: rgba(148, 163, 184, 0.2);
    --chart-1: #38bdf8;
    --chart-3: #34d399;
    --chart-5: #c084fc;
  }
  .theme-background-video {
    position: fixed;
    inset: 0;
    z-index: -1;
    pointer-events: none;
  }
  .native-chat-appearance {
    /* 模拟 Orca 原生聊天区局部把 --ring 覆写为灰色，验证极光色板不受污染 */
    --ring: #7d828c;
  }
  .native-chat-composer-card {
    contain: paint;
    border: 1px solid var(--border);
    border-radius: 12px;
    background-color: #131c2e;
    width: 480px;
    height: 80px;
  }
</style>
<script>
  window.__nativePauseCalls = 0;
  window.__mockHidden = false;
  Object.defineProperty(document, "hidden", {
    configurable: true,
    get() { return window.__mockHidden; }
  });
  const origProtoPause = HTMLMediaElement.prototype.pause;
  HTMLMediaElement.prototype.pause = function () {
    window.__nativePauseCalls += 1;
    return origProtoPause.call(this);
  };
</script>
</head>
<body>
  <div class="theme-background-video">
    <video id="bg-video" muted loop src="about:blank"></video>
  </div>
  <div id="root" class="native-chat-appearance">
    <div data-native-chat-composer-tray-frame=""></div>
    <div class="native-chat-composer-card">
      <textarea id="chat-input"></textarea>
      <button type="button" class="bg-primary" id="send-btn">Send</button>
    </div>
    <div data-new-workspace-message-box=""></div>
  </div>
</body>
</html>`;

    await setupClient.send("Page.setDocumentContent", { frameId, html: mockHtml });
    setupClient.close();

    const evalPage = async (expression) => {
      const client = new CosmicCdpClient(chrome.pageWsUrl);
      await client.connect();
      try {
        const res = await client.send("Runtime.evaluate", {
          expression,
          awaitPromise: true,
          returnByValue: true,
        });
        if (res.exceptionDetails) {
          throw new Error(`Eval error: ${res.exceptionDetails.text}`);
        }
        return res.result?.value;
      } finally {
        client.close();
      }
    };

    // 1. 全量开启注入（极光输入框 + 4 项鼠标交互 + always 常驻动画）
    const fullCfg = {
      chatOverlayOpacity: 0,
      sidebarOverlayOpacity: 0,
      composerStyle: { enabled: true, opacity: 0.38, blurPx: 14, auroraSpeedSec: 6 },
      mouseEffects: {
        enabled: true,
        cometTrail: true,
        constellation: true,
        gravityRipple: true,
        parallax: true,
        intensity: 1,
      },
      backgroundAnimationMode: "always",
    };
    const inj1 = await injectStyleIntoTarget(chrome.pageWsUrl, buildFullbleedCss(fullCfg), {
      runtimeScript: buildRuntimeInjectionScript(fullCfg),
      waitForReady: true,
    });
    assert.equal(inj1.injected, true);
    assert.equal(inj1.runtime.canvasMounted, true);
    assert.equal(inj1.runtime.managedVideoCount, 1);
    assert.ok(inj1.runtime.starCount > 0);

    // 验证输入框玻璃/contain 释放与 Canvas 精准插在 video 与 #root 之间且 pointer-events: none
    const domAndFx = await evalPage(`(async () => {
      const card = document.querySelector(".native-chat-composer-card");
      const cardCs = getComputedStyle(card);
      const beforeCs = getComputedStyle(card, "::before");
      const bodyChildren = Array.from(document.body.children);
      const videoIdx = bodyChildren.findIndex((el) => el.classList.contains("theme-background-video"));
      const canvasEl = document.getElementById("${COSMIC_FX_CANVAS_ID}");
      const canvasIdx = bodyChildren.indexOf(canvasEl);
      const rootIdx = bodyChildren.findIndex((el) => el.id === "root");

      // 模拟指针移动与点击，触发彗星粒子、点击涟漪和背景微视差
      window.dispatchEvent(new PointerEvent("pointermove", { clientX: 120, clientY: 140 }));
      window.dispatchEvent(new PointerEvent("pointermove", { clientX: 280, clientY: 220 }));
      window.dispatchEvent(new PointerEvent("pointerdown", { clientX: 280, clientY: 220 }));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

      const state = window["${COSMIC_RUNTIME_GLOBAL_KEY}"].getState();
      const videoTransform = document.getElementById("bg-video").style.transform;
      const prevRuntimeRef = window["${COSMIC_RUNTIME_GLOBAL_KEY}"];
      window.__savedFirstRuntime = prevRuntimeRef;

      // always 模式下即使 document.hidden = true，video.pause() 也应被拦截不触发原生 pause
      window.__nativePauseCalls = 0;
      window.__mockHidden = true;
      document.getElementById("bg-video").pause();
      const pauseCallsInAlwaysHidden = window.__nativePauseCalls;
      window.__mockHidden = false;

      return {
        contain: cardCs.contain,
        backdropFilter: cardCs.backdropFilter,
        beforeBg: beforeCs.backgroundImage,
        beforePointer: beforeCs.pointerEvents,
        orderOk: videoIdx >= 0 && canvasIdx === videoIdx + 1 && rootIdx > canvasIdx,
        canvasPointer: canvasEl ? getComputedStyle(canvasEl).pointerEvents : null,
        canvasZ: canvasEl ? getComputedStyle(canvasEl).zIndex : null,
        particleCount: state.particleCount,
        rippleCount: state.rippleCount,
        starCount: state.starCount,
        videoTransform,
        pauseCallsInAlwaysHidden,
      };
    })()`);

    assert.equal(domAndFx.contain, "layout style");
    assert.match(domAndFx.backdropFilter, /blur\(14px\)/);
    assert.match(domAndFx.beforeBg, /conic-gradient/);
    // 验证起点取的是 :root 的天蓝 --chart-1 (#38bdf8 -> srgb 0.2196 0.7412 0.9725) 而非被局部冲灰的 --ring
    assert.match(domAndFx.beforeBg, /0\.219\d*\s+0\.741\d*\s+0\.972\d*/);
    assert.equal(domAndFx.beforePointer, "none");
    assert.equal(domAndFx.orderOk, true);
    assert.equal(domAndFx.canvasPointer, "none");
    assert.equal(domAndFx.canvasZ, "-1");
    assert.ok(domAndFx.particleCount > 0, "cometTrail should spawn particles");
    assert.ok(domAndFx.rippleCount > 0, "gravityRipple should spawn ripple");
    assert.ok(domAndFx.starCount > 0, "constellation should initialize stars");
    assert.match(domAndFx.videoTransform, /^scale\(1\.04\) translate3d\(/);
    assert.equal(domAndFx.pauseCallsInAlwaysHidden, 0);

    // 2. 热重注：独立关闭 cometTrail 与 parallax，切换为 visible 模式；确认旧实例被 dispose、无重复 Canvas
    const partialCfg = {
      ...fullCfg,
      mouseEffects: {
        enabled: true,
        cometTrail: false,
        constellation: true,
        gravityRipple: true,
        parallax: false,
        intensity: 1,
      },
      backgroundAnimationMode: "visible",
    };
    await injectStyleIntoTarget(chrome.pageWsUrl, buildFullbleedCss(partialCfg), {
      runtimeScript: buildRuntimeInjectionScript(partialCfg),
    });

    const partialCheck = await evalPage(`(async () => {
      const firstDisposed = window.__savedFirstRuntime.getState().disposed;
      const canvasNodes = document.querySelectorAll("#${COSMIC_FX_CANVAS_ID}").length;
      const video = document.getElementById("bg-video");

      // pointermove 不应再产生彗星粒子，也不应设置微视差 transform
      window.dispatchEvent(new PointerEvent("pointermove", { clientX: 50, clientY: 60 }));
      window.dispatchEvent(new PointerEvent("pointermove", { clientX: 300, clientY: 260 }));
      await new Promise((r) => requestAnimationFrame(r));
      const afterMove = window["${COSMIC_RUNTIME_GLOBAL_KEY}"].getState();

      // pointerdown 仍应触发引力涟漪
      window.dispatchEvent(new PointerEvent("pointerdown", { clientX: 200, clientY: 200 }));
      const afterClick = window["${COSMIC_RUNTIME_GLOBAL_KEY}"].getState();

      // visible 模式：可见时阻止 pause，隐藏时放行原生 pause
      window.__nativePauseCalls = 0;
      window.__mockHidden = false;
      video.pause();
      const callsWhileVisible = window.__nativePauseCalls;

      window.__mockHidden = true;
      document.dispatchEvent(new Event("visibilitychange"));
      const callsAfterHiddenEvent = window.__nativePauseCalls;
      window.__mockHidden = false;

      return {
        firstDisposed,
        canvasNodes,
        videoTransform: video.style.transform,
        particlesAfterMove: afterMove.particleCount,
        ripplesAfterClick: afterClick.rippleCount,
        callsWhileVisible,
        callsAfterHiddenEvent,
      };
    })()`);

    assert.equal(partialCheck.firstDisposed, true);
    assert.equal(partialCheck.canvasNodes, 1);
    assert.equal(partialCheck.videoTransform, "");
    assert.equal(partialCheck.particlesAfterMove, 0);
    assert.equal(partialCheck.ripplesAfterClick, 1);
    assert.equal(partialCheck.callsWhileVisible, 0);
    assert.ok(partialCheck.callsAfterHiddenEvent >= 1);

    // 3. 热重注：关闭全部鼠标特效 + 切回 native 模式 + 关闭极光输入框；验证零残留与原生 pause 恢复
    const nativeCfg = {
      ...fullCfg,
      composerStyle: { enabled: false },
      mouseEffects: { enabled: false },
      backgroundAnimationMode: "native",
    };
    await injectStyleIntoTarget(chrome.pageWsUrl, buildFullbleedCss(nativeCfg), {
      runtimeScript: buildRuntimeInjectionScript(nativeCfg),
    });

    const nativeCheck = await evalPage(`(() => {
      const video = document.getElementById("bg-video");
      const ownPauseDesc = Object.getOwnPropertyDescriptor(video, "pause");
      window.__nativePauseCalls = 0;
      video.pause();
      return {
        canvasExists: Boolean(document.getElementById("${COSMIC_FX_CANVAS_ID}")),
        hasOwnPauseOverride: Boolean(ownPauseDesc),
        nativePauseCalls: window.__nativePauseCalls,
        composerContain: getComputedStyle(document.querySelector(".native-chat-composer-card")).contain,
      };
    })()`);

    assert.equal(nativeCheck.canvasExists, false);
    assert.equal(nativeCheck.hasOwnPauseOverride, false);
    assert.equal(nativeCheck.nativePauseCalls, 1);
    assert.equal(nativeCheck.composerContain, "paint");

    // 4. 切回普通主题（移除 data-theme-background）：再次开启 always+全特效后移除属性，确认自动卸载 Canvas 与还原 pause
    await injectStyleIntoTarget(chrome.pageWsUrl, buildFullbleedCss(fullCfg), {
      runtimeScript: buildRuntimeInjectionScript(fullCfg),
    });
    const plainThemeCheck = await evalPage(`(async () => {
      document.documentElement.removeAttribute("data-theme-background");
      await new Promise((r) => setTimeout(r, 30));
      const video = document.getElementById("bg-video");
      return {
        canvasExists: Boolean(document.getElementById("${COSMIC_FX_CANVAS_ID}")),
        videoTransform: video.style.transform,
        hasOwnPauseOverride: Boolean(Object.getOwnPropertyDescriptor(video, "pause")),
      };
    })()`);
    assert.equal(plainThemeCheck.canvasExists, false);
    assert.equal(plainThemeCheck.videoTransform, "");
    assert.equal(plainThemeCheck.hasOwnPauseOverride, false);
  } finally {
    await cleanupEphemeralChrome(chrome);
  }
});

test("testRealCdpComposerTriStateAndProseMirrorSparks", async () => {
  const chrome = await launchEphemeralChromeForTest();
  const setupClient = new CosmicCdpClient(chrome.pageWsUrl);
  try {
    await setupClient.connect();
    await setupClient.send("Page.enable");
    const frameTree = await setupClient.send("Page.getFrameTree");
    const frameId = frameTree.frameTree.frame.id;

    // 构造贴近 Orca 真实结构的 ProseMirror contenteditable 输入框、次级 textarea 与 [data-native-chat-root]
    const mockHtml = `<!DOCTYPE html>
<html class="dark" data-theme-background="">
<head>
<style>
  :root {
    --background: #090d16;
    --card: #101726;
    --foreground: #e6edf7;
    --primary: #4f46e5;
    --ring: #38bdf8;
    --border: rgba(148, 163, 184, 0.2);
    --chart-1: #38bdf8;
    --chart-3: #34d399;
    --chart-5: #c084fc;
  }
  body { margin: 0; padding: 120px 80px; background: #090d16; }
  .native-chat-composer-card {
    contain: paint;
    border: 1px solid var(--border);
    border-radius: 12px;
    width: 520px;
    padding: 10px;
    margin-bottom: 40px;
  }
  [data-native-chat-prompt-editor] {
    min-height: 44px;
    padding: 6px 8px;
    font-size: 14px;
    line-height: 20px;
    color: #e6edf7;
    outline: none;
  }
  [data-new-workspace-message-box] {
    border: 1px solid var(--border);
    border-radius: 12px;
    width: 420px;
    padding: 8px;
  }
  textarea {
    width: 100%;
    height: 40px;
    font-size: 14px;
    line-height: 20px;
  }
</style>
</head>
<body>
  <div id="root">
    <div data-native-chat-root="true" data-native-chat-working="false" id="chat-root">
      <div class="native-chat-composer-card" id="main-card">
        <div data-native-chat-prompt-editor="" class="tiptap ProseMirror" contenteditable="true" id="pm-editor"><p id="pm-para">Hello Cosmic</p></div>
        <button type="button" class="bg-primary" id="send-btn">Send</button>
      </div>
    </div>
    <div data-new-workspace-message-box="" id="secondary-card">
      <textarea id="secondary-ta">hello</textarea>
    </div>
  </div>
</body>
</html>`;

    await setupClient.send("Page.setDocumentContent", { frameId, html: mockHtml });
    setupClient.close();

    const evalPage = async (expression) => {
      const client = new CosmicCdpClient(chrome.pageWsUrl);
      await client.connect();
      try {
        const res = await client.send("Runtime.evaluate", {
          expression,
          awaitPromise: true,
          returnByValue: true,
        });
        if (res.exceptionDetails) {
          throw new Error(`Eval error: ${res.exceptionDetails.text}`);
        }
        return res.result?.value;
      } finally {
        client.close();
      }
    };

    const triCfg = {
      chatOverlayOpacity: 0,
      sidebarOverlayOpacity: 0,
      composerStyle: {
        enabled: true,
        opacity: 0.38,
        blurPx: 14,
        auroraSpeedSec: 6,
        typingEffect: true,
        typingSparks: true,
        thinkingEffect: true,
        thinkingTheme: "deepspace",
        completionPulse: true,
      },
      mouseEffects: { enabled: false },
      backgroundAnimationMode: "native",
    };

    const inj = await injectStyleIntoTarget(chrome.pageWsUrl, buildFullbleedCss(triCfg), {
      runtimeScript: buildRuntimeInjectionScript(triCfg),
      waitForReady: true,
    });
    assert.equal(inj.injected, true);
    assert.equal(inj.runtime.sparkCanvasMounted, true);
    assert.equal(inj.runtime.sparkCanvasZIndex, "60");

    // 1. 验证 ProseMirror 输入触发 data-cosmic-typing + 顶层星尘火花绘制在光标区域附近（而非 0,0）
    const typingCheck = await evalPage(`(async () => {
      const editor = document.getElementById("pm-editor");
      const para = document.getElementById("pm-para");
      const card = document.getElementById("main-card");
      const sparkCanvas = document.getElementById("${COSMIC_SPARK_CANVAS_ID}");
      editor.focus();

      // 将 Selection 光标定位到文本节点末尾并派发 input
      const sel = window.getSelection();
      const range = document.createRange();
      const textNode = para.firstChild;
      range.setStart(textNode, textNode.textContent.length);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);

      editor.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: "!" }));
      const isTypingAttr = card.getAttribute("data-cosmic-typing");
      const isKickAttr = card.getAttribute("data-cosmic-key-kick");
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

      const cardRect = card.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const sctx = sparkCanvas.getContext("2d");

      // 检查原点 (0..30, 0..30) 没有任何误绘像素，且输入框区域内确实有星尘绘制
      const originData = sctx.getImageData(0, 0, 30, 30).data;
      let originNonZero = 0;
      for (let i = 3; i < originData.length; i += 4) if (originData[i] > 0) originNonZero++;

      const boxX = Math.max(0, Math.floor((cardRect.left - 16) * dpr));
      const boxY = Math.max(0, Math.floor((cardRect.top - 16) * dpr));
      const boxW = Math.min(sparkCanvas.width - boxX, Math.ceil((cardRect.width + 32) * dpr));
      const boxH = Math.min(sparkCanvas.height - boxY, Math.ceil((cardRect.height + 32) * dpr));
      const cardData = sctx.getImageData(boxX, boxY, boxW, boxH).data;
      let cardNonZero = 0;
      for (let i = 3; i < cardData.length; i += 4) if (cardData[i] > 0) cardNonZero++;

      const afterCs = getComputedStyle(card, "::after");
      const beforeCs = getComputedStyle(card, "::before");
      const stateNow = window["${COSMIC_RUNTIME_GLOBAL_KEY}"].getState();

      // 验证空段落 <p><br></p> 块边界兜底也不会误绘到 (0, 0)
      para.innerHTML = "<br>";
      const emptyRange = document.createRange();
      emptyRange.setStart(para, 0);
      emptyRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(emptyRange);
      await new Promise((r) => setTimeout(r, 55));
      editor.dispatchEvent(new Event("input", { bubbles: true }));
      await new Promise((r) => requestAnimationFrame(r));
      const originAfterEmpty = sctx.getImageData(0, 0, 30, 30).data;
      let originEmptyNonZero = 0;
      for (let i = 3; i < originAfterEmpty.length; i += 4) if (originAfterEmpty[i] > 0) originEmptyNonZero++;

      // 验证次级 textarea 镜像测量也能触发 data-cosmic-typing
      const ta = document.getElementById("secondary-ta");
      ta.focus();
      ta.selectionStart = ta.selectionEnd = ta.value.length;
      ta.dispatchEvent(new Event("input", { bubbles: true }));
      const secondaryTyping = document.getElementById("secondary-card").getAttribute("data-cosmic-typing");

      return {
        isTypingAttr,
        isKickAttr,
        sparkCount: stateNow.typingSparkCount,
        sparkCanvasPointer: getComputedStyle(sparkCanvas).pointerEvents,
        originNonZero,
        originEmptyNonZero,
        cardNonZero,
        typingAfterOpacity: afterCs.opacity,
        typingAfterBg: afterCs.backgroundImage,
        typingBeforeDur: beforeCs.animationDuration,
        secondaryTyping,
      };
    })()`);

    assert.equal(typingCheck.isTypingAttr, "true");
    assert.equal(typingCheck.isKickAttr, "true");
    assert.ok(typingCheck.sparkCount >= 4 && typingCheck.sparkCount <= 6);
    assert.equal(typingCheck.sparkCanvasPointer, "none");
    assert.equal(typingCheck.originNonZero, 0);
    assert.equal(typingCheck.originEmptyNonZero, 0);
    assert.ok(typingCheck.cardNonZero > 0, "Sparks should be rendered inside composer area");
    assert.ok(
      Number(typingCheck.typingAfterOpacity) > 0.5,
      `Expected typing ::after opacity > 0.5 during/after transition, got ${typingCheck.typingAfterOpacity}`
    );
    assert.match(typingCheck.typingAfterBg, /linear-gradient/);
    assert.equal(typingCheck.typingBeforeDur, "2.1s");
    assert.equal(typingCheck.secondaryTyping, "true");

    // 2. 验证 AI 思考态（data-native-chat-working="true"）+ 双态并存 + "true" -> "false" 触发完成微闪
    const thinkingAndComplete = await evalPage(`(async () => {
      const root = document.getElementById("chat-root");
      const card = document.getElementById("main-card");
      const editor = document.getElementById("pm-editor");

      // "false" -> "true" 进入思考态，不应触发完成微闪
      root.setAttribute("data-native-chat-working", "true");
      await new Promise((r) => setTimeout(r, 20));
      const completedOnStart = card.getAttribute("data-cosmic-completed");
      const thinkBeforeBg = getComputedStyle(card, "::before").backgroundImage;
      const thinkAfterBg = getComputedStyle(card, "::after").backgroundImage;

      // 思考态叠加输入：::after 应包含三层背景（顶部雷达扫描 + 顶部潮汐光晕 + 底部星轨输入条）
      editor.dispatchEvent(new Event("input", { bubbles: true }));
      const dualAfterBg = getComputedStyle(card, "::after").backgroundImage;

      // "true" -> "false" 回答完成：立即挂上 data-cosmic-completed="true" 并于 900ms 后自动移除
      root.setAttribute("data-native-chat-working", "false");
      await new Promise((r) => setTimeout(r, 30));
      const completedImmediately = card.getAttribute("data-cosmic-completed");
      const completedAnim = getComputedStyle(card).animationName;

      await new Promise((r) => setTimeout(r, 980));
      const completedAfterExpiry = card.getAttribute("data-cosmic-completed");

      return {
        completedOnStart,
        thinkBeforeBg,
        thinkAfterBg,
        dualAfterBg,
        completedImmediately,
        completedAnim,
        completedAfterExpiry,
      };
    })()`);

    assert.equal(thinkingAndComplete.completedOnStart, null);
    assert.match(thinkingAndComplete.thinkBeforeBg, /conic-gradient/);
    assert.match(thinkingAndComplete.thinkAfterBg, /radial-gradient/);
    // 双态时包含 2 个 linear-gradient + 1 个 radial-gradient
    assert.equal((thinkingAndComplete.dualAfterBg.match(/gradient\(/g) || []).length, 3);
    assert.equal(thinkingAndComplete.completedImmediately, "true");
    assert.match(thinkingAndComplete.completedAnim, /orca-cosmic-complete-glow/);
    assert.equal(thinkingAndComplete.completedAfterExpiry, null);

    // 3. 验证切回普通主题（移除 data-theme-background）彻底移除星尘画布与瞬时属性
    const cleanupCheck = await evalPage(`(async () => {
      document.getElementById("pm-editor").dispatchEvent(new Event("input", { bubbles: true }));
      document.documentElement.removeAttribute("data-theme-background");
      await new Promise((r) => setTimeout(r, 30));
      return {
        sparkCanvasExists: Boolean(document.getElementById("${COSMIC_SPARK_CANVAS_ID}")),
        lingeringAttrs: document.querySelectorAll("[data-cosmic-typing], [data-cosmic-key-kick], [data-cosmic-completed]").length,
      };
    })()`);

    assert.equal(cleanupCheck.sparkCanvasExists, false);
    assert.equal(cleanupCheck.lingeringAttrs, 0);
  } finally {
    await cleanupEphemeralChrome(chrome);
  }
});
