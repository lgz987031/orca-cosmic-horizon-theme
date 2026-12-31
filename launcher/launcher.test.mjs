//
//  launcher.test.mjs
//  orca-cosmic-horizon-theme
//
//  Created by lgz987031 on 2026/12/29.
//

import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  applyCosmicPreset,
  computeConfigHash,
  DEFAULT_COMPOSER_STYLE,
  DEFAULT_COMPOSER_TOP_WIDGET,
  DEFAULT_CONTROL_PANEL,
  DEFAULT_COSMIC_CONFIG,
  DEFAULT_MOUSE_EFFECTS,
  DEFAULT_PERFORMANCE,
  DEFAULT_USER_MESSAGE_STYLE,
  DEFAULT_VISUAL_POLISH,
  ensureAndLoadCosmicConfig,
  formatCosmicConfigWithComments,
  LIVE_OVERRIDES_STORAGE_KEY,
  normalizeCosmicConfig,
  parseJsonc,
  stripJsonComments,
} from "./cosmicConfig.mjs";
import {
  buildComposerAuroraCss,
  buildFullbleedCss,
  buildStyleInjectionScript,
  buildUserMessageGlassCss,
  COSMIC_STYLE_ELEMENT_ID,
  formatOpacityPercent,
} from "./fullbleedCss.mjs";
import {
  buildRuntimeInjectionScript,
  COSMIC_COMPOSER_STAGE_ID,
  COSMIC_CONTROL_PANEL_ID,
  COSMIC_CONTROLLER_GLOBAL_KEY,
  COSMIC_FX_CANVAS_ID,
  COSMIC_PANEL_TRIGGER_ID,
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
  // 新建页 / 创建中 / 空白占位、右侧顶 Tab 与分屏吸顶 Tab 规则
  assert.match(fullTransparentCss, /\[data-start-page\] \.native-chat-appearance\.bg-chat-canvas/);
  assert.match(fullTransparentCss, /\[data-creation-surface\] \.bg-chat-canvas/);
  assert.match(fullTransparentCss, /\[data-pane-card\]\.bg-background/);
  assert.match(fullTransparentCss, /\[data-terminal-restoring-placeholder\]/);
  assert.match(fullTransparentCss, /\.right-sidebar-activity-strip/);
  assert.match(fullTransparentCss, /--tab-inactive:\s*transparent\s*!important/);
  assert.match(fullTransparentCss, /--strip-bg-unfocused-group:\s*transparent\s*!important/);
  assert.match(fullTransparentCss, /\[data-active-tab-dock\]::before/);
  assert.match(fullTransparentCss, /\.bg-sidebar\\\/95/);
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
    "cosmicConfigCore.mjs",
    "cosmicConfig.mjs",
    "fullbleedCss.mjs",
    "composerTopStageScript.mjs",
    "cosmicControlPanelScript.mjs",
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
      userMessageStyle: {
        enabled: "yes",
        opacity: 1.8,
        blurPx: -5,
        auroraBorder: 0,
        animatedBorder: "true",
        auroraSpeedSec: 0.5,
        enterEffect: null,
        hoverSweep: 1,
      },
      composerTopWidget: {
        mode: "invalid-widget",
        size: 180,
        speed: 9.9,
        followCaret: "yes",
        interactive: 0,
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
    assert.equal(clamped.userMessageStyle.enabled, DEFAULT_USER_MESSAGE_STYLE.enabled);
    assert.equal(clamped.userMessageStyle.opacity, 1);
    assert.equal(clamped.userMessageStyle.blurPx, 0);
    assert.equal(clamped.userMessageStyle.auroraBorder, DEFAULT_USER_MESSAGE_STYLE.auroraBorder);
    assert.equal(clamped.userMessageStyle.animatedBorder, true);
    assert.equal(clamped.userMessageStyle.auroraSpeedSec, 3);
    assert.equal(clamped.userMessageStyle.enterEffect, true);
    assert.equal(clamped.userMessageStyle.hoverSweep, true);
    assert.equal(clamped.composerTopWidget.mode, DEFAULT_COMPOSER_TOP_WIDGET.mode);
    assert.equal(clamped.composerTopWidget.size, 96);
    assert.equal(clamped.composerTopWidget.speed, 2.5);
    assert.equal(clamped.composerTopWidget.followCaret, true);
    assert.equal(clamped.composerTopWidget.interactive, true);
    assert.equal(normalizeCosmicConfig({ composerTopWidget: { mode: "comet", size: 10, speed: 0.1 } }).composerTopWidget.mode, "comet");
    assert.equal(normalizeCosmicConfig({ composerTopWidget: { mode: "waveform", size: 10, speed: 0.1 } }).composerTopWidget.size, 32);
    assert.equal(normalizeCosmicConfig({ composerTopWidget: { mode: "none", speed: 0.1 } }).composerTopWidget.speed, 0.3);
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
    userMessageStyle: {
      enabled: true,
      opacity: 0.28,
      blurPx: 14,
      auroraBorder: true,
      animatedBorder: true,
      auroraSpeedSec: 15,
      enterEffect: true,
      hoverSweep: false,
    },
    composerTopWidget: {
      mode: "waveform",
      size: 60,
      speed: 1.3,
      followCaret: true,
      interactive: false,
      modeCycleEasterEgg: true,
      statusBubbles: false,
      hideNativePet: true,
    },
    mouseEffects: {
      enabled: true,
      cometTrail: false,
      constellation: true,
      gravityRipple: true,
      parallax: false,
      intensity: 1.4,
    },
    performance: {
      maxDpr: 1.25,
      pauseOffscreenBubbles: true,
      lowPowerMode: false,
    },
    visualPolish: {
      translucentActiveCard: true,
      translucentCode: false,
    },
    controlPanel: {
      enabled: true,
      showTriggerButton: false,
    },
    backgroundAnimationMode: "visible",
  };
  const formatted = formatCosmicConfigWithComments(customInput);

  // 每一个配置属性行都必须在同行末尾附带 `//` 中文注释（53 个配置键）
  const keyLines = formatted.split("\n").filter((line) => /^\s*"[^"]+":/.test(line));
  assert.equal(keyLines.length, 53);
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

  // 关闭输入框美化时不应输出任何输入框极光样式（同时关闭气泡缓动时不应保留旋转动画）
  assert.equal(
    buildComposerAuroraCss({ enabled: false, opacity: 0.38, blurPx: 14, auroraSpeedSec: 6 }),
    ""
  );
  const disabledCss = buildFullbleedCss({
    composerStyle: { enabled: false },
    userMessageStyle: { enabled: false },
  });
  assert.doesNotMatch(disabledCss, /@property --cosmic-aurora-angle/);
  assert.doesNotMatch(disabledCss, /orca-cosmic-aurora-spin/);
  assert.doesNotMatch(disabledCss, /\.native-chat-composer-card/);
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

test("testRealCdpStartPageCreationAndRightTopTabsTransparency", async () => {
  const chrome = await launchEphemeralChromeForTest();
  const setupClient = new CosmicCdpClient(chrome.pageWsUrl);
  try {
    await setupClient.connect();
    await setupClient.send("Page.enable");
    const frameTree = await setupClient.send("Page.getFrameTree");
    const frameId = frameTree.frameTree.frame.id;

    // 构造模拟新建页（StartPage）、创建面板、空白占位、右侧顶 Tab 活动条、未选中/分屏/吸顶 Tab 与右侧子面板的真实 DOM
    const mockHtml = `<!DOCTYPE html>
<html class="dark" data-theme-background="">
<head>
<style>
  :root {
    --background: rgb(9, 13, 22);
    --foreground: rgb(230, 237, 247);
    --card: rgb(16, 23, 38);
    --chat-canvas: rgb(9, 13, 22);
    --chat-pane: rgb(9, 13, 22);
    --sidebar: rgb(6, 9, 17);
    --app-canvas: rgb(6, 9, 17);
    --tab-bar: rgb(7, 11, 20);
    --tab-active: rgb(16, 23, 38);
    --tab-inactive: rgb(7, 11, 20);
    --strip-bg-unfocused-group: rgb(7, 11, 20);
    --pill-active-unfocused-mix: 60%;
    --activity-bar-surface: var(--sidebar);
    --shell-frame: rgb(5, 7, 13);
    --tab-dock-fill: var(--app-canvas);
    --tab-dock-base: var(--background);
  }
  .bg-background { background-color: var(--background); }
  .bg-card { background-color: var(--card); }
  .bg-chat-canvas { background-color: var(--chat-canvas); }
  .bg-chat-pane { background-color: var(--chat-pane); }
  .bg-sidebar { background-color: var(--sidebar); }
  .bg-sidebar\\/95 { background-color: color-mix(in oklab, var(--sidebar) 95%, transparent); }
  .bg-app-canvas { background-color: var(--app-canvas); }
  .bg-tab-bar { background-color: var(--tab-bar); }
  .bg-pill-active-bg { background-color: var(--tab-active); }
  .bg-pill-bg { background-color: var(--tab-inactive); }
  [data-unfocused-split-group] .unfocused-active-pill {
    background-color: color-mix(in srgb, var(--tab-active) var(--pill-active-unfocused-mix), var(--strip-bg-unfocused-group));
  }
  [data-shell-card] [data-right-sidebar-panel-column],
  [data-shell-card] .side-activity-bar-windows-inset {
    background-color: var(--shell-frame);
  }
  [data-right-sidebar-panel-card] {
    background-color: var(--sidebar);
  }
  .terminal-tab-strip > [data-active-tab-dock] {
    position: relative;
    background: var(--tab-dock-fill);
  }
  .terminal-tab-strip > [data-active-tab-dock]::before {
    content: "";
    position: absolute;
    inset: 0;
    background: linear-gradient(var(--tab-dock-fill), var(--tab-dock-fill)), var(--tab-dock-base);
  }
</style>
</head>
<body>
  <div id="root">
    <div class="app-layout" data-landing="">
      <div class="bg-background" id="landing-bg"></div>
      <div class="app-shell-frame" data-shell-card="">
        <div data-workspace-shell-content="">
          <!-- 主标签条（含未选中 Tab、横向吸顶 Tab 与未聚焦分屏组） -->
          <div data-tab-group-strip-id="g1" class="terminal-tab-strip">
            <button type="button" class="bg-pill-active-bg" id="main-active-tab">Active</button>
            <button type="button" class="bg-pill-bg" id="main-inactive-tab">Inactive</button>
            <div data-active-tab-dock="" id="docked-tab">Docked</div>
          </div>
          <div data-tab-group-strip-id="g2" data-unfocused-split-group="">
            <button type="button" class="unfocused-active-pill" id="unfocused-tab">Unfocused</button>
          </div>
          <!-- 统一侧边栏新建页 StartPage（不带 data-native-chat-root） -->
          <div data-start-page="" id="start-page">
            <div class="native-chat-appearance bg-chat-canvas" id="start-page-canvas">
              <div class="bg-background" id="start-page-inner-bg"></div>
              <div class="bg-card" id="start-page-inner-card"></div>
            </div>
          </div>
          <!-- 新建中 PendingNativeChatCreation -->
          <div data-creation-surface="" class="bg-background" id="creation-chat">
            <div class="tab-group-canvas bg-background" id="creation-canvas-wrap"></div>
            <div class="bg-chat-canvas" id="creation-chat-canvas"></div>
            <div class="bg-chat-pane" id="creation-chat-pane"></div>
            <div data-native-chat-root="" id="creation-chat-root"></div>
          </div>
          <!-- 新建工作区面板 WorktreeCreationPanel（无 bg-chat-canvas） -->
          <div data-creation-surface="" class="bg-background" id="creation-worktree">
            <div class="bg-background" id="creation-wt-inner-bg"></div>
            <div class="bg-card" id="creation-wt-inner-card"></div>
          </div>
          <!-- 空标签占位与终端恢复中占位 -->
          <div data-pane-card="" class="bg-background" id="empty-pane-card"></div>
          <div data-terminal-restoring-placeholder="" id="restoring-placeholder">
            <div class="bg-background" id="restoring-inner-bg"></div>
          </div>
        </div>
        <!-- 右侧栏：验证活动条按钮、子面板与脱离 data-right-sidebar-open 场景 -->
        <div data-right-sidebar-open="">
          <div data-right-sidebar-panel-column="" class="bg-app-canvas" id="right-col-open">
            <div class="right-sidebar-activity-strip" id="right-strip">
              <button type="button" data-activity-item-id="bot-activity" class="bg-pill-active-bg" id="right-active-btn">主页</button>
              <button type="button" data-activity-item-id="explorer" class="bg-pill-bg" id="right-inactive-btn">
                文件
                <span aria-hidden="true" class="bg-background" id="right-badge">3</span>
              </button>
            </div>
            <div data-right-sidebar-panel-card="" id="right-card">
              <div class="bg-sidebar/95" id="right-checks-header"></div>
              <div class="bg-background" id="right-panel-bg"></div>
              <div class="bg-tab-bar" id="right-panel-tabbar"></div>
              <div class="bg-card" id="right-panel-card"></div>
            </div>
          </div>
        </div>
        <!-- 模拟切换态短暂脱离 data-right-sidebar-open 的右侧列 -->
        <div data-right-sidebar-panel-column="" class="bg-app-canvas" id="right-col-detached"></div>
      </div>
    </div>
  </div>
</body>
</html>`;

    await setupClient.send("Page.setDocumentContent", { frameId, html: mockHtml });
    setupClient.close();

    const readStyles = async () => {
      const client = new CosmicCdpClient(chrome.pageWsUrl);
      await client.connect();
      try {
        const res = await client.send("Runtime.evaluate", {
          returnByValue: true,
          expression: `(() => {
            const g = (sel) => getComputedStyle(document.querySelector(sel));
            return {
              startPageBg: g("#start-page").backgroundColor,
              startPageCanvasBg: g("#start-page-canvas").backgroundColor,
              startPageInnerBg: g("#start-page-inner-bg").backgroundColor,
              startPageInnerCardBg: g("#start-page-inner-card").backgroundColor,
              creationChatBg: g("#creation-chat").backgroundColor,
              creationCanvasWrapBg: g("#creation-canvas-wrap").backgroundColor,
              creationChatCanvasBg: g("#creation-chat-canvas").backgroundColor,
              creationChatPaneBg: g("#creation-chat-pane").backgroundColor,
              creationChatRootBg: g("#creation-chat-root").backgroundColor,
              creationWtBg: g("#creation-worktree").backgroundColor,
              creationWtInnerBg: g("#creation-wt-inner-bg").backgroundColor,
              creationWtInnerCardBg: g("#creation-wt-inner-card").backgroundColor,
              landingBg: g("#landing-bg").backgroundColor,
              emptyPaneCardBg: g("#empty-pane-card").backgroundColor,
              restoringBg: g("#restoring-placeholder").backgroundColor,
              restoringInnerBg: g("#restoring-inner-bg").backgroundColor,
              mainActiveTabBg: g("#main-active-tab").backgroundColor,
              mainInactiveTabBg: g("#main-inactive-tab").backgroundColor,
              dockedTabBg: g("#docked-tab").backgroundColor,
              dockedTabBeforeBg: getComputedStyle(document.querySelector("#docked-tab"), "::before").backgroundImage,
              unfocusedTabBg: g("#unfocused-tab").backgroundColor,
              rightStripBg: g("#right-strip").backgroundColor,
              rightActiveBtnBg: g("#right-active-btn").backgroundColor,
              rightInactiveBtnBg: g("#right-inactive-btn").backgroundColor,
              rightBadgeBg: g("#right-badge").backgroundColor,
              rightChecksHeaderBg: g("#right-checks-header").backgroundColor,
              rightPanelBg: g("#right-panel-bg").backgroundColor,
              rightPanelTabbarBg: g("#right-panel-tabbar").backgroundColor,
              rightPanelCardBg: g("#right-panel-card").backgroundColor,
              rightColDetachedBg: g("#right-col-detached").backgroundColor,
            };
          })()`,
        });
        return res.result.value;
      } finally {
        client.close();
      }
    };

    const assertTransparentBg = (actual) => {
      assert.match(actual, /^(?:rgba\(0, 0, 0, 0\)|color\(srgb [^/]+\/ 0\))$/);
    };

    // 1. 全透模式（chat/sidebar/page 均 0，card 0.5）：验证新建页、右侧顶 Tab、子面板全透，角标圆点保底
    const zeroCfg = {
      chatOverlayOpacity: 0,
      sidebarOverlayOpacity: 0,
      pageOverlayOpacity: 0,
      cardOverlayOpacity: 0.5,
      backdropBlurPx: 0,
    };
    await injectStyleIntoTarget(chrome.pageWsUrl, buildFullbleedCss(zeroCfg), { waitForReady: true });

    const s0 = await readStyles();
    assertTransparentBg(s0.startPageBg);
    assertTransparentBg(s0.startPageCanvasBg);
    assertTransparentBg(s0.startPageInnerBg);
    assert.match(s0.startPageInnerCardBg, /0\.5\)$/);
    assertTransparentBg(s0.creationChatBg);
    assertTransparentBg(s0.creationCanvasWrapBg);
    assertTransparentBg(s0.creationChatCanvasBg);
    assertTransparentBg(s0.creationChatPaneBg);
    assertTransparentBg(s0.creationChatRootBg);
    assertTransparentBg(s0.creationWtBg);
    assertTransparentBg(s0.creationWtInnerBg);
    assert.match(s0.creationWtInnerCardBg, /0\.5\)$/);
    assertTransparentBg(s0.landingBg);
    assertTransparentBg(s0.emptyPaneCardBg);
    assertTransparentBg(s0.restoringBg);
    assertTransparentBg(s0.restoringInnerBg);

    // 顶栏与右侧顶 Tab：活跃胶囊 12% 半透，未选中完全透明，吸顶垫层透明，未聚焦分屏半透
    assert.match(s0.mainActiveTabBg, /0\.12\)$/);
    assertTransparentBg(s0.mainInactiveTabBg);
    assertTransparentBg(s0.dockedTabBg);
    assert.equal(s0.dockedTabBeforeBg, "none");
    assert.match(s0.unfocusedTabBg, /\/\s*0\.0\d+\)$/);
    assertTransparentBg(s0.rightStripBg);
    assert.match(s0.rightActiveBtnBg, /0\.12\)$/);
    assertTransparentBg(s0.rightInactiveBtnBg);
    // 角标数字圆点保底不透明，确保数字可读
    assert.equal(s0.rightBadgeBg, "rgb(9, 13, 22)");
    // 右侧子面板（bg-sidebar/95, bg-background, bg-tab-bar）透明，bg-card 走 0.5，脱离态列透明
    assertTransparentBg(s0.rightChecksHeaderBg);
    assertTransparentBg(s0.rightPanelBg);
    assertTransparentBg(s0.rightPanelTabbarBg);
    assert.match(s0.rightPanelCardBg, /0\.5\)$/);
    assertTransparentBg(s0.rightColDetachedBg);

    // 2. 非零遮罩配置：StartPage/CreationChat 单层走 chatOverlayOpacity，无 chat-canvas 的面板走 pageOverlayOpacity
    const tintedCfg = {
      chatOverlayOpacity: 0.2,
      sidebarOverlayOpacity: 0.1,
      pageOverlayOpacity: 0.15,
      cardOverlayOpacity: 0.3,
      backdropBlurPx: 0,
    };
    await injectStyleIntoTarget(chrome.pageWsUrl, buildFullbleedCss(tintedCfg));
    const sTinted = await readStyles();
    assertTransparentBg(sTinted.startPageBg);
    assert.match(sTinted.startPageCanvasBg, /0\.2\)$/);
    assertTransparentBg(sTinted.creationChatBg);
    assert.match(sTinted.creationChatCanvasBg, /0\.2\)$/);
    assert.match(sTinted.creationWtBg, /0\.15\)$/);
    assert.match(sTinted.emptyPaneCardBg, /0\.15\)$/);
    assert.match(sTinted.rightPanelCardBg, /0\.3\)$/);

    // 3. 切回普通主题（移除 data-theme-background）：恢复原生实心底色，零残留
    const resetClient = new CosmicCdpClient(chrome.pageWsUrl);
    await resetClient.connect();
    try {
      await resetClient.send("Runtime.evaluate", {
        expression: `document.documentElement.removeAttribute("data-theme-background")`,
      });
    } finally {
      resetClient.close();
    }
    const sPlain = await readStyles();
    assert.equal(sPlain.startPageCanvasBg, "rgb(9, 13, 22)");
    assert.equal(sPlain.rightActiveBtnBg, "rgb(16, 23, 38)");
    assert.equal(sPlain.mainInactiveTabBg, "rgb(7, 11, 20)");
    assert.equal(sPlain.rightColDetachedBg, "rgb(5, 7, 13)");
  } finally {
    await cleanupEphemeralChrome(chrome);
  }
});

test("testUserMessageGlassCssGenerationAndToggles", () => {
  const defaultBubbleCss = buildFullbleedCss({
    composerStyle: { enabled: false },
    userMessageStyle: {
      enabled: true,
      opacity: 0.24,
      blurPx: 12,
      auroraBorder: true,
      animatedBorder: true,
      auroraSpeedSec: 12,
      enterEffect: true,
      hoverSweep: true,
    },
  });
  // 即使关闭底部输入框美化，--cosmic-aurora-* 与旋转 keyframes 仍应定义以供气泡缓动独立工作
  assert.match(defaultBubbleCss, /--cosmic-aurora-1:\s*var\(--chart-1,\s*var\(--ring\)\)/);
  assert.match(defaultBubbleCss, /@property --cosmic-aurora-angle/);
  assert.match(defaultBubbleCss, /@keyframes orca-cosmic-aurora-spin/);
  assert.match(defaultBubbleCss, /@keyframes orca-cosmic-bubble-enter/);
  assert.match(defaultBubbleCss, /@keyframes orca-cosmic-bubble-sweep/);
  assert.match(defaultBubbleCss, /@keyframes orca-cosmic-bubble-hover-sweep/);
  assert.match(defaultBubbleCss, /\[data-native-chat-user-bubble\]/);
  assert.match(defaultBubbleCss, /--cosmic-bubble-aurora-speed:\s*12s/);
  assert.match(defaultBubbleCss, /color-mix\(in srgb,\s*var\(--card\)\s*24%,\s*transparent\)/);
  assert.match(defaultBubbleCss, /blur\(12px\)/);
  assert.match(defaultBubbleCss, /\[data-native-chat-user-bubble\]::before/);
  assert.match(defaultBubbleCss, /\[data-native-chat-user-bubble\]::after/);
  assert.match(defaultBubbleCss, /\[data-native-chat-user-bubble\]:hover::after/);
  assert.match(defaultBubbleCss, /mask-composite:\s*exclude/);
  // 右侧栏黑条修复规则同步验证
  assert.match(defaultBubbleCss, /\[data-bot-panel-sticky-header\]::before/);
  assert.match(defaultBubbleCss, /\[data-bot-panel-sticky-header\]\[data-scrolled-under\]::before/);
  assert.match(defaultBubbleCss, /--bot-item-surface:\s*transparent\s*!important/);
  assert.match(defaultBubbleCss, /button\.sticky\.bg-background/);
  assert.match(defaultBubbleCss, /\.bg-sidebar\\\/90/);

  // 关闭动态项（静态描边、无入场/悬停扫光）时仅保留静态描边，不输出扫光伪元素
  const staticOnlyCss = buildUserMessageGlassCss({
    enabled: true,
    opacity: 0.2,
    blurPx: 0,
    auroraBorder: true,
    animatedBorder: false,
    enterEffect: false,
    hoverSweep: false,
  });
  assert.match(staticOnlyCss, /\[data-native-chat-user-bubble\]::before/);
  assert.doesNotMatch(staticOnlyCss, /orca-cosmic-aurora-spin/);
  assert.doesNotMatch(staticOnlyCss, /orca-cosmic-bubble-sweep/);
  assert.doesNotMatch(staticOnlyCss, /orca-cosmic-bubble-hover-sweep/);
  assert.doesNotMatch(staticOnlyCss, /斜向极光扫光层/);
  assert.match(staticOnlyCss, /backdrop-filter:\s*none\s*!important/);

  // 关闭极光描边时不生成 ::before 渐变描边规则
  const noBorderCss = buildUserMessageGlassCss({
    enabled: true,
    opacity: 0.2,
    blurPx: 0,
    auroraBorder: false,
  });
  assert.doesNotMatch(noBorderCss, /mask-composite:\s*exclude/);
  assert.doesNotMatch(noBorderCss, /\[data-native-chat-user-bubble\]::before\s*\{/);

  // 关闭用户消息气泡美化时返回空字符串
  assert.equal(
    buildUserMessageGlassCss({ enabled: false, opacity: 0.24, blurPx: 12, auroraBorder: true }),
    ""
  );
});

test("testRealCdpRightSidebarStickyHeadersAndUserBubbleGlass", async () => {
  const chrome = await launchEphemeralChromeForTest();
  const setupClient = new CosmicCdpClient(chrome.pageWsUrl);
  try {
    await setupClient.connect();
    await setupClient.send("Page.enable");
    const frameTree = await setupClient.send("Page.getFrameTree");
    const frameId = frameTree.frameTree.frame.id;

    // 构造模拟图 1 Bot 主页吸顶头、图 2 事项详情头与卡片、Ports/Settings/FileExplorer 右侧面板，以及图 3 用户消息气泡的真实 DOM
    const mockHtml = `<!DOCTYPE html>
<html class="dark" data-theme-background="">
<head>
<style>
  :root {
    --background: rgb(9, 13, 22);
    --foreground: rgb(230, 237, 247);
    --card: rgb(16, 23, 38);
    --muted: rgb(18, 26, 43);
    --sidebar: rgb(6, 9, 17);
    --primary: #4f46e5;
    --ring: #38bdf8;
    --border: rgba(148, 163, 184, 0.2);
    --chart-1: #38bdf8;
    --chart-3: #34d399;
    --chart-5: #c084fc;
    --chat-canvas: rgb(9, 13, 22);
    --chat-user-surface: rgb(19, 28, 46);
    --chat-code-surface: rgb(11, 17, 32);
    --chat-inline-code-surface: rgb(19, 32, 56);
    --chat-mention-surface: rgb(30, 41, 59);
  }
  .bg-background { background-color: var(--background); }
  .bg-sidebar { background-color: var(--sidebar); }
  .bg-sidebar\\/90 { background-color: color-mix(in oklab, var(--sidebar) 90%, transparent); }
  .bg-muted { background-color: var(--muted); }
  .dark\\:bg-muted { background-color: var(--muted); }
  .bg-chat-user-surface { background-color: var(--chat-user-surface); }
  .before\\:bg-sidebar::before { content: ""; position: absolute; inset: 0; background-color: var(--sidebar); }
  .bg-\\[var\\(--bot-item-surface\\,var\\(--sidebar\\)\\)\\] { background-color: var(--bot-item-surface, var(--sidebar)); }
  [data-native-chat-user-bubble] .native-chat-markdown pre {
    background-color: var(--chat-canvas);
    background-image: linear-gradient(var(--chat-code-surface), var(--chat-code-surface));
  }
  [data-native-chat-user-bubble] [data-orca-mention="bot"] {
    background: var(--chat-mention-surface);
  }
</style>
</head>
<body>
  <div id="root">
    <div class="app-shell-frame" data-shell-card="">
      <div data-workspace-shell-content="">
        <div data-native-chat-root="true" data-native-chat-message-author="user">
          <div data-native-chat-user-bubble="" class="bg-chat-user-surface rounded-xl border border-transparent" id="user-bubble">
            <div class="native-chat-markdown">
              <span data-orca-mention="bot" id="bubble-mention">@方案调研</span>
              <code id="bubble-inline-code">config.json</code>
              <pre id="bubble-code-block">const x = 1;</pre>
            </div>
          </div>
          <!-- 模拟缩略图/引导页气泡（无 data-native-chat-user-bubble），验证不误伤 -->
          <div class="bg-chat-user-surface" id="preview-bubble">Preview</div>
        </div>
      </div>
      <div data-right-sidebar-open="">
        <div data-right-sidebar-panel-column="">
          <div data-right-sidebar-panel-card="" id="right-panel-card">
            <!-- 图 1：Bot 主页吸顶头部 -->
            <div data-bot-panel-sticky-header="" class="sticky before:bg-sidebar" id="bot-sticky-header">方案调研</div>
            <!-- 图 2：事项详情页头部与评论/关闭说明卡片 -->
            <div data-bot-item-pane="" id="bot-item-pane">
              <div class="sticky top-0 bg-[var(--bot-item-surface,var(--sidebar))]" id="bot-item-header">#64 事项详情</div>
              <div class="dark:bg-muted rounded-[12px]" id="bot-comment-card">评论卡片</div>
              <p class="bg-muted rounded-md" id="bot-close-note">已完成：说明</p>
              <span class="bg-muted" id="bot-inline-badge">标签</span>
            </div>
            <!-- 其他右侧栏 Tab 残余黑条与文件树搜索浮层 -->
            <button type="button" class="sticky top-0 bg-background" id="ports-sticky-btn">Local Ports</button>
            <div class="bg-sidebar/90" id="bot-settings-bar">Actions</div>
            <div class="absolute inset-0 bg-sidebar" data-ignore-file-explorer-keys="true" id="file-search-overlay">Search</div>
          </div>
        </div>
      </div>
    </div>
  </div>
</body>
</html>`;

    await setupClient.send("Page.setDocumentContent", { frameId, html: mockHtml });
    setupClient.close();

    const readStyles = async () => {
      const client = new CosmicCdpClient(chrome.pageWsUrl);
      await client.connect();
      try {
        const res = await client.send("Runtime.evaluate", {
          returnByValue: true,
          expression: `(() => {
            const g = (sel) => getComputedStyle(document.querySelector(sel));
            const gb = (sel) => getComputedStyle(document.querySelector(sel), "::before");
            return {
              stickyBeforeBg: gb("#bot-sticky-header").backgroundColor,
              stickyBeforeBlur: gb("#bot-sticky-header").backdropFilter,
              itemHeaderBg: g("#bot-item-header").backgroundColor,
              itemHeaderBlur: g("#bot-item-header").backdropFilter,
              commentCardBg: g("#bot-comment-card").backgroundColor,
              closeNoteBg: g("#bot-close-note").backgroundColor,
              inlineBadgeBg: g("#bot-inline-badge").backgroundColor,
              portsStickyBg: g("#ports-sticky-btn").backgroundColor,
              botSettingsBarBg: g("#bot-settings-bar").backgroundColor,
              fileSearchOverlayBg: g("#file-search-overlay").backgroundColor,
              fileSearchOverlayBlur: g("#file-search-overlay").backdropFilter,
              bubbleBgColor: g("#user-bubble").backgroundColor,
              bubbleBgImg: g("#user-bubble").backgroundImage,
              bubbleBlur: g("#user-bubble").backdropFilter,
              bubbleBeforeBg: gb("#user-bubble").backgroundImage,
              bubbleBeforeAnim: gb("#user-bubble").animationName,
              bubbleCodeBg: g("#bubble-code-block").backgroundColor,
              bubbleCodeBgImg: g("#bubble-code-block").backgroundImage,
              bubbleInlineCodeBg: g("#bubble-inline-code").backgroundColor,
              bubbleMentionBg: g("#bubble-mention").backgroundColor,
              previewBubbleBg: g("#preview-bubble").backgroundColor,
            };
          })()`,
        });
        return res.result.value;
      } finally {
        client.close();
      }
    };

    const assertTransparentBg = (actual) => {
      assert.match(actual, /^(?:rgba\(0, 0, 0, 0\)|color\(srgb [^/]+\/ 0\))$/);
    };

    // 1. 默认星际玻璃气泡 + 右侧栏黑条修复验证
    const cfg = {
      chatOverlayOpacity: 0,
      sidebarOverlayOpacity: 0,
      pageOverlayOpacity: 0,
      cardOverlayOpacity: 0.5,
      backdropBlurPx: 0,
      composerStyle: { enabled: true },
      userMessageStyle: { enabled: true, opacity: 0.24, blurPx: 12, auroraBorder: true },
    };
    await injectStyleIntoTarget(chrome.pageWsUrl, buildFullbleedCss(cfg), { waitForReady: true });

    const s1 = await readStyles();
    // 图 1 头部未滚动时完全透明无模糊
    assertTransparentBg(s1.stickyBeforeBg);
    assert.equal(s1.stickyBeforeBlur, "none");
    // 图 2 事项头透明带轻磨砂，评论/关闭卡片统一走 cardOverlayOpacity (0.5)，小徽章不受影响
    assertTransparentBg(s1.itemHeaderBg);
    assert.match(s1.itemHeaderBlur, /blur\(8px\)/);
    assert.match(s1.commentCardBg, /0\.5\)$/);
    assert.match(s1.closeNoteBg, /0\.5\)$/);
    assert.equal(s1.inlineBadgeBg, "rgb(18, 26, 43)");
    // Ports 吸顶按钮与 Bot 设置条透明，文件树搜索浮层保持高透磨砂防重影
    assertTransparentBg(s1.portsStickyBg);
    assertTransparentBg(s1.botSettingsBarBg);
    assert.match(s1.fileSearchOverlayBg, /0\.78\)$/);
    assert.match(s1.fileSearchOverlayBlur, /blur\(12px\)/);
    // 图 3 用户消息气泡呈现 24% 玻璃底 + 12px 磨砂 + 全部气泡缓动极光描边（12s 旋转）+ 内部代码块通透
    assert.match(s1.bubbleBgColor, /0\.24\)$/);
    assert.match(s1.bubbleBgImg, /linear-gradient/);
    assert.match(s1.bubbleBlur, /blur\(12px\)/);
    assert.match(s1.bubbleBeforeBg, /conic-gradient/);
    assert.equal(s1.bubbleBeforeAnim, "orca-cosmic-aurora-spin");
    assert.match(s1.bubbleCodeBg, /0\.42\)$/);
    assert.equal(s1.bubbleCodeBgImg, "none");
    assert.notEqual(s1.bubbleInlineCodeBg, "rgb(19, 32, 56)");
    assert.match(s1.bubbleMentionBg, /0\.2\)$/);
    // 预览缩略图气泡未被误改
    assert.equal(s1.previewBubbleBg, "rgb(19, 28, 46)");

    // 2. 模拟 Bot 主页列表向下滚动（添加 data-scrolled-under）：头部切换为 22% 透光微磨砂防止重叠文字
    const scrollClient = new CosmicCdpClient(chrome.pageWsUrl);
    await scrollClient.connect();
    try {
      await scrollClient.send("Runtime.evaluate", {
        expression: `document.getElementById("bot-sticky-header").setAttribute("data-scrolled-under", "")`,
      });
    } finally {
      scrollClient.close();
    }
    const sScrolled = await readStyles();
    assert.match(sScrolled.stickyBeforeBg, /0\.22\)$/);
    assert.match(sScrolled.stickyBeforeBlur, /blur\(10px\)/);

    // 3. 关闭 animatedBorder 切回静态描边：::before 改为 linear-gradient 且 animationName 为 none
    await injectStyleIntoTarget(
      chrome.pageWsUrl,
      buildFullbleedCss({ ...cfg, userMessageStyle: { ...cfg.userMessageStyle, animatedBorder: false } })
    );
    const sStatic = await readStyles();
    assert.match(sStatic.bubbleBeforeBg, /linear-gradient/);
    assert.equal(sStatic.bubbleBeforeAnim, "none");

    // 4. 关闭 userMessageStyle 开关：用户气泡立刻恢复原实心底色
    await injectStyleIntoTarget(
      chrome.pageWsUrl,
      buildFullbleedCss({ ...cfg, userMessageStyle: { enabled: false } })
    );
    const sDisabled = await readStyles();
    assert.equal(sDisabled.bubbleBgColor, "rgb(19, 28, 46)");
    assert.equal(sDisabled.bubbleBlur, "none");
  } finally {
    await cleanupEphemeralChrome(chrome);
  }
});

test("testRealCdpComposerTopStageAllModesAndDisposal", async () => {
  const chrome = await launchEphemeralChromeForTest();
  const setupClient = new CosmicCdpClient(chrome.pageWsUrl);
  try {
    await setupClient.connect();
    await setupClient.send("Page.enable");
    const frameTree = await setupClient.send("Page.getFrameTree");
    const frameId = frameTree.frameTree.frame.id;

    // 构造带 mock Orca Pet IPC、可见输入框与可选附件托盘的测试页面，全面验证 pet / comet / waveform / none 四模式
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
  body { margin: 0; padding: 240px 80px 40px; background: #090d16; }
  [data-native-chat-composer-tray-frame] {
    width: 520px;
    height: 30px;
    border-radius: 10px 10px 0 0;
    background: rgba(16, 23, 38, 0.5);
  }
  .native-chat-composer-card {
    width: 520px;
    height: 82px;
    border-radius: 12px;
    background: rgba(16, 23, 38, 0.6);
    padding: 8px;
    box-sizing: border-box;
  }
  [data-native-chat-prompt-editor] {
    min-height: 40px;
    color: #e6edf7;
    outline: none;
  }
</style>
<script>
  // 生成真实透明 RGBA PNG 精灵图二进制供 mock window.api.pet.read 返回
  async function createMockSpritesheetArrayBuffer() {
    const c = document.createElement("canvas");
    c.width = 64 * 4;
    c.height = 64 * 9;
    const ctx = c.getContext("2d");
    const colors = ["#38bdf8", "#818cf8", "#c084fc", "#34d399", "#fbbf24", "#f87171", "#2dd4bf", "#60a5fa", "#a78bfa"];
    for (let row = 0; row < 9; row++) {
      for (let col = 0; col < 4; col++) {
        ctx.fillStyle = colors[row];
        ctx.beginPath();
        ctx.arc(col * 64 + 32, row * 64 + 32, 18, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const blob = await new Promise((res) => c.toBlob(res, "image/png"));
    return await blob.arrayBuffer();
  }

  window.__petReadCalls = [];
  window.__uiListeners = new Set();
  window.__unsubCount = 0;
  window.__revokedUrls = [];
  const origRevoke = URL.revokeObjectURL.bind(URL);
  URL.revokeObjectURL = function (url) {
    window.__revokedUrls.push(url);
    return origRevoke(url);
  };

  const mockCustomPet = {
    id: "custom-gem-1",
    label: "紫曜现场 · 测试宠物",
    fileName: "spritesheet.png",
    mimeType: "image/png",
    kind: "bundle",
    sprite: {
      frameWidth: 64,
      frameHeight: 64,
      columns: 4,
      rows: 9,
      fps: 8,
      defaultAnimation: "idle",
      animations: {
        idle: { row: 0, frames: 4, frameDurationsMs: [120, 120, 120, 120] },
        "running-right": { row: 1, frames: 4, frameDurationsMs: [100, 100, 100, 100] },
        "running-left": { row: 2, frames: 4, frameDurationsMs: [100, 100, 100, 100] },
        waving: { row: 3, frames: 4, frameDurationsMs: [100, 100, 100, 100] },
        jumping: { row: 4, frames: 4, frameDurationsMs: [100, 100, 100, 100] },
        waiting: { row: 6, frames: 4, frameDurationsMs: [120, 120, 120, 120] },
        running: { row: 7, frames: 4, frameDurationsMs: [100, 100, 100, 100] },
        review: { row: 8, frames: 4, frameDurationsMs: [120, 120, 120, 120] },
      },
    },
  };

  window.api = {
    ui: {
      get: async () => ({ petId: "custom-gem-1", customPets: [mockCustomPet] }),
      onStateChanged: (cb) => {
        window.__uiListeners.add(cb);
        return () => {
          window.__uiListeners.delete(cb);
          window.__unsubCount += 1;
        };
      },
    },
    pet: {
      read: async (id, fileName, kind) => {
        window.__petReadCalls.push({ id, fileName, kind });
        return await createMockSpritesheetArrayBuffer();
      },
    },
  };
</script>
</head>
<body>
  <div id="root">
    <div data-native-chat-root="true" data-native-chat-working="false" id="chat-root">
      <div data-native-chat-dock="">
        <div data-native-chat-composer-tray-frame="" id="tray-frame" hidden>Tray Notice</div>
        <div class="native-chat-composer-card" id="main-card">
          <div data-native-chat-prompt-editor="" class="ProseMirror" contenteditable="true" id="pm-editor"><p>Hi</p></div>
        </div>
      </div>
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

    const baseCfg = {
      chatOverlayOpacity: 0,
      sidebarOverlayOpacity: 0,
      composerStyle: { enabled: true, typingEffect: true, typingSparks: true, thinkingEffect: true, completionPulse: true },
      mouseEffects: { enabled: false },
      backgroundAnimationMode: "native",
    };

    // 1. mode: "pet" —— 验证动态读取自定义宠物（3 参数调用）、挂在 body、托盘避让、四态动作与互动
    const petCfg = {
      ...baseCfg,
      composerTopWidget: { mode: "pet", size: 52, speed: 1, followCaret: true, interactive: true },
    };
    await injectStyleIntoTarget(chrome.pageWsUrl, buildFullbleedCss(petCfg), {
      runtimeScript: buildRuntimeInjectionScript(petCfg),
      waitForReady: true,
    });

    const petCheck = await evalPage(`(async () => {
      // 等待异步精灵图加载并跑几帧
      for (let i = 0; i < 20; i++) {
        const st = window["${COSMIC_RUNTIME_GLOBAL_KEY}"].getState().composerStage;
        if (st && st.petLoaded && st.visible) break;
        await new Promise((r) => setTimeout(r, 30));
      }
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

      const stage = document.getElementById("${COSMIC_COMPOSER_STAGE_ID}");
      const hitbox = stage.querySelector("[data-cosmic-pet-hitbox]");
      const petCanvas = stage.querySelector("canvas");
      const card = document.getElementById("main-card");
      const tray = document.getElementById("tray-frame");
      const chatRoot = document.getElementById("chat-root");
      const editor = document.getElementById("pm-editor");

      // 检查精灵画布有实际像素绘制
      const pData = petCanvas.getContext("2d").getImageData(0, 0, petCanvas.width, petCanvas.height).data;
      let drawnPixels = 0;
      for (let i = 3; i < pData.length; i += 4) if (pData[i] > 0) drawnPixels++;

      // 展示附件托盘后，舞台必须贴合到托盘顶沿之上而非落到被下推的输入框顶沿，绝不遮挡托盘内容
      tray.hidden = false;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const trayRect = tray.getBoundingClientRect();
      const cardRectWithTray = card.getBoundingClientRect();
      const stageBottomWithTray = Number.parseFloat(stage.style.top) + Number.parseFloat(stage.style.height);
      tray.hidden = true;
      await new Promise((r) => requestAnimationFrame(r));

      // AI 思考态 -> waiting
      chatRoot.setAttribute("data-native-chat-working", "true");
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const animWhileThinking = window["${COSMIC_RUNTIME_GLOBAL_KEY}"].getState().composerStage.currentAnim;

      // 答完瞬间 "true" -> "false" -> jumping 欢呼
      chatRoot.setAttribute("data-native-chat-working", "false");
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const animOnComplete = window["${COSMIC_RUNTIME_GLOBAL_KEY}"].getState().composerStage.currentAnim;

      // 悬停/点击宠物互动与打字联动
      hitbox.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      await new Promise((r) => requestAnimationFrame(r));
      const animOnClick = window["${COSMIC_RUNTIME_GLOBAL_KEY}"].getState().composerStage.currentAnim;

      // 模拟用户在设置里切换为非自定义宠物，验证 onStateChanged 自动回退内置小精灵并释放旧 Blob URL
      for (const cb of window.__uiListeners) {
        cb({ petId: "claude-the-mage", customPets: [] });
      }
      await new Promise((r) => setTimeout(r, 40));
      const afterSwitch = window["${COSMIC_RUNTIME_GLOBAL_KEY}"].getState().composerStage;

      // 切回输入框内确保没有被插入任何子 DOM
      const stageInsideCard = card.contains(stage);

      return {
        mountedOnBody: stage.parentNode === document.body,
        stageInsideCard,
        stagePointer: getComputedStyle(stage).pointerEvents,
        stageZ: getComputedStyle(stage).zIndex,
        hitboxPointer: getComputedStyle(hitbox).pointerEvents,
        petReadCalls: window.__petReadCalls,
        drawnPixels,
        trayTop: trayRect.top,
        cardTopWithTray: cardRectWithTray.top,
        stageBottomWithTray,
        animWhileThinking,
        animOnComplete,
        animOnClick,
        afterSwitchSource: afterSwitch.petSource,
        revokedCount: window.__revokedUrls.length,
        editorStillClean: editor.textContent === "Hi",
      };
    })()`);

    assert.equal(petCheck.mountedOnBody, true);
    assert.equal(petCheck.stageInsideCard, false);
    assert.equal(petCheck.stagePointer, "none");
    assert.equal(petCheck.stageZ, "45");
    assert.equal(petCheck.hitboxPointer, "auto");
    assert.equal(petCheck.petReadCalls.length, 1);
    assert.deepEqual(petCheck.petReadCalls[0], {
      id: "custom-gem-1",
      fileName: "spritesheet.png",
      kind: "bundle",
    });
    assert.ok(petCheck.drawnPixels > 50, "Custom pet spritesheet should draw visible pixels");
    assert.ok(
      petCheck.stageBottomWithTray <= petCheck.trayTop + 4 && petCheck.cardTopWithTray >= petCheck.trayTop + 20,
      "Stage must sit above visible tray top edge rather than overlapping tray into card top"
    );
    assert.equal(petCheck.animWhileThinking, "waiting");
    assert.equal(petCheck.animOnComplete, "jumping");
    assert.equal(petCheck.animOnClick, "jumping");
    assert.equal(petCheck.afterSwitchSource, "fallback");
    assert.ok(petCheck.revokedCount >= 1, "Old pet blob URL should be revoked on pet switch");
    assert.equal(petCheck.editorStillClean, true);

    // 2. mode: "comet" —— 热切星际彗星光球轨道，验证清理旧订阅、绘制光球且无重复 DOM
    const cometCfg = {
      ...baseCfg,
      composerTopWidget: { mode: "comet", size: 52, speed: 1.2, followCaret: true, interactive: true },
    };
    await injectStyleIntoTarget(chrome.pageWsUrl, buildFullbleedCss(cometCfg), {
      runtimeScript: buildRuntimeInjectionScript(cometCfg),
    });
    const cometCheck = await evalPage(`(async () => {
      document.getElementById("pm-editor").dispatchEvent(new Event("input", { bubbles: true }));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const stage = document.getElementById("${COSMIC_COMPOSER_STAGE_ID}");
      const cv = stage.querySelector("canvas");
      const data = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data;
      let nonZero = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] > 0) nonZero++;
      return {
        stageCount: document.querySelectorAll("#${COSMIC_COMPOSER_STAGE_ID}").length,
        modeAttr: stage.getAttribute("data-cosmic-stage-mode"),
        unsubCount: window.__unsubCount,
        nonZero,
        height: stage.style.height,
      };
    })()`);
    assert.equal(cometCheck.stageCount, 1);
    assert.equal(cometCheck.modeAttr, "comet");
    assert.equal(cometCheck.unsubCount, 1, "Previous pet onStateChanged listener must be unsubscribed on hot-reload");
    assert.ok(cometCheck.nonZero > 20, "Comet mode should draw luminous orb & trail");
    assert.equal(cometCheck.height, "28px");

    // 3. mode: "waveform" —— 热切星尘声波光带，验证打字激起波峰绘制
    const waveCfg = {
      ...baseCfg,
      composerTopWidget: { mode: "waveform", size: 52, speed: 1, followCaret: true, interactive: true },
    };
    await injectStyleIntoTarget(chrome.pageWsUrl, buildFullbleedCss(waveCfg), {
      runtimeScript: buildRuntimeInjectionScript(waveCfg),
    });
    const waveCheck = await evalPage(`(async () => {
      document.getElementById("pm-editor").dispatchEvent(new Event("input", { bubbles: true }));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const stage = document.getElementById("${COSMIC_COMPOSER_STAGE_ID}");
      const cv = stage.querySelector("canvas");
      const data = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data;
      let nonZero = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] > 0) nonZero++;
      return {
        modeAttr: stage.getAttribute("data-cosmic-stage-mode"),
        nonZero,
        height: stage.style.height,
      };
    })()`);
    assert.equal(waveCheck.modeAttr, "waveform");
    assert.ok(waveCheck.nonZero > 20, "Waveform mode should render stardust wave bars");
    assert.equal(waveCheck.height, "24px");

    // 4. mode: "none" —— 关闭顶沿舞台，验证零 DOM 残留
    const noneCfg = {
      ...baseCfg,
      composerTopWidget: { mode: "none" },
    };
    await injectStyleIntoTarget(chrome.pageWsUrl, buildFullbleedCss(noneCfg), {
      runtimeScript: buildRuntimeInjectionScript(noneCfg),
    });
    const noneCheck = await evalPage(`(() => ({
      stageExists: Boolean(document.getElementById("${COSMIC_COMPOSER_STAGE_ID}")),
      stageState: window["${COSMIC_RUNTIME_GLOBAL_KEY}"].getState().composerStage,
    }))()`);
    assert.equal(noneCheck.stageExists, false);
    assert.equal(noneCheck.stageState.mode, "none");
    assert.equal(noneCheck.stageState.mounted, false);
  } finally {
    await cleanupEphemeralChrome(chrome);
  }
});

test("testPerformanceVisualPolishControlPanelAndPresets", () => {
  // 验证新增默认配置值与越界钳制
  const defaults = normalizeCosmicConfig({});
  assert.deepEqual(defaults.performance, DEFAULT_PERFORMANCE);
  assert.deepEqual(defaults.visualPolish, DEFAULT_VISUAL_POLISH);
  assert.deepEqual(defaults.controlPanel, DEFAULT_CONTROL_PANEL);
  assert.equal(defaults.composerTopWidget.modeCycleEasterEgg, DEFAULT_COMPOSER_TOP_WIDGET.modeCycleEasterEgg);
  assert.equal(defaults.composerTopWidget.statusBubbles, DEFAULT_COMPOSER_TOP_WIDGET.statusBubbles);
  assert.equal(defaults.composerTopWidget.hideNativePet, DEFAULT_COMPOSER_TOP_WIDGET.hideNativePet);

  const clamped = normalizeCosmicConfig({
    performance: { maxDpr: 4.5, pauseOffscreenBubbles: false, lowPowerMode: true },
    visualPolish: { translucentActiveCard: false, translucentCode: true },
    controlPanel: { enabled: false, showTriggerButton: false },
  });
  assert.equal(clamped.performance.maxDpr, 2);
  assert.equal(clamped.performance.pauseOffscreenBubbles, false);
  assert.equal(clamped.performance.lowPowerMode, true);
  assert.equal(clamped.visualPolish.translucentActiveCard, false);
  assert.equal(clamped.visualPolish.translucentCode, true);
  assert.equal(clamped.controlPanel.enabled, false);
  assert.equal(clamped.controlPanel.showTriggerButton, false);

  const lowDpr = normalizeCosmicConfig({ performance: { maxDpr: 0.2 } });
  assert.equal(lowDpr.performance.maxDpr, 1);

  // 验证 3 套场景预设（全效炫酷 / 极简办公 / 省电模式）与哈希确定性
  const full = applyCosmicPreset(defaults, "full");
  assert.equal(full.composerTopWidget.mode, "pet");
  assert.equal(full.mouseEffects.enabled, true);
  assert.equal(full.performance.lowPowerMode, false);

  const minimal = applyCosmicPreset(defaults, "minimal");
  assert.equal(minimal.composerTopWidget.mode, "waveform");
  assert.equal(minimal.mouseEffects.enabled, false);
  assert.equal(minimal.userMessageStyle.animatedBorder, false);

  const powersave = applyCosmicPreset(defaults, "powersave");
  assert.equal(powersave.performance.lowPowerMode, true);
  assert.equal(powersave.performance.maxDpr, 1);
  assert.equal(powersave.backgroundAnimationMode, "visible");

  const hashA1 = computeConfigHash(defaults);
  const hashA2 = computeConfigHash(normalizeCosmicConfig({}));
  const hashB = computeConfigHash({ ...defaults, chatOverlayOpacity: 0.35 });
  assert.equal(hashA1, hashA2);
  assert.notEqual(hashA1, hashB);

  // 验证新增 CSS 规则：离屏暂停、低功耗模糊收敛、侧栏选中卡、代码块、浅色模式精校、原生宠物隐藏
  const cssDefault = buildFullbleedCss(defaults);
  assert.match(cssDefault, /data-cosmic-offscreen="true"\]::before/);
  assert.match(cssDefault, /animation-play-state: paused !important/);
  assert.match(cssDefault, /data-worktree-card-surface\]\[data-worktree-card-active="primary"\]/);
  assert.match(cssDefault, /data-native-chat-code-block\]/);
  assert.match(cssDefault, /\.native-chat-markdown code:not\(pre code\)/);
  assert.match(cssDefault, /:root\[data-theme-background\]:not\(\.dark\)/);
  assert.match(cssDefault, /:root\[data-theme-background\]\[data-cosmic-hide-native-pet="true"\]/);

  const cssDisabledPolish = buildFullbleedCss({
    visualPolish: { translucentActiveCard: false, translucentCode: false },
  });
  assert.doesNotMatch(cssDisabledPolish, /data-worktree-card-surface\]\[data-worktree-card-active="primary"\]/);
  assert.doesNotMatch(cssDisabledPolish, /:root\[data-theme-background\] \[data-native-chat-code-block\] \{/);
});

test("testRealCdpControlPanelPresetsLiveOverridesAndBaseHashConflict", async (t) => {
  const chromePath = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  if (!fs.existsSync(chromePath)) {
    t.skip("Google Chrome not installed");
    return;
  }

  const chrome = await launchEphemeralChromeForTest();
  // 使用临时本地 HTTP 服务提供非 opaque origin 页面，真实验证 localStorage 实时持久化与冲突防覆盖
  const mockHtml = `<!doctype html>
<html class="dark" data-theme-background="true" style="--background:#0a0f1d;--card:#111a2e;--sidebar:#0b1120;--foreground:#e5eefb;--border:#26344d;--ring:#38bdf8;--primary:#818cf8;--chart-3:#34d399;--chart-5:#c084fc;">
<head><meta charset="utf-8"><style>
  body { margin: 0; background: #0a0f1d; color: #e5eefb; }
  [data-orca-status-bar] { position: fixed; left: 0; right: 0; bottom: 0; height: 24px; background: #0b1120; }
  [data-native-chat-viewport] { background: rgb(10, 15, 29); height: 400px; }
</style></head>
<body>
  <div data-native-chat-viewport="" id="vp">Chat</div>
  <div data-orca-status-bar="" id="status-bar">Status</div>
</body>
</html>`;
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(mockHtml);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port: httpPort } = server.address();

  try {
    const setupClient = new CosmicCdpClient(chrome.pageWsUrl);
    await setupClient.connect();
    await setupClient.send("Page.enable");
    await setupClient.send("Page.navigate", { url: `http://127.0.0.1:${httpPort}/` });
    // 等待页面 DOM 就绪
    for (let i = 0; i < 30; i++) {
      const check = await setupClient.send("Runtime.evaluate", {
        expression: `Boolean(document.getElementById("status-bar"))`,
        returnByValue: true,
      });
      if (check.result?.value) {
        break;
      }
      await new Promise((r) => setTimeout(r, 30));
    }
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

    // 1. 首次注入配置 A（清空历史缓存）
    await evalPage(`(() => { localStorage.removeItem("${LIVE_OVERRIDES_STORAGE_KEY}"); })()`);
    const cfgA = {
      chatOverlayOpacity: 0.12,
      sidebarOverlayOpacity: 0.1,
      composerTopWidget: { mode: "comet" },
      mouseEffects: { enabled: true },
      backgroundAnimationMode: "always",
    };
    await injectStyleIntoTarget(chrome.pageWsUrl, buildFullbleedCss(cfgA), {
      runtimeScript: buildRuntimeInjectionScript(cfgA),
      waitForReady: true,
    });

    // 2. 验证状态栏 ✦ 入口、Cmd+Shift+G 呼出、滑块实时热更新（无闪烁复用运行时）、预设切换与 Esc 关闭
    const panelFlow = await evalPage(`(async () => {
      const trigger = document.getElementById("${COSMIC_PANEL_TRIGGER_ID}");
      const panel = document.getElementById("${COSMIC_CONTROL_PANEL_ID}");
      const statusBarPad = getComputedStyle(document.getElementById("status-bar")).paddingRight;
      const runtimeBeforeSlider = window["${COSMIC_RUNTIME_GLOBAL_KEY}"];

      // Cmd+Shift+G 呼出浮窗
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "g", metaKey: true, shiftKey: true, bubbles: true }));
      const openAfterChord = panel.getAttribute("data-open");

      // 拖动聊天画布透度滑块（纯 CSS 变更，应 <15ms 生效且不重建运行时实例）
      const slider = panel.querySelector('input[data-cosmic-control-path="chatOverlayOpacity"]');
      const t0 = performance.now();
      slider.value = "0.4";
      slider.dispatchEvent(new Event("input", { bubbles: true }));
      const sliderMs = performance.now() - t0;
      const sameRuntimeAfterCssSlider = window["${COSMIC_RUNTIME_GLOBAL_KEY}"] === runtimeBeforeSlider;
      const styleTextAfterSlider = document.getElementById("${COSMIC_STYLE_ELEMENT_ID}").textContent;

      // 一键切换「省电模式」预设
      const psBtn = panel.querySelector('[data-cosmic-preset="powersave"]');
      psBtn.click();
      const afterPresetState = window["${COSMIC_RUNTIME_GLOBAL_KEY}"].getState();

      // 导出带中文注释 JSONC 验证最新配置已体现
      const exportedJsonc = window["${COSMIC_CONTROLLER_GLOBAL_KEY}"].exportJsonc();
      const storedRaw = localStorage.getItem("${LIVE_OVERRIDES_STORAGE_KEY}");

      // Esc 关闭浮窗
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      const openAfterEsc = panel.getAttribute("data-open");

      return {
        triggerVisible: trigger && getComputedStyle(trigger).display !== "none",
        statusBarPad,
        openAfterChord,
        sliderMs,
        sameRuntimeAfterCssSlider,
        styleHas40Pct: styleTextAfterSlider.includes("40%"),
        afterPresetLowPower: afterPresetState.performance.lowPowerMode,
        afterPresetDpr: afterPresetState.effectiveDpr,
        afterPresetStageMode: afterPresetState.composerTopWidget.mode,
        exportedHasLowPower: exportedJsonc.includes('"lowPowerMode": true') && exportedJsonc.includes("//"),
        hasStoredOverride: Boolean(storedRaw),
        openAfterEsc,
      };
    })()`);

    assert.equal(panelFlow.triggerVisible, true);
    assert.equal(panelFlow.statusBarPad, "40px");
    assert.equal(panelFlow.openAfterChord, "true");
    assert.ok(panelFlow.sliderMs < 50, `Slider live apply should be instant (got ${panelFlow.sliderMs}ms)`);
    assert.equal(panelFlow.sameRuntimeAfterCssSlider, true, "Pure CSS slider change should not flicker/recreate runtime");
    assert.equal(panelFlow.styleHas40Pct, true);
    assert.equal(panelFlow.afterPresetLowPower, true);
    assert.equal(panelFlow.afterPresetDpr, 1);
    assert.equal(panelFlow.afterPresetStageMode, "none");
    assert.equal(panelFlow.exportedHasLowPower, true);
    assert.equal(panelFlow.hasStoredOverride, true);
    assert.equal(panelFlow.openAfterEsc, "false");

    // 3. 用相同 config.json（cfgA，hash 不变）再次热重注 -> 应自动保留 localStorage 的省电模式实时覆盖
    await injectStyleIntoTarget(chrome.pageWsUrl, buildFullbleedCss(cfgA), {
      runtimeScript: buildRuntimeInjectionScript(cfgA),
    });
    const afterSameHashReload = await evalPage(`(() => {
      const ctrl = window["${COSMIC_CONTROLLER_GLOBAL_KEY}"];
      const cfg = ctrl.getConfig();
      return {
        hasLiveOverrides: ctrl.hasLiveOverrides(),
        lowPowerMode: cfg.performance.lowPowerMode,
        stageMode: cfg.composerTopWidget.mode,
      };
    })()`);
    assert.equal(afterSameHashReload.hasLiveOverrides, true);
    assert.equal(afterSameHashReload.lowPowerMode, true);
    assert.equal(afterSameHashReload.stageMode, "none");

    // 4. 模拟用户手工修改 config.json（cfgB，hash 变化）后重注 -> 自动作废旧缓存，以新 config.json 为准
    const cfgB = {
      ...cfgA,
      chatOverlayOpacity: 0.22,
      composerTopWidget: { mode: "waveform" },
    };
    await injectStyleIntoTarget(chrome.pageWsUrl, buildFullbleedCss(cfgB), {
      runtimeScript: buildRuntimeInjectionScript(cfgB),
    });
    const afterChangedHashReload = await evalPage(`(() => {
      const ctrl = window["${COSMIC_CONTROLLER_GLOBAL_KEY}"];
      const cfg = ctrl.getConfig();
      return {
        hasLiveOverrides: ctrl.hasLiveOverrides(),
        chatOverlayOpacity: cfg.chatOverlayOpacity,
        lowPowerMode: cfg.performance.lowPowerMode,
        stageMode: cfg.composerTopWidget.mode,
        storedAfterConflict: localStorage.getItem("${LIVE_OVERRIDES_STORAGE_KEY}"),
      };
    })()`);
    assert.equal(afterChangedHashReload.hasLiveOverrides, false);
    assert.equal(afterChangedHashReload.chatOverlayOpacity, 0.22);
    assert.equal(afterChangedHashReload.lowPowerMode, false);
    assert.equal(afterChangedHashReload.stageMode, "waveform");
    assert.equal(afterChangedHashReload.storedAfterConflict, null);

    // 5. 修改后再点「恢复文件默认」按钮 -> 清空 localStorage 并还原为 cfgB
    const afterReset = await evalPage(`(() => {
      const ctrl = window["${COSMIC_CONTROLLER_GLOBAL_KEY}"];
      ctrl.openPanel();
      ctrl.applyPreset("powersave");
      const beforeResetMode = ctrl.getConfig().composerTopWidget.mode;
      document.querySelector('[data-cosmic-action="reset-file"]').click();
      return {
        beforeResetMode,
        afterResetMode: ctrl.getConfig().composerTopWidget.mode,
        afterResetHasOverrides: ctrl.hasLiveOverrides(),
        storedAfterReset: localStorage.getItem("${LIVE_OVERRIDES_STORAGE_KEY}"),
      };
    })()`);
    assert.equal(afterReset.beforeResetMode, "none");
    assert.equal(afterReset.afterResetMode, "waveform");
    assert.equal(afterReset.afterResetHasOverrides, false);
    assert.equal(afterReset.storedAfterReset, null);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await cleanupEphemeralChrome(chrome);
  }
});

test("testRealCdpGpuOffscreenBubblesVisualPolishAndLightMode", async (t) => {
  const chromePath = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  if (!fs.existsSync(chromePath)) {
    t.skip("Google Chrome not installed");
    return;
  }

  const chrome = await launchEphemeralChromeForTest();
  // 保持持有 Emulation 覆盖的 CDP 会话打开直至测试结束，避免 Chrome 断开时自动还原 deviceScaleFactor=1
  const emulationClient = new CosmicCdpClient(chrome.pageWsUrl);
  try {
    await emulationClient.connect();
    await emulationClient.send("Page.enable");
    await emulationClient.send("Emulation.setDeviceMetricsOverride", {
      width: 1280,
      height: 800,
      deviceScaleFactor: 2,
      mobile: false,
    });
    const tree = await emulationClient.send("Page.getFrameTree");
    const frameId = tree.frameTree.frame.id;

    const mockHtml = `<!doctype html>
<html class="dark" data-theme-background="true" style="--background:#090d16;--card:#101726;--sidebar:#0b1120;--foreground:#e6edf7;--border:#26344d;--ring:#38bdf8;--primary:#818cf8;--chart-3:#34d399;--chart-5:#c084fc;--worktree-sidebar-active:#192338;--worktree-sidebar-active-border:#38bdf8;--chat-user-surface:#131c2e;">
<head><meta charset="utf-8"><style>
  body { margin: 0; height: 3600px; background: #090d16; color: #e6edf7; }
  [data-worktree-card-surface] { background: rgb(25, 35, 56); width: 220px; height: 48px; }
  [data-native-chat-code-block] { background: rgb(16, 23, 38); padding: 12px; width: 420px; }
  .native-chat-markdown code { background: rgb(16, 23, 38); padding: 2px 4px; }
  [data-native-chat-user-bubble] { position: absolute; left: 320px; width: 320px; padding: 12px; background: rgb(19, 28, 46); }
  #bubble-visible { top: 120px; }
  #bubble-offscreen { top: 2600px; }
</style></head>
<body>
  <div data-worktree-card-surface="" data-worktree-card-active="primary" id="active-card">Active Session</div>
  <div class="native-chat-markdown">
    <p>Inline <code id="inline-code">const x = 1;</code></p>
    <div data-native-chat-code-block="" id="code-block"><pre><code>console.log("cosmic");</code></pre></div>
  </div>
  <div data-native-chat-user-bubble="" id="bubble-visible">Visible Bubble</div>
  <div data-native-chat-user-bubble="" id="bubble-offscreen">Offscreen Bubble</div>
</body>
</html>`;
    await emulationClient.send("Page.setDocumentContent", { frameId, html: mockHtml });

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

    const cfg = {
      chatOverlayOpacity: 0.1,
      mouseEffects: { enabled: true, constellation: true, cometTrail: true },
      composerStyle: { enabled: true, typingSparks: true },
      userMessageStyle: { enabled: true, auroraBorder: true, animatedBorder: true },
      performance: { maxDpr: 1.5, pauseOffscreenBubbles: true, lowPowerMode: false },
      visualPolish: { translucentActiveCard: true, translucentCode: true },
      composerTopWidget: { mode: "none" },
      backgroundAnimationMode: "native",
    };
    await injectStyleIntoTarget(chrome.pageWsUrl, buildFullbleedCss(cfg), {
      runtimeScript: buildRuntimeInjectionScript(cfg),
      waitForReady: true,
    });

    const gpuAndPolishCheck = await evalPage(`(async () => {
      // 等待 IntersectionObserver 首轮回调
      await new Promise((r) => setTimeout(r, 120));
      const st = window["${COSMIC_RUNTIME_GLOBAL_KEY}"].getState();
      const visBubble = document.getElementById("bubble-visible");
      const offBubble = document.getElementById("bubble-offscreen");
      const visibleOffscreenAttr = visBubble.getAttribute("data-cosmic-offscreen");
      const offscreenAttr = offBubble.getAttribute("data-cosmic-offscreen");
      const visibleAnimPlayState = getComputedStyle(visBubble, "::before").animationPlayState;
      const offscreenAnimPlayState = getComputedStyle(offBubble, "::before").animationPlayState;
      const activeCardBg = getComputedStyle(document.getElementById("active-card")).backgroundColor;
      const codeBlockBg = getComputedStyle(document.getElementById("code-block")).backgroundColor;
      const inlineCodeBg = getComputedStyle(document.getElementById("inline-code")).backgroundColor;
      const darkBubbleBg = getComputedStyle(visBubble).backgroundColor;
      const darkBubbleShadow = getComputedStyle(visBubble).boxShadow;

      // 切换低功耗模式 -> DPR 降至 1、星点数减半
      const normalStars = st.starCount;
      window["${COSMIC_CONTROLLER_GLOBAL_KEY}"].applyConfig({
        ...window["${COSMIC_CONTROLLER_GLOBAL_KEY}"].getConfig(),
        performance: { maxDpr: 1.5, pauseOffscreenBubbles: true, lowPowerMode: true },
      }, { persist: false });
      const lowPowerSt = window["${COSMIC_RUNTIME_GLOBAL_KEY}"].getState();

      // 切换为浅色主题（Cosmic Horizon Light）验证浅色精校样式生效（等待 240ms 阴影过渡完成）
      document.documentElement.classList.remove("dark");
      document.documentElement.style.setProperty("--background", "#f3f6fc");
      document.documentElement.style.setProperty("--card", "#ffffff");
      await new Promise((r) => setTimeout(r, 300));
      const lightBubbleBg = getComputedStyle(visBubble).backgroundColor;
      const lightBubbleShadow = getComputedStyle(visBubble).boxShadow;
      const lightCodeBlockBg = getComputedStyle(document.getElementById("code-block")).backgroundColor;

      return {
        dpr: window.devicePixelRatio,
        effectiveDpr: st.effectiveDpr,
        fxWidth: st.canvasPhysicalWidth,
        sparkWidth: st.sparkCanvasPhysicalWidth,
        visibleOffscreenAttr,
        offscreenAttr,
        visibleAnimPlayState,
        offscreenAnimPlayState,
        activeCardBg,
        codeBlockBg,
        inlineCodeBg,
        normalStars,
        lowPowerDpr: lowPowerSt.effectiveDpr,
        lowPowerFxWidth: lowPowerSt.canvasPhysicalWidth,
        lowPowerStars: lowPowerSt.starCount,
        darkBubbleBg,
        lightBubbleBg,
        darkBubbleShadow,
        lightBubbleShadow,
        lightCodeBlockBg,
      };
    })()`);

    assert.equal(gpuAndPolishCheck.dpr, 2);
    assert.equal(gpuAndPolishCheck.effectiveDpr, 1.5);
    assert.equal(gpuAndPolishCheck.fxWidth, 1920, "Retina 1280px canvas should clamp at 1.5x (1920px, not 2560px)");
    assert.equal(gpuAndPolishCheck.sparkWidth, 1920);
    assert.equal(gpuAndPolishCheck.visibleOffscreenAttr, null);
    assert.equal(gpuAndPolishCheck.offscreenAttr, "true");
    assert.equal(gpuAndPolishCheck.visibleAnimPlayState, "running");
    assert.equal(gpuAndPolishCheck.offscreenAnimPlayState, "paused");

    // 侧栏选中卡片、代码块与行内代码均须为半透明（alpha < 1；兼容 rgba() 与 color(srgb ... / alpha)）
    const parseAlpha = (col) => {
      const s = String(col);
      const rgbaMatch = s.match(/rgba\([^,]+,[^,]+,[^,]+,\s*([0-9.]+)\)/);
      if (rgbaMatch) return Number(rgbaMatch[1]);
      const slashMatch = s.match(/\/\s*([0-9.]+)\s*\)/);
      if (slashMatch) return Number(slashMatch[1]);
      return 1;
    };
    assert.ok(parseAlpha(gpuAndPolishCheck.activeCardBg) < 0.7, `Active card should be translucent, got ${gpuAndPolishCheck.activeCardBg}`);
    assert.ok(parseAlpha(gpuAndPolishCheck.codeBlockBg) < 0.75, `Code block should be translucent, got ${gpuAndPolishCheck.codeBlockBg}`);
    assert.ok(parseAlpha(gpuAndPolishCheck.inlineCodeBg) < 0.75, `Inline code should be translucent, got ${gpuAndPolishCheck.inlineCodeBg}`);

    assert.equal(gpuAndPolishCheck.lowPowerDpr, 1);
    assert.equal(gpuAndPolishCheck.lowPowerFxWidth, 1280);
    assert.ok(gpuAndPolishCheck.lowPowerStars < gpuAndPolishCheck.normalStars, "Low power mode should reduce constellation star count");
    assert.notEqual(gpuAndPolishCheck.lightBubbleBg, gpuAndPolishCheck.darkBubbleBg, "Light mode should raise glass opacity for crisp contrast");
    assert.notEqual(gpuAndPolishCheck.lightBubbleShadow, gpuAndPolishCheck.darkBubbleShadow, "Light mode should apply dedicated lighter shadow");
    assert.match(gpuAndPolishCheck.lightBubbleShadow, /rgba\(15,\s*23,\s*42,\s*0\.12\)/, "Light mode shadow should use soft slate shadow");
    assert.ok(parseAlpha(gpuAndPolishCheck.lightCodeBlockBg) < 0.9, `Light code block should stay frosted glass, got ${gpuAndPolishCheck.lightCodeBlockBg}`);
  } finally {
    emulationClient.close();
    await cleanupEphemeralChrome(chrome);
  }
});

test("testRealCdpStageEasterEggStatusBubblesAndNativePetHide", async (t) => {
  const chromePath = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  if (!fs.existsSync(chromePath)) {
    t.skip("Google Chrome not installed");
    return;
  }

  const chrome = await launchEphemeralChromeForTest();
  try {
    const setupClient = new CosmicCdpClient(chrome.pageWsUrl);
    await setupClient.connect();
    await setupClient.send("Page.enable");
    const tree = await setupClient.send("Page.getFrameTree");
    const frameId = tree.frameTree.frame.id;

    const mockHtml = `<!doctype html>
<html class="dark" data-theme-background="true" style="--background:#0a0f1d;--card:#111a2e;--sidebar:#0b1120;--foreground:#e5eefb;--border:#26344d;--ring:#38bdf8;--primary:#818cf8;--chart-3:#34d399;--chart-5:#c084fc;">
<head><meta charset="utf-8"><style>
  body { margin: 0; height: 100vh; background: #0a0f1d; color: #e5eefb; }
  #chat-root { position: fixed; inset: 0; }
  .native-chat-composer-card { position: fixed; left: 260px; bottom: 28px; width: 520px; height: 72px; background: rgba(16,23,38,0.6); }
</style></head>
<body>
  <div id="root">
    <div id="native-pet-layer" data-orca-native-pet="true" aria-hidden="true" class="pointer-events-none fixed z-40">
      <div class="pointer-events-none flex size-full items-center justify-end">
        <div class="pointer-events-auto flex h-fit w-fit select-none">Native Pet</div>
      </div>
    </div>
    <div data-native-chat-root="" data-native-chat-working="false" id="chat-root">
      <div class="native-chat-composer-card" id="main-card">
        <div data-native-chat-prompt-editor="" class="ProseMirror" contenteditable="true"><p>Hi</p></div>
      </div>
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

    const cfg = {
      composerTopWidget: {
        mode: "pet",
        size: 52,
        speed: 1,
        followCaret: true,
        interactive: true,
        modeCycleEasterEgg: true,
        statusBubbles: true,
        hideNativePet: true,
      },
      mouseEffects: { enabled: false },
      backgroundAnimationMode: "native",
    };
    await injectStyleIntoTarget(chrome.pageWsUrl, buildFullbleedCss(cfg), {
      runtimeScript: buildRuntimeInjectionScript(cfg),
      waitForReady: true,
    });

    const easterEggFlow = await evalPage(`(async () => {
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const nativePet = document.getElementById("native-pet-layer");
      const nativeCs = getComputedStyle(nativePet);
      const nativeHiddenInPetMode = nativeCs.visibility === "hidden" && nativeCs.opacity === "0";

      // 1. 单击宠物 -> 冒出极简微泡
      const petHitbox = document.querySelector("[data-cosmic-pet-hitbox]");
      petHitbox.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      const clickBubble = window["${COSMIC_RUNTIME_GLOBAL_KEY}"].getState().composerStage.statusBubbleText;

      // 2. AI 思考态 -> 「✦ 思考中…」；答完瞬间 -> 「✦ 已就绪 ✨」
      const chatRoot = document.getElementById("chat-root");
      chatRoot.setAttribute("data-native-chat-working", "true");
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const thinkingBubble = window["${COSMIC_RUNTIME_GLOBAL_KEY}"].getState().composerStage.statusBubbleText;

      chatRoot.setAttribute("data-native-chat-working", "false");
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const readyBubble = window["${COSMIC_RUNTIME_GLOBAL_KEY}"].getState().composerStage.statusBubbleText;

      // 3. 双击宠物 -> 彩蛋循环 pet -> comet，同时释放隐藏原生宠物并浮现模式提示微泡
      petHitbox.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const afterDbl1Mode = window["${COSMIC_RUNTIME_GLOBAL_KEY}"].getState().composerStage.mode;
      const afterDbl1Bubble = window["${COSMIC_RUNTIME_GLOBAL_KEY}"].getState().composerStage.statusBubbleText;
      const restoredCs = getComputedStyle(nativePet);
      const nativeRestoredInComet = restoredCs.visibility !== "hidden" && restoredCs.opacity === "1";

      // 4. 双击彗星右端命中区 -> comet -> waveform
      document.querySelector("[data-cosmic-stage-cycle-hitbox]").dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const afterDbl2Mode = window["${COSMIC_RUNTIME_GLOBAL_KEY}"].getState().composerStage.mode;
      const afterDbl2Bubble = window["${COSMIC_RUNTIME_GLOBAL_KEY}"].getState().composerStage.statusBubbleText;

      // 5. 再双击声波命中区 -> waveform -> pet
      document.querySelector("[data-cosmic-stage-cycle-hitbox]").dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const afterDbl3Mode = window["${COSMIC_RUNTIME_GLOBAL_KEY}"].getState().composerStage.mode;
      const afterDbl3Bubble = window["${COSMIC_RUNTIME_GLOBAL_KEY}"].getState().composerStage.statusBubbleText;

      // 6. 彻底 dispose 控制器 -> 全部 DOM 与根属性零残留
      window["${COSMIC_CONTROLLER_GLOBAL_KEY}"].dispose();

      return {
        nativeHiddenInPetMode,
        clickBubble,
        thinkingBubble,
        readyBubble,
        afterDbl1Mode,
        afterDbl1Bubble,
        nativeRestoredInComet,
        afterDbl2Mode,
        afterDbl2Bubble,
        afterDbl3Mode,
        afterDbl3Bubble,
        disposedClean:
          !document.getElementById("${COSMIC_COMPOSER_STAGE_ID}") &&
          !document.getElementById("${COSMIC_CONTROL_PANEL_ID}") &&
          !document.getElementById("${COSMIC_PANEL_TRIGGER_ID}") &&
          !document.documentElement.hasAttribute("data-cosmic-hide-native-pet") &&
          !document.documentElement.hasAttribute("data-cosmic-panel-trigger") &&
          !window["${COSMIC_CONTROLLER_GLOBAL_KEY}"] &&
          !window["${COSMIC_RUNTIME_GLOBAL_KEY}"],
      };
    })()`);

    assert.equal(easterEggFlow.nativeHiddenInPetMode, true);
    assert.ok(["✨", "🎵", "💜", "⭐"].includes(easterEggFlow.clickBubble), `Unexpected click bubble: ${easterEggFlow.clickBubble}`);
    assert.equal(easterEggFlow.thinkingBubble, "✦ 思考中…");
    assert.equal(easterEggFlow.readyBubble, "✦ 已就绪 ✨");
    assert.equal(easterEggFlow.afterDbl1Mode, "comet");
    assert.equal(easterEggFlow.afterDbl1Bubble, "✦ 星际彗星");
    assert.equal(easterEggFlow.nativeRestoredInComet, true);
    assert.equal(easterEggFlow.afterDbl2Mode, "waveform");
    assert.equal(easterEggFlow.afterDbl2Bubble, "✦ 星尘声波");
    assert.equal(easterEggFlow.afterDbl3Mode, "pet");
    assert.equal(easterEggFlow.afterDbl3Bubble, "✦ 宠物巡游");
    assert.equal(easterEggFlow.disposedClean, true);
  } finally {
    await cleanupEphemeralChrome(chrome);
  }
});
