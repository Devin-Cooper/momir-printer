import type { Creature } from './types';

const RENDER_WIDTH = 576;
const PADDING = 12;

function getContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D context is unavailable');
  return context;
}

function measureTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let currentLine = '';
  for (const word of words) {
    const test = currentLine ? `${currentLine} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      currentLine = test;
    } else {
      if (currentLine) lines.push(currentLine);
      currentLine = word;
    }
  }
  if (currentLine) lines.push(currentLine);
  return lines.length ? lines : [''];
}

export function renderCardToCanvas(card: Creature, artImage: ImageBitmap | null): HTMLCanvasElement {
  const renderContent = RENDER_WIDTH - PADDING * 2;
  const measure = document.createElement('canvas');
  const measureContext = getContext(measure);

  const nameFont = 'bold 36px sans-serif';
  const typeFont = '26px sans-serif';
  const textFont = '24px sans-serif';
  const ptFont = 'bold 34px sans-serif';

  measureContext.font = nameFont;
  const nameHeight = 36 + 8;

  let artHeight = 0;
  if (artImage) {
    artHeight = Math.round(RENDER_WIDTH * artImage.height / artImage.width);
  }

  measureContext.font = typeFont;
  const typeHeight = 26 + 6;

  measureContext.font = textFont;
  let rulesHeight = 0;
  const rulesLines: string[] = [];
  if (card.x) {
    for (const paragraph of card.x.split('\n')) {
      rulesLines.push(...measureTextLines(measureContext, paragraph, renderContent));
    }
    rulesHeight = (24 + 4) * rulesLines.length + 6 + 1 + 6;
  }

  const ptHeight = card.p && card.h ? 34 + 8 : 0;
  const totalHeight = nameHeight + 1 + 6
    + (artHeight ? artHeight + 6 + 1 + 6 : 0)
    + typeHeight + 1 + 6
    + rulesHeight
    + ptHeight
    + 4;

  const canvas = document.createElement('canvas');
  canvas.width = RENDER_WIDTH;
  canvas.height = totalHeight;
  const context = getContext(canvas);

  context.fillStyle = '#fff';
  context.fillRect(0, 0, RENDER_WIDTH, totalHeight);
  context.fillStyle = '#000';

  let y = 0;

  context.font = nameFont;
  const mana = card.m || '';
  if (mana) {
    const manaWidth = context.measureText(mana).width;
    context.fillText(mana, RENDER_WIDTH - PADDING - manaWidth, y + 36);
    const maxNameWidth = renderContent - manaWidth - 12;
    let displayName = card.n;
    while (context.measureText(displayName).width > maxNameWidth && displayName.length > 1) {
      displayName = displayName.slice(0, -1);
    }
    context.fillText(displayName, PADDING, y + 36);
  } else {
    context.fillText(card.n, PADDING, y + 36);
  }
  y += nameHeight;

  context.fillRect(PADDING, y, renderContent, 1);
  y += 1 + 6;

  if (artImage) {
    const imageHeight = Math.round(RENDER_WIDTH * artImage.height / artImage.width);
    context.drawImage(artImage, 0, y, RENDER_WIDTH, imageHeight);
    y += imageHeight + 6;
    context.fillRect(PADDING, y, renderContent, 1);
    y += 1 + 6;
  }

  context.font = typeFont;
  context.fillText(card.t, PADDING, y + 26);
  y += typeHeight;

  context.fillRect(PADDING, y, renderContent, 1);
  y += 1 + 6;

  if (rulesLines.length > 0 && card.x) {
    context.font = textFont;
    for (const line of rulesLines) {
      context.fillText(line, PADDING, y + 24);
      y += 24 + 4;
    }
    y += 6;
    context.fillRect(PADDING, y, renderContent, 1);
    y += 1 + 6;
  }

  if (card.p && card.h) {
    context.font = ptFont;
    const ptText = `${card.p} / ${card.h}`;
    const ptWidth = context.measureText(ptText).width;
    context.fillText(ptText, RENDER_WIDTH - PADDING - ptWidth, y + 34);
  }

  return canvas;
}

export function prepareForPrinter(canvas: HTMLCanvasElement, printerWidth: number): HTMLCanvasElement {
  if (printerWidth > RENDER_WIDTH) {
    const rotated = document.createElement('canvas');
    rotated.width = printerWidth;
    rotated.height = canvas.width;
    const context = getContext(rotated);
    context.fillStyle = '#fff';
    context.fillRect(0, 0, rotated.width, rotated.height);
    context.translate(canvas.height, 0);
    context.rotate(Math.PI / 2);
    context.drawImage(canvas, 0, 0);
    return rotated;
  }
  if (printerWidth < canvas.width) {
    const resized = document.createElement('canvas');
    resized.width = printerWidth;
    resized.height = Math.max(1, Math.round(canvas.height * printerWidth / canvas.width));
    getContext(resized).drawImage(canvas, 0, 0, resized.width, resized.height);
    return resized;
  }
  return canvas;
}

export function canvasToPackedBytes(
  canvas: HTMLCanvasElement,
  leastSignificantBitFirst = false,
): Uint8Array {
  const width = canvas.width;
  const height = canvas.height;
  const bytesPerLine = width / 8;
  const pixels = getContext(canvas).getImageData(0, 0, width, height).data;

  const gray = new Float32Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const pixel = i * 4;
    gray[i] = 0.299 * pixels[pixel]!
      + 0.587 * pixels[pixel + 1]!
      + 0.114 * pixels[pixel + 2]!;
  }

  const blackWhite = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x;
      const oldValue = gray[index]!;
      const newValue = oldValue < 128 ? 0 : 255;
      blackWhite[index] = newValue === 0 ? 1 : 0;
      const error = oldValue - newValue;
      if (x + 1 < width) gray[index + 1]! += error * 7 / 16;
      if (y + 1 < height && x - 1 >= 0) gray[(y + 1) * width + x - 1]! += error * 3 / 16;
      if (y + 1 < height) gray[(y + 1) * width + x]! += error * 5 / 16;
      if (y + 1 < height && x + 1 < width) gray[(y + 1) * width + x + 1]! += error / 16;
    }
  }

  const result = new Uint8Array(bytesPerLine * height);
  let outputIndex = 0;
  for (let y = 0; y < height; y++) {
    for (let xByte = 0; xByte < bytesPerLine; xByte++) {
      let byte = 0;
      for (let bit = 0; bit < 8; bit++) {
        if (blackWhite[y * width + xByte * 8 + bit]) {
          byte |= 1 << (leastSignificantBitFirst ? bit : 7 - bit);
        }
      }
      if (!leastSignificantBitFirst && byte === 0x0a) byte = 0x14;
      result[outputIndex++] = byte;
    }
  }
  return result;
}
