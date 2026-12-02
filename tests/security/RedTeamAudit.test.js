/**
 * @file RedTeamAudit.test.js
 * @description Automated static security & intent hardening audit suite (TC-11).
 *              Verifies zero hardcoded secrets, zero PRAGMA key literals, zero sensitive console logs,
 *              fail-closed SQLCipher configuration, and hardened AndroidManifest / app.json intents.
 * @standards SRS Alignment: FR-35, NFR-02, NFR-13, TC-11
 */

import fs from 'fs';
import path from 'path';

const ROOT_DIR = process.cwd();

function collectSourceFiles(dirPath, extensions = ['.js', '.jsx', '.ts', '.tsx']) {
  const results = [];
  if (!fs.existsSync(dirPath)) {
    return results;
  }
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(fullPath, extensions));
    } else if (extensions.some((ext) => entry.name.endsWith(ext))) {
      results.push(fullPath);
    }
  }
  return results;
}

describe('TC-11: Red-Team Static Binary & Intent Hardening Audit', () => {
  const appJsonPath = path.join(ROOT_DIR, 'app.json');
  const manifestPath = path.join(ROOT_DIR, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
  const srcFiles = [
    ...collectSourceFiles(path.join(ROOT_DIR, 'src')),
    path.join(ROOT_DIR, 'App.tsx'),
    path.join(ROOT_DIR, 'index.ts'),
  ].filter((p) => fs.existsSync(p));

  describe('Intent & Deep-Link Hardening', () => {
    test('app.json disables unused deep-link URL schemes and enables useSQLCipher', () => {
      const appConfig = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'));
      const expo = appConfig.expo || {};

      expect(expo.scheme).toBeUndefined();
      expect(expo.android?.intentFilters).toBeUndefined();

      const sqlitePlugin = (expo.plugins || []).find(
        (p) => Array.isArray(p) && p[0] === 'expo-sqlite'
      );
      expect(sqlitePlugin).toBeDefined();
      expect(sqlitePlugin[1]?.useSQLCipher).toBe(true);
    });

    test('AndroidManifest.xml disables backup, disallows cleartext traffic, and exports only the launcher activity', () => {
      const manifest = fs.readFileSync(manifestPath, 'utf8');

      expect(manifest).toContain('android:allowBackup="false"');
      expect(manifest).toContain('android:usesCleartextTraffic="false"');

      // Ensure no deep-link <data android:scheme=...> exists inside any <activity> block
      const activityMatches = manifest.match(/<activity[\s\S]*?<\/activity>/g) || [];
      expect(activityMatches.length).toBeGreaterThanOrEqual(1);

      for (const activityBlock of activityMatches) {
        expect(activityBlock).not.toMatch(/<data\s+[^>]*android:scheme=/i);

        const isLauncher =
          activityBlock.includes('android.intent.action.MAIN') &&
          activityBlock.includes('android.intent.category.LAUNCHER');
        if (!isLauncher) {
          expect(activityBlock).toContain('android:exported="false"');
        }
      }
    });
  });

  describe('Static Secret & Plaintext Fallback Grep', () => {
    const SECRET_PATTERNS = [
      /AIza[0-9A-Za-z\-_]{20,}/,
      /sk_live_[0-9A-Za-z]{16,}/,
      /pk_live_[0-9A-Za-z]{16,}/,
      /gho_[0-9A-Za-z]{20,}/,
      /ghp_[0-9A-Za-z]{20,}/,
      /Bearer\s+[A-Za-z0-9\-._~+/]+=*/i,
      /PRAGMA\s+key\s*=\s*['"](?!\$\{|<\w+>)[^'"]+['"]/i,
    ];

    test('zero hardcoded API keys, tokens, or PRAGMA key string literals in source code', () => {
      const findings = [];

      for (const filePath of srcFiles) {
        const content = fs.readFileSync(filePath, 'utf8');
        for (const pattern of SECRET_PATTERNS) {
          if (pattern.test(content)) {
            findings.push(`${path.relative(ROOT_DIR, filePath)} matched ${pattern}`);
          }
        }
      }

      expect(findings).toEqual([]);
    });

    test('SqlCipherClient enforces fail-closed PRAGMA cipher_version check without plaintext fallback', () => {
      const sqlClientPath = path.join(ROOT_DIR, 'src', 'data', 'database', 'SqlCipherClient.js');
      const content = fs.readFileSync(sqlClientPath, 'utf8');

      expect(content).toContain('PRAGMA cipher_version');
      expect(content).toContain('PRAGMA key =');
      expect(content).toMatch(/throw new Error/);
    });
  });

  describe('Sensitive Logging & Network Isolation Audit', () => {
    test('console statements do not log encryption keys, raw SQL CRUD queries, or expense amounts', () => {
      const consoleViolations = [];
      const consolePattern = /console\.(log|warn|error|info|debug)\(([^)]*)\)/g;
      const sensitivePattern = /(amount_minor|SELECT\s+\*|INSERT\s+INTO|DELETE\s+FROM|PRAGMA\s+key\s*=|\bkey\b)/i;

      for (const filePath of srcFiles) {
        const content = fs.readFileSync(filePath, 'utf8');
        let match;
        while ((match = consolePattern.exec(content)) !== null) {
          const args = match[2];
          if (sensitivePattern.test(args)) {
            consoleViolations.push(`${path.relative(ROOT_DIR, filePath)}: ${match[0]}`);
          }
        }
      }

      expect(consoleViolations).toEqual([]);
    });

    test('zero outbound network client or deep-link calls in application source', () => {
      const networkViolations = [];
      const networkPattern = /\b(fetch|XMLHttpRequest|WebSocket)\s*\(|from\s+['"]axios['"]/;

      for (const filePath of srcFiles) {
        const content = fs.readFileSync(filePath, 'utf8');
        if (networkPattern.test(content)) {
          networkViolations.push(path.relative(ROOT_DIR, filePath));
        }
      }

      expect(networkViolations).toEqual([]);
    });
  });
});
