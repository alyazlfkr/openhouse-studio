import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const packagesDir = path.resolve(currentDir, "../..");

function collectTsFiles(dir: string): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dir)) return results;

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsFiles(full));
    } else if (entry.isFile() && entry.name.endsWith(".ts")) {
      results.push(full);
    }
  }
  return results;
}

describe("100% Pure Client-Side Web Architecture Guard", () => {
  it("asserts ZERO node:* builtin imports exist anywhere in packages/*/src/**/*.ts", () => {
    const packageDirs = fs
      .readdirSync(packagesDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => path.join(packagesDir, d.name, "src"));

    const srcFiles = packageDirs.flatMap((srcDir) => collectTsFiles(srcDir));
    expect(srcFiles.length).toBeGreaterThan(15);

    const nodeImportPattern =
      /(?:from\s+["']node:|import\s*\(\s*["']node:|require\s*\(\s*["']node:)/;
    const nodeBufferPattern = /\bBuffer\.(?:from|alloc|allocUnsafe|concat|isBuffer)\b/;

    const violations: string[] = [];
    for (const file of srcFiles) {
      const content = fs.readFileSync(file, "utf8");
      const rel = path.relative(packagesDir, file);
      if (nodeImportPattern.test(content)) {
        violations.push(`node:* import found in ${rel}`);
      }
      if (nodeBufferPattern.test(content)) {
        violations.push(`Node Buffer call found in ${rel}`);
      }
    }

    expect(violations).toEqual([]);
  });
});
