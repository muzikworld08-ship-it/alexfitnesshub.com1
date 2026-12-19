import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve("src/components");
const CHECKS = [
  { name: "breadcrumb", pattern: /breadcrumb|aria-label=["']Breadcrumb["']/gi },
  { name: "footer-tag", pattern: /<footer\b/gi },
  { name: "hero-banner-word", pattern: /hero[-_]?banner/gi },
  { name: "max-w-7xl", pattern: /\bmax-w-7xl\b/g }
];

function walk(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "admin") continue;
      files.push(...walk(full));
    } else if (entry.name.endsWith(".tsx")) {
      files.push(full);
    }
  }
  return files;
}

const files = walk(ROOT);
const hits = [];

for (const file of files) {
  const rel = path.relative(process.cwd(), file);
  const content = fs.readFileSync(file, "utf8");
  for (const check of CHECKS) {
    const matches = content.match(check.pattern);
    if (matches && matches.length > 0) {
      hits.push({ file: rel, check: check.name, count: matches.length });
    }
  }
}

console.log(`Scanned ${files.length} non-admin component files.`);
if (hits.length === 0) {
  console.log("ZERO WEBSITE LEFTOVER HITS.");
} else {
  console.log("| File | Pattern | Hits |");
  console.log("| --- | --- | --- |");
  for (const h of hits) {
    console.log(`| ${h.file} | ${h.check} | ${h.count} |`);
  }
}
process.exit(0);
