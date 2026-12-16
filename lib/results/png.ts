import { resultArtwork } from "./artwork";
import { pendingLabel, type DeclaredResult } from "./contracts";

const font = '"Genius Gujarati", "Nirmala UI", "Gujarati Sangam MN", Arial, sans-serif';
const navy = "#102e60";
const graphemes = new Intl.Segmenter("gu", { granularity: "grapheme" });

function nameLines(context: CanvasRenderingContext2D, name: string, width: number) {
  const units = Array.from(graphemes.segment(name), ({ segment }) => segment);
  for (let size = 58; size >= 13; size--) {
    context.font = "800 " + size + "px " + font;
    if (context.measureText(name).width <= width) return { lines: [name], size };
    let index = 0;
    let lastSpace = 0;
    while (index < units.length && context.measureText(units.slice(0, index + 1).join("")).width <= width) {
      index++;
      if (units[index - 1] === " ") lastSpace = index;
    }
    for (const split of new Set([lastSpace, index])) {
      const rest = units.slice(split).join("").trimStart();
      if (split && context.measureText(rest).width <= width) {
        return { lines: [units.slice(0, split).join("").trimEnd(), rest], size };
      }
    }
  }
  context.font = "800 13px " + font;
  return { lines: [name], size: 13 };
}

export async function createResultPng(result: DeclaredResult): Promise<Blob> {
  const artwork = resultArtwork;
  const image = new Image();
  image.src = artwork.src;
  await Promise.all([image.decode(), document.fonts.load("800 58px " + font, result.name)]);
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

  context.fillStyle = navy;
  context.font = "700 31px " + font;
  context.fillText("Student Name", artwork.name.x, artwork.name.labelY);
  const name = nameLines(context, result.name, artwork.name.width);
  const lineHeight = Math.min(name.size * 1.04, artwork.name.height / name.lines.length);
  name.lines.forEach((line, index) => {
    const baseline = artwork.name.lineY + (artwork.name.height - lineHeight * name.lines.length) / 2
      + lineHeight * (index + 0.82);
    context.fillText(line, artwork.name.x, baseline, artwork.name.width);
  });

  const cards = [
    { label: "Seat Number", value: result.seatNumber, bg: "#edf3ff", fg: navy, size: 46 },
    { label: "Marks Obtained", value: String(result.marks) + " / " + result.maximum, bg: navy, fg: "#ffffff", size: 68 },
    { label: "Scholarship Percentage", value: result.scholarship ?? pendingLabel, bg: "#fff1e8", fg: "#7c2d12", size: 49 },
    { label: "Rank", value: result.rank === null ? pendingLabel : String(result.rank), bg: "#e9f6f0", fg: "#14543b", size: 49 },
  ];
  const card = artwork.cards;
  const cardWidth = (card.width - card.gap * (cards.length - 1)) / cards.length;
  cards.forEach(({ label, value, bg, fg, size }, index) => {
    const left = card.x + (cardWidth + card.gap) * index;
    context.fillStyle = bg;
    context.beginPath();
    context.roundRect(left, card.y, cardWidth, card.height, 21);
    context.fill();
    context.fillStyle = fg;
    context.textAlign = "center";
    const center = left + cardWidth / 2;
    context.font = "700 25px " + font;
    context.fillText(label, center, card.y + 56, cardWidth - 24);
    context.font = "800 " + (value === pendingLabel ? 34 : size) + "px " + font;
    context.fillText(value, center, card.y + 148, cardWidth - 30);
  });
  context.restore();

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(Error("PNG generation failed")), "image/png");
  });
}

export function resultFilename(seat: string) {
  return "Genius360-Result-" + seat.replace(/[^a-zA-Z0-9-]/g, "_") + ".png";
}
