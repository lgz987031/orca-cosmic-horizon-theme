//
//  buildAppBundle.mjs
//  orca-cosmic-horizon-theme
//
//  Created by lgz987031 on 2026/12/29.
//

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const LAUNCHER_DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_DIR = path.dirname(LAUNCHER_DIR);
const DEFAULT_APP_DEST = "/Applications/Orca Cosmic.app";

const RUNTIME_MODULES = [
  "cosmicConfigCore.mjs",
  "cosmicConfig.mjs",
  "fullbleedCss.mjs",
  "composerTopStageScript.mjs",
  "cosmicControlPanelScript.mjs",
  "cosmicRuntimeScript.mjs",
  "cdpInjector.mjs",
  "orcaCosmicLauncher.mjs",
];

/**
 * 基于源 PNG 图标生成 macOS 标准多分辨率 .icns 文件。
 * @param {string} sourcePngPath 源正方形 PNG 路径（至少 256×256）。
 * @param {string} outIcnsPath 目标 AppIcon.icns 输出路径。
 * @returns {void}
 */
export function buildIcnsFromPng(sourcePngPath, outIcnsPath) {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "orca-cosmic-icns-"));
  const iconsetDir = path.join(workDir, "AppIcon.iconset");
  fs.mkdirSync(iconsetDir, { recursive: true });

  const specs = [
    { file: "icon_16x16.png", size: 16 },
    { file: "icon_16x16@2x.png", size: 32 },
    { file: "icon_32x32.png", size: 32 },
    { file: "icon_32x32@2x.png", size: 64 },
    { file: "icon_128x128.png", size: 128 },
    { file: "icon_128x128@2x.png", size: 256 },
    { file: "icon_256x256.png", size: 256 },
    { file: "icon_256x256@2x.png", size: 512 },
    { file: "icon_512x512.png", size: 512 },
    { file: "icon_512x512@2x.png", size: 1024 },
  ];

  try {
    for (const item of specs) {
      execFileSync(
        "/usr/bin/sips",
        ["-z", String(item.size), String(item.size), sourcePngPath, "--out", path.join(iconsetDir, item.file)],
        { stdio: "pipe" }
      );
    }
    execFileSync("/usr/bin/iconutil", ["-c", "icns", iconsetDir, "-o", outIcnsPath], {
      stdio: "pipe",
    });
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

/**
 * 生成 Info.plist 内容（启用 LSUIElement=true，避免在 Dock 额外占位）。
 * @param {string} version 应用版本号。
 * @returns {string} 标准 XML Info.plist 文本。
 */
export function buildInfoPlist(version) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>zh_CN</string>
  <key>CFBundleDisplayName</key>
  <string>Orca Cosmic</string>
  <key>CFBundleExecutable</key>
  <string>orca-cosmic-launcher</string>
  <key>CFBundleIconFile</key>
  <string>AppIcon</string>
  <key>CFBundleIdentifier</key>
  <string>com.lgz987031.orca-cosmic-launcher</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>Orca Cosmic</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>${version}</string>
  <key>CFBundleVersion</key>
  <string>${version}</string>
  <key>LSMinimumSystemVersion</key>
  <string>13.0</string>
  <key>LSUIElement</key>
  <true/>
  <key>NSHighResolutionCapable</key>
  <true/>
</dict>
</plist>
`;
}

/**
 * 生成 Contents/MacOS/orca-cosmic-launcher 入口脚本。
 * 专门兼容 macOS Finder/Spotlight 极简 PATH，自动探测可用的 Node >= 22 可执行文件。
 * @returns {string} POSIX sh 启动脚本内容。
 */
export function buildExecutableWrapperScript() {
  return `#!/bin/sh
#
#  orca-cosmic-launcher
#  Orca Cosmic.app
#
#  Created by lgz987031 on 2026/12/29.
#

set -eu

SELF_DIR="$(cd "$(dirname "$0")" && pwd)"
LAUNCHER_SCRIPT="$SELF_DIR/../Resources/launcher/orcaCosmicLauncher.mjs"
LOG_FILE="$HOME/Library/Logs/orca-cosmic-launcher.log"
mkdir -p "$(dirname "$LOG_FILE")"

# 按优先级定位内置 WebSocket 的 Node (>=22) 运行时，避免 Finder 极简 PATH 导致找不到 node
find_node_bin() {
  if [ -n "\${ORCA_COSMIC_NODE:-}" ] && [ -x "\${ORCA_COSMIC_NODE}" ]; then
    printf '%s' "\${ORCA_COSMIC_NODE}"
    return 0
  fi

  for candidate in /opt/homebrew/bin/node /usr/local/bin/node; do
    if [ -x "$candidate" ]; then
      printf '%s' "$candidate"
      return 0
    fi
  done

  # 回退查找 nvm 目录下版本号最高且 >= 22 的 Node
  if [ -d "$HOME/.nvm/versions/node" ]; then
    best_nvm="$(ls -d "$HOME"/.nvm/versions/node/v*/bin/node 2>/dev/null | sort -V | tail -n 1 || true)"
    if [ -n "$best_nvm" ] && [ -x "$best_nvm" ]; then
      printf '%s' "$best_nvm"
      return 0
    fi
  fi

  if command -v node >/dev/null 2>&1; then
    command -v node
    return 0
  fi

  return 1
}

NODE_BIN="$(find_node_bin || true)"
if [ -z "$NODE_BIN" ]; then
  /usr/bin/osascript -e 'display dialog "未找到可用的 Node.js (>=22) 运行时，无法启动 Orca Cosmic 注入器。" with title "Orca Cosmic 启动失败" buttons {"好"} default button "好" with icon caution' >/dev/null 2>&1 || true
  exit 1
fi

exec "$NODE_BIN" "$LAUNCHER_SCRIPT" "$@"
`;
}

/**
 * 构建并 ad-hoc 签名 /Applications/Orca Cosmic.app 独立启动器包。
 * @param {{ destAppPath?: string, iconPngPath?: string }} [options] 可选目标路径与源图标路径。
 * @returns {{ appPath: string, version: string, files: string[] }} 构建结果摘要。
 */
export function buildOrcaCosmicApp(options = {}) {
  const appPath = options.destAppPath ?? DEFAULT_APP_DEST;
  const iconPngPath = options.iconPngPath ?? path.join(PROJECT_DIR, "images", "icon.png");
  const manifest = JSON.parse(fs.readFileSync(path.join(PROJECT_DIR, "orca-plugin.json"), "utf8"));
  const version = manifest.version ?? "1.0.1";

  if (!fs.existsSync(iconPngPath)) {
    throw new Error(`Icon PNG not found: ${iconPngPath}`);
  }

  // 在临时目录装配完整 Bundle 后再原子替换目标 .app，避免半成品残留
  const stagingRoot = fs.mkdtempSync(path.join(os.tmpdir(), "orca-cosmic-app-stage-"));
  const stagedApp = path.join(stagingRoot, "Orca Cosmic.app");
  const macosDir = path.join(stagedApp, "Contents", "MacOS");
  const resourcesDir = path.join(stagedApp, "Contents", "Resources");
  const bundledLauncherDir = path.join(resourcesDir, "launcher");

  try {
    fs.mkdirSync(macosDir, { recursive: true });
    fs.mkdirSync(bundledLauncherDir, { recursive: true });

    // 1. 写入 Info.plist 与可执行启动壳
    fs.writeFileSync(path.join(stagedApp, "Contents", "Info.plist"), buildInfoPlist(version), "utf8");
    const execPath = path.join(macosDir, "orca-cosmic-launcher");
    fs.writeFileSync(execPath, buildExecutableWrapperScript(), "utf8");
    fs.chmodSync(execPath, 0o755);

    // 2. 拷贝零依赖运行时模块，使 .app 脱离源码目录也可独立运行
    for (const modName of RUNTIME_MODULES) {
      fs.copyFileSync(path.join(LAUNCHER_DIR, modName), path.join(bundledLauncherDir, modName));
    }

    // 3. 生成多分辨率 AppIcon.icns
    buildIcnsFromPng(iconPngPath, path.join(resourcesDir, "AppIcon.icns"));

    // 4. 落盘至目标位置并执行 ad-hoc codesign 与严格验签
    fs.rmSync(appPath, { recursive: true, force: true });
    execFileSync("/bin/cp", ["-R", stagedApp, appPath], { stdio: "pipe" });
    execFileSync("/usr/bin/codesign", ["--force", "--deep", "--sign", "-", appPath], {
      stdio: "pipe",
    });
    execFileSync("/usr/bin/codesign", ["--verify", "--deep", "--strict", appPath], {
      stdio: "pipe",
    });

    return {
      appPath,
      version,
      files: [
        "Contents/Info.plist",
        "Contents/MacOS/orca-cosmic-launcher",
        "Contents/Resources/AppIcon.icns",
        ...RUNTIME_MODULES.map((m) => `Contents/Resources/launcher/${m}`),
      ],
    };
  } finally {
    fs.rmSync(stagingRoot, { recursive: true, force: true });
  }
}

/**
 * 判断当前构建脚本是否作为主入口直接执行（兼容路径空格与符号链接）。
 * @returns {boolean} 是否为直接执行。
 */
function isBuildScriptMain() {
  if (!process.argv[1]) {
    return false;
  }
  try {
    return fs.realpathSync(fileURLToPath(import.meta.url)) === fs.realpathSync(process.argv[1]);
  } catch {
    return path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1]);
  }
}

if (isBuildScriptMain()) {
  const destArg = process.argv[2];
  const iconArg = process.argv[3];
  const result = buildOrcaCosmicApp({
    destAppPath: destArg || DEFAULT_APP_DEST,
    iconPngPath: iconArg || undefined,
  });
  console.log(JSON.stringify(result, null, 2));
}
