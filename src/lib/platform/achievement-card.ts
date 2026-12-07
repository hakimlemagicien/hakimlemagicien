/**
 * MAAKFIT Achievement Card (Training V2 phase 09, 2026-12-07): a 1080×1920 (9:16) PNG
 * for Instagram Stories / WhatsApp, drawn on a canvas — no screenshot, no server.
 * Only training facts (time, rounds, exercises, records) — never body data.
 */

export type AchievementCardInput = {
  /** «WORKOUT COMPLETE» / «MILESTONE». */
  kicker: string;
  /** Big Arabic title, e.g. «انتصار جديد». */
  title: string;
  /** «ياسين | رحلة بناء العضلات». */
  subtitle: string;
  /** Up to 4 stats: big value + label. */
  stats: Array<{ value: string; label: string }>;
  quote: string;
  logoSrc: string;
};

const W = 1080;
const H = 1920;
const ORANGE = "#EE7620";
const DARK = "#18181A";

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

async function ensureFonts() {
  if (typeof document === "undefined" || !document.fonts) return;
  try {
    await Promise.all([
      document.fonts.load('900 96px "Tajawal"'),
      document.fonts.load('700 40px "Tajawal"'),
    ]);
  } catch {
    // system font fallback
  }
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function spaced(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  spacing: number,
) {
  // Centered letter-spaced Latin text.
  const chars = [...text];
  const widths = chars.map((c) => ctx.measureText(c).width);
  const total = widths.reduce((a, b) => a + b, 0) + spacing * (chars.length - 1);
  let cursor = x - total / 2;
  ctx.textAlign = "left";
  chars.forEach((c, i) => {
    ctx.fillText(c, cursor, y);
    cursor += widths[i] + spacing;
  });
  ctx.textAlign = "center";
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export async function renderAchievementCard(input: AchievementCardInput): Promise<Blob> {
  await ensureFonts();
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas_unavailable");

  // Background: deep dark with a warm glow and a large orange arc — the "victory" touch.
  ctx.fillStyle = DARK;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.78, H * 0.2, 40, W * 0.78, H * 0.2, 900);
  glow.addColorStop(0, "rgba(238,118,32,0.34)");
  glow.addColorStop(1, "rgba(238,118,32,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  const floor = ctx.createLinearGradient(0, H * 0.55, 0, H);
  floor.addColorStop(0, "rgba(0,0,0,0)");
  floor.addColorStop(1, "rgba(0,0,0,0.55)");
  ctx.fillStyle = floor;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.strokeStyle = "rgba(238,118,32,0.9)";
  ctx.lineWidth = 14;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(W / 2, 720, 300, Math.PI * 0.78, Math.PI * 2.22);
  ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(W / 2, 720, 340, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";

  // Logo + wordmark
  const logo = await loadImage(input.logoSrc);
  if (logo) {
    const lw = 120;
    const lh = (logo.height / logo.width) * lw;
    ctx.drawImage(logo, W / 2 - lw / 2, 150, lw, lh);
  }
  ctx.fillStyle = "#FFFFFF";
  ctx.font = '900 46px "Tajawal", sans-serif';
  spaced(ctx, "MAAKFIT", W / 2, 300, 14);

  ctx.fillStyle = ORANGE;
  ctx.font = '700 32px "Tajawal", sans-serif';
  spaced(ctx, input.kicker.toUpperCase(), W / 2, 372, 8);

  // Title inside the arc
  ctx.direction = "rtl";
  ctx.fillStyle = "#FFFFFF";
  ctx.font = '900 104px "Tajawal", sans-serif';
  const titleLines = wrapLines(ctx, input.title, 760);
  titleLines
    .slice(0, 2)
    .forEach((line, i) => ctx.fillText(line, W / 2, 720 + i * 120 - (titleLines.length - 1) * 60));
  ctx.fillStyle = "rgba(255,255,255,0.72)";
  ctx.font = '700 42px "Tajawal", sans-serif';
  ctx.fillText(input.subtitle, W / 2, 860);

  // Stats: 2×2 cards with big orange numbers
  const stats = input.stats.slice(0, 4);
  const cardW = 440;
  const cardH = 220;
  const gap = 40;
  const startY = 1100;
  stats.forEach((stat, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = W / 2 + (col === 0 ? gap / 2 : -gap / 2 - cardW);
    const y = startY + row * (cardH + gap);
    roundRect(ctx, x, y, cardW, cardH, 36);
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.10)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = ORANGE;
    ctx.font = '900 88px "Tajawal", sans-serif';
    ctx.fillText(stat.value, x + cardW / 2, y + 120);
    ctx.fillStyle = "rgba(255,255,255,0.78)";
    ctx.font = '700 34px "Tajawal", sans-serif';
    ctx.fillText(stat.label, x + cardW / 2, y + 178);
  });

  // Quote
  ctx.fillStyle = "#FFFFFF";
  ctx.font = '700 44px "Tajawal", sans-serif';
  const quoteLines = wrapLines(ctx, `«${input.quote}»`, 880);
  const quoteY = startY + 2 * (cardH + gap) + 60;
  quoteLines.slice(0, 2).forEach((line, i) => ctx.fillText(line, W / 2, quoteY + i * 62));

  // Footer
  ctx.direction = "ltr";
  ctx.fillStyle = ORANGE;
  ctx.font = '900 36px "Tajawal", sans-serif';
  spaced(ctx, "TRAIN WITH HAKIM", W / 2, H - 120, 9);
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.font = '700 32px "Tajawal", sans-serif';
  ctx.fillText("maakfit.com", W / 2, H - 66);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("card_export_failed"))),
      "image/png",
    );
  });
}

/** Native share sheet with the image when the phone supports it; else download. */
export async function shareAchievementCard(blob: Blob, fileName = "maakfit-achievement.png") {
  const file = new File([blob], fileName, { type: "image/png" });
  const nav = navigator as Navigator & { canShare?: (data: { files: File[] }) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: "MAAKFIT", text: "إنجازي اليوم مع MAAKFIT 💪" });
      return "shared" as const;
    } catch (error) {
      if ((error as Error)?.name === "AbortError") return "cancelled" as const;
    }
  }
  downloadAchievementCard(blob, fileName);
  return "downloaded" as const;
}

export function downloadAchievementCard(blob: Blob, fileName = "maakfit-achievement.png") {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
