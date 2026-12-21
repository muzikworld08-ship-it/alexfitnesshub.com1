/**
 * Dev-only WCAG contrast audit helper.
 * Activated via `?contrast=1` query parameter. Never runs in normal browsing.
 */

function parseRgb(input: string): [number, number, number, number] | null {
  const m = input.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/i);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
}

function relativeLuminance(r: number, g: number, b: number): number {
  const toLinear = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(c1: [number, number, number], c2: [number, number, number]): number {
  const l1 = relativeLuminance(c1[0], c1[1], c1[2]);
  const l2 = relativeLuminance(c2[0], c2[1], c2[2]);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function getEffectiveBackground(el: Element): [number, number, number] {
  let node: Element | null = el;
  while (node) {
    const bg = getComputedStyle(node).backgroundColor;
    const parsed = parseRgb(bg);
    if (parsed && parsed[3] > 0.2) {
      return [parsed[0], parsed[1], parsed[2]];
    }
    node = node.parentElement;
  }
  const isDark = document.documentElement.getAttribute("data-theme") === "dark";
  return isDark ? [10, 10, 10] : [255, 255, 255];
}

export function mountContrastCheckerIfRequested(): () => void {
  if (typeof window === "undefined") return () => {};
  const enabled = new URLSearchParams(window.location.search).get("contrast") === "1";
  if (!enabled) return () => {};

  const panelId = "afh-contrast-audit-panel";
  document.getElementById(panelId)?.remove();

  const panel = document.createElement("div");
  panel.id = panelId;
  panel.style.cssText =
    "position:fixed;bottom:84px;right:12px;z-index:99999;background:#111;color:#fff;border:1px solid #444;border-radius:12px;padding:10px 12px;font:12px/1.4 sans-serif;max-width:260px;box-shadow:0 8px 24px rgba(0,0,0,.45)";

  const runAudit = () => {
    const nodes = document.querySelectorAll("h1,h2,h3,p,button,a,label,span");
    let checked = 0;
    let fails = 0;
    const sample: string[] = [];

    nodes.forEach((node) => {
      if (panel.contains(node)) return;
      const text = (node.textContent || "").trim();
      if (!text || node.children.length > 0) return;
      const rect = node.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const style = getComputedStyle(node);
      if (style.visibility === "hidden" || style.opacity === "0") return;
      const fg = parseRgb(style.color);
      if (!fg) return;
      const bg = getEffectiveBackground(node);
      const ratio = contrastRatio([fg[0], fg[1], fg[2]], bg);
      const fontSize = parseFloat(style.fontSize) || 14;
      const isBold = parseInt(style.fontWeight, 10) >= 700;
      const min = fontSize >= 24 || (fontSize >= 18.66 && isBold) ? 3 : 4.5;
      checked++;
      if (ratio < min) {
        fails++;
        (node as HTMLElement).style.outline = "2px dashed #FF5252";
        if (sample.length < 4) {
          sample.push(`${text.slice(0, 18)}: ${ratio.toFixed(2)}:1`);
        }
      }
    });

    panel.innerHTML = `
      <div style="font-weight:700;margin-bottom:4px">WCAG Contrast Check</div>
      <div>Checked: ${checked} | Below AA: <strong style="color:${fails ? "#FF5252" : "#3DDC84"}">${fails}</strong></div>
      ${sample.length ? `<div style="margin-top:4px;opacity:.85;font-size:11px">${sample.join("<br>")}</div>` : ""}
      <button id="afh-contrast-rerun" style="margin-top:8px;padding:4px 8px;border-radius:6px;background:#168447;color:#fff;border:0;cursor:pointer;font-size:11px">Re-scan</button>
    `;
    panel.querySelector("#afh-contrast-rerun")?.addEventListener("click", runAudit);
  };

  document.body.appendChild(panel);
  const timer = window.setTimeout(runAudit, 800);

  return () => {
    window.clearTimeout(timer);
    panel.remove();
  };
}
