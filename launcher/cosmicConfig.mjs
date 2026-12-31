//
//  cosmicConfig.mjs
//  orca-cosmic-horizon-theme
//
//  Created by lgz987031 on 2026/12/29.
//

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  DEFAULT_COSMIC_CONFIG,
  formatCosmicConfigWithComments,
  isPlainObject,
  mergeMissingCosmicDefaults,
  normalizeCosmicConfig,
  parseJsonc,
} from "./cosmicConfigCore.mjs";

export * from "./cosmicConfigCore.mjs";

/** 默认外置配置文件路径。 */
export const DEFAULT_CONFIG_PATH = path.join(os.homedir(), ".config", "orca-cosmic", "config.json");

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
