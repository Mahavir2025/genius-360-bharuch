import { resultArtwork } from "./artwork";
import { pendingLabel, type DeclaredResult } from "./contracts";
import { formatStandard } from "./display";

const font = '"Genius Gujarati", "Nirmala UI", "Gujarati Sangam MN", Arial, sans-serif';
const navy = "#111c54";
const graphemes = new Intl.Segmenter("gu", { granularity: "grapheme" });

function measureName(context: CanvasRenderingContext2D, line: string) {
  const metrics = context.measureText(line);
  const left = Math.max(0, metrics.actualBoundingBoxLeft);
  return {
    text: line, left,
    width: left + Math.max(metrics.width, metrics.actualBoundingBoxRight),
    ascent: metrics.actualBoundingBoxAscent,
    descent: metrics.actualBoundingBoxDescent,
  };
}

function drawName(context: CanvasRenderingContext2D, name: string) {
  const { x, y, width, height } = resultArtwork.name;
  const units = Array.from(graphemes.segment(name), ({ segment }) => segment);
  const middle = Math.ceil(units.length / 2);
  const splits = units.flatMap((unit, index) => unit === " " ? [index] : [])
    .sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle));
  const gap = 8;
  function draw(lines: ReturnType<typeof measureName>[]) {
    const inkHeight = lines.reduce((sum, line) => sum + line.ascent + line.descent, 0);
    const totalHeight = inkHeight + gap * (lines.length - 1);
    if (totalHeight > height) return false;
    let top = y + (height - totalHeight) / 2;
    for (const line of lines) {
      context.fillText(line.text, x + line.left, top + line.ascent, width - line.left);
      top += line.ascent + line.descent + gap;
    }
    return true;
  }

  // Keep the name inline with its label when it fits at a comfortable size.
  for (let size = 72; size >= 48; size--) {
    context.font = "800 " + size + "px " + font;
    const single = measureName(context, name);
    if (single.width <= width && draw([single])) return;
  }
  for (let size = 50; size >= 15; size--) {
    context.font = "800 " + size + "px " + font;
    const single = measureName(context, name);
    if (single.width <= width && draw([single])) return;
    if (single.width > width * 2.1) continue;
    for (const split of splits.length ? splits : [middle]) {
      const first = measureName(context, units.slice(0, split).join("").trimEnd());
      const second = measureName(context, units.slice(split).join("").trimStart());
      if (first.width <= width && second.width <= width && draw([first, second])) return;
    }
  }

  // Very long unbroken names still keep every grapheme. Canvas constrains their width.
  const first = units.slice(0, middle).join("").trimEnd();
  const second = units.slice(middle).join("").trimStart();
  for (let size = 14; size >= 2; size--) {
    context.font = "800 " + size + "px " + font;
    if (draw([measureName(context, first), measureName(context, second)])) return;
  }
}

function drawFitted(context: CanvasRenderingContext2D, value: string, x: number, baseline: number,
  size: number, width: number, weight = 800) {
  context.font = weight + " " + size + "px " + font;
  const measured = context.measureText(value).width;
  if (measured > width) context.font = weight + " " + Math.floor(size * width / measured) + "px " + font;
  context.fillText(value, x, baseline, width);
}

export async function createResultPng(result: DeclaredResult): Promise<Blob> {
  const artwork = resultArtwork;
  const image = new Image();
  image.src = artwork.src;
  await Promise.all([image.decode(), document.fonts.load("800 72px " + font, result.name + result.standard)]);
  if (image.naturalWidth !== artwork.width || image.naturalHeight !== artwork.height) throw Error("Artwork dimensions");
  const canvas = document.createElement("canvas");
  canvas.width = artwork.width;
  canvas.height = artwork.height;
  const context = canvas.getContext("2d");
  if (!context) throw Error("Canvas unavailable");

  context.drawImage(image, 0, 0);
  context.save();
  const { x, y, width, height } = artwork.panel;
  context.beginPath();
  context.rect(x, y, width, height);
  context.clip();

  const name = artwork.name;
  context.fillStyle = "#576586";
  context.fillRect(name.dividerX - 1, name.y + 8, 2, name.height - 24);
  context.fillStyle = navy;
  drawFitted(context, "Student Name", name.labelX, name.labelY, 31, name.dividerX - name.labelX - 26, 700);
  drawName(context, result.name);

  const identity = artwork.identity;
  context.fillStyle = "#ddebfd";
  context.beginPath();
  context.roundRect(identity.x, identity.y, identity.width, identity.height, 21);
  context.fill();
  context.fillStyle = "#63769b";
  context.fillRect(identity.dividerX - 1, identity.y + 14, 2, identity.height - 28);
  context.fillStyle = navy;
  drawFitted(context, "Seat Number", 127, identity.y + 45, 30, 205, 700);
  drawFitted(context, result.seatNumber, 350, identity.y + 56, 51, identity.dividerX - 374);
  drawFitted(context, "Standard", 831, identity.y + 45, 30, 156, 700);
  drawFitted(context, formatStandard(result.standard), 1008, identity.y + 56, 51, identity.x + identity.width - 1031);
  context.textAlign = "center";

  const cards = [
    { label: "Marks Obtained", value: String(result.marks), bg: "#0f2f63", fg: "#ffffff", size: 142,
      detail: "out of " + result.maximum },
    { label: "Scholarship Percentage", value: result.scholarship ?? pendingLabel, bg: "#fdf0e4", fg: "#7a2b13", size: 64 },
    { label: "Rank", value: result.rank === null ? pendingLabel : String(result.rank), bg: "#e1f5eb", fg: "#0c503c", size: 64 },
  ];
  const card = artwork.cards;
  const cardWidth = (card.width - card.gap * (cards.length - 1)) / cards.length;
  cards.forEach(({ label, value, bg, fg, size, detail }, index) => {
    const left = card.x + (cardWidth + card.gap) * index;
    context.fillStyle = bg;
    context.beginPath();
    context.roundRect(left, card.y, cardWidth, card.height, 21);
    context.fill();
    context.fillStyle = fg;
    const center = left + cardWidth / 2;
    drawFitted(context, label, center, card.y + (detail ? 43 : 51), 34, cardWidth - 34, 700);
    drawFitted(context, value, center, card.y + (detail ? 166 : 149), value === pendingLabel ? 50 : size, cardWidth - 42);
    if (detail) drawFitted(context, detail, center, card.y + 211, 40, cardWidth - 38, 700);
  });
  context.restore();

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(Error("PNG generation failed")), "image/png");
  });
}

export function resultFilename(seat: string) {
  return "Genius360-Result-" + seat.replace(/[^a-zA-Z0-9-]/g, "_") + ".png";
}
