"use strict";

const fs = require("fs");
const path = require("path");
const { createCanvas, loadImage } = require("../node_modules/fabric/node_modules/canvas");

const PAGE_SIZES = {
  A4: { width: 794, height: 1123 },
  LETTER: { width: 816, height: 1056 },
  LEGAL: { width: 816, height: 1344 },
};

const FONT_FAMILIES = {
  arial: "Arial",
  georgia: "Georgia",
  times: "Times New Roman",
  verdana: "Verdana",
  trebuchet: "Trebuchet MS",
  courier: "Courier New",
};

const THEMES = {
  none: {
    hasDecorations: false,
    sheet: ["#ffffff", "#ffffff"],
    outerBorder: "#e2e8f0",
    innerBorder: "transparent",
    accentStart: "transparent",
    accentEnd: "transparent",
    sealBorder: "transparent",
    sealGlow: "transparent",
    footerRule: "transparent",
  },
  classic: {
    hasDecorations: true,
    sheet: ["#fffdf7", "#fff7ea"],
    outerBorder: "rgba(180, 138, 62, 0.44)",
    innerBorder: "rgba(180, 138, 62, 0.24)",
    accentStart: "rgba(180, 138, 62, 0.22)",
    accentEnd: "rgba(244, 200, 94, 0.12)",
    sealBorder: "rgba(180, 138, 62, 0.18)",
    sealGlow: "rgba(244, 200, 94, 0.2)",
    footerRule: "rgba(180, 138, 62, 0.46)",
  },
  royal: {
    hasDecorations: true,
    sheet: ["#fbfdff", "#edf4ff"],
    outerBorder: "rgba(37, 99, 235, 0.4)",
    innerBorder: "rgba(37, 99, 235, 0.2)",
    accentStart: "rgba(37, 99, 235, 0.24)",
    accentEnd: "rgba(147, 197, 253, 0.14)",
    sealBorder: "rgba(37, 99, 235, 0.16)",
    sealGlow: "rgba(96, 165, 250, 0.18)",
    footerRule: "rgba(37, 99, 235, 0.42)",
  },
  emerald: {
    hasDecorations: true,
    sheet: ["#fbfefb", "#eefcf4"],
    outerBorder: "rgba(5, 150, 105, 0.4)",
    innerBorder: "rgba(5, 150, 105, 0.2)",
    accentStart: "rgba(5, 150, 105, 0.2)",
    accentEnd: "rgba(110, 231, 183, 0.14)",
    sealBorder: "rgba(5, 150, 105, 0.16)",
    sealGlow: "rgba(52, 211, 153, 0.18)",
    footerRule: "rgba(5, 150, 105, 0.42)",
  },
  rose: {
    hasDecorations: true,
    sheet: ["#fffdfd", "#fff1f3"],
    outerBorder: "rgba(190, 24, 93, 0.32)",
    innerBorder: "rgba(190, 24, 93, 0.16)",
    accentStart: "rgba(190, 24, 93, 0.18)",
    accentEnd: "rgba(253, 164, 175, 0.14)",
    sealBorder: "rgba(190, 24, 93, 0.14)",
    sealGlow: "rgba(244, 114, 182, 0.16)",
    footerRule: "rgba(190, 24, 93, 0.36)",
  },
};

const PROJECT_ROOT = path.resolve(__dirname, "..");

function readStdin() {
  return new Promise((resolve, reject) => {
    const chunks = [];
    process.stdin.on("data", (chunk) => chunks.push(chunk));
    process.stdin.on("error", reject);
    process.stdin.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
  });
}

function asObject(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function numberValue(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function stringValue(value, fallback = "") {
  return typeof value === "string" ? value : fallback;
}

function normalizeTemplate(source) {
  const template = asObject(source);
  return {
    themeKey: THEMES[template.themeKey] ? template.themeKey : "none",
    pageSize: PAGE_SIZES[template.pageSize] ? template.pageSize : "A4",
    fontFamily: FONT_FAMILIES[template.fontFamily] ? template.fontFamily : "arial",
    logoSrc: stringValue(template.logoSrc),
    logoBlock: {
      x: numberValue(asObject(template.logoBlock).x, 346),
      y: numberValue(asObject(template.logoBlock).y, 72),
      size: numberValue(asObject(template.logoBlock).size, 102),
    },
    contentBlock: normalizeTextBlock(template.contentBlock, {
      x: 90,
      y: 352,
      width: 540,
      text: "",
      fontSize: 30,
      bold: false,
      align: "center",
      color: "#0f172a",
    }),
    textBlocks: Array.isArray(template.textBlocks)
      ? template.textBlocks.map((block) => normalizeTextBlock(block, {
          x: 0,
          y: 0,
          width: 480,
          text: "",
          fontSize: 18,
          bold: false,
          align: "center",
          color: "#000000",
        }))
      : [],
    signatureBlocks: Array.isArray(template.signatureBlocks)
      ? template.signatureBlocks.map(normalizeSignatureBlock)
      : [],
  };
}

function normalizeTextBlock(block, defaults) {
  const source = asObject(block);
  const align = ["left", "center", "right"].includes(source.align) ? source.align : defaults.align;
  return {
    x: numberValue(source.x, defaults.x),
    y: numberValue(source.y, defaults.y),
    width: numberValue(source.width, defaults.width),
    text: stringValue(source.text, defaults.text),
    fontSize: numberValue(source.fontSize, defaults.fontSize),
    bold: Boolean(source.bold),
    align,
    color: stringValue(source.color, defaults.color),
  };
}

function normalizeSignatureBlock(block) {
  const source = asObject(block);
  return {
    x: numberValue(source.x, 0),
    y: numberValue(source.y, 0),
    width: numberValue(source.width, 220),
    label: stringValue(source.label),
    fontSize: numberValue(source.fontSize, 11),
    color: stringValue(source.color, "#000000"),
    signatureSrc: stringValue(source.signatureSrc),
  };
}

function setFont(ctx, familyKey, fontSize, bold) {
  const family = FONT_FAMILIES[familyKey] || FONT_FAMILIES.arial;
  ctx.font = `${bold ? "700 " : "400 "}${fontSize}px "${family}"`;
}

function roundedRectPath(ctx, x, y, width, height, radius) {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function fillRoundedRect(ctx, x, y, width, height, radius, fillStyle) {
  roundedRectPath(ctx, x, y, width, height, radius);
  ctx.fillStyle = fillStyle;
  ctx.fill();
}

function strokeRoundedRect(ctx, x, y, width, height, radius, strokeStyle, lineWidth) {
  if (strokeStyle === "transparent") {
    return;
  }
  roundedRectPath(ctx, x, y, width, height, radius);
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

function drawTheme(ctx, page, theme) {
  const sheetGradient = ctx.createLinearGradient(0, 0, 0, page.height);
  sheetGradient.addColorStop(0, theme.sheet[0]);
  sheetGradient.addColorStop(1, theme.sheet[1]);
  ctx.fillStyle = sheetGradient;
  ctx.fillRect(0, 0, page.width, page.height);

  if (theme.outerBorder !== "transparent") {
    ctx.strokeStyle = theme.outerBorder;
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, page.width - 1, page.height - 1);
  }

  if (!theme.hasDecorations) {
    return;
  }

  strokeRoundedRect(ctx, 18, 18, page.width - 36, page.height - 36, 28, theme.outerBorder, 2);
  strokeRoundedRect(ctx, 34, 34, page.width - 68, page.height - 68, 22, theme.innerBorder, 1);

  const accentGradient = ctx.createLinearGradient(56, 42, page.width - 56, 154);
  accentGradient.addColorStop(0, theme.accentStart);
  accentGradient.addColorStop(1, theme.accentEnd);
  fillRoundedRect(ctx, 56, 42, page.width - 112, 112, 34, accentGradient);

  const sealX = page.width / 2;
  const sealY = 169;
  const sealGradient = ctx.createRadialGradient(sealX, sealY, 0, sealX, sealY, 85);
  sealGradient.addColorStop(0, theme.sealGlow);
  sealGradient.addColorStop(0.68, "rgba(255, 255, 255, 0)");
  sealGradient.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.beginPath();
  ctx.arc(sealX, sealY, 85, 0, Math.PI * 2);
  ctx.fillStyle = sealGradient;
  ctx.fill();
  if (theme.sealBorder !== "transparent") {
    ctx.strokeStyle = theme.sealBorder;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  const footerGradient = ctx.createLinearGradient(72, page.height - 64, page.width - 72, page.height - 64);
  footerGradient.addColorStop(0, "rgba(255, 255, 255, 0)");
  footerGradient.addColorStop(0.5, theme.footerRule);
  footerGradient.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = footerGradient;
  ctx.fillRect(72, page.height - 64, page.width - 144, 1);
}

function wrapText(ctx, text, maxWidth) {
  const lines = [];
  const paragraphs = String(text || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");

  for (const paragraph of paragraphs) {
    const trimmed = paragraph.trim();
    if (!trimmed) {
      lines.push("");
      continue;
    }

    let line = "";
    for (const word of trimmed.split(/\s+/)) {
      const testLine = line ? `${line} ${word}` : word;
      if (ctx.measureText(testLine).width <= maxWidth) {
        line = testLine;
        continue;
      }

      if (line) {
        lines.push(line);
        line = "";
      }

      if (ctx.measureText(word).width <= maxWidth) {
        line = word;
        continue;
      }

      let piece = "";
      for (const char of word) {
        const testPiece = piece + char;
        if (ctx.measureText(testPiece).width > maxWidth && piece) {
          lines.push(piece);
          piece = char;
        } else {
          piece = testPiece;
        }
      }
      line = piece;
    }

    if (line) {
      lines.push(line);
    }
  }

  return lines;
}

function drawWrappedText(ctx, block, familyKey, lineHeightMultiplier) {
  const text = String(block.text || "");
  if (!text.trim()) {
    return;
  }

  const fontSize = Math.max(1, block.fontSize);
  const lineHeight = fontSize * lineHeightMultiplier;
  setFont(ctx, familyKey, fontSize, block.bold);
  ctx.fillStyle = block.color || "#000000";
  ctx.textBaseline = "top";
  ctx.textAlign = block.align || "center";

  const drawX = block.align === "left"
    ? block.x
    : block.align === "right"
      ? block.x + block.width
      : block.x + block.width / 2;

  const lines = wrapText(ctx, text, block.width);
  lines.forEach((line, index) => {
    if (line !== "") {
      ctx.fillText(line, drawX, block.y + index * lineHeight);
    }
  });
}

function signatureLabelParts(label) {
  const normalized = String(label || "").trim();
  if (!normalized) {
    return { top: "", bottom: "" };
  }

  const lines = normalized.split(/\r?\n+/).map((line) => line.trim()).filter(Boolean);
  if (lines.length >= 2) {
    return { top: lines[0], bottom: lines.slice(1).join("\n") };
  }

  const colonMatch = normalized.match(/^(.*?):\s*(.+)$/);
  if (colonMatch) {
    return { top: colonMatch[2].trim(), bottom: colonMatch[1].trim() };
  }

  const signatureMatch = normalized.match(/^(signature)\s+(.+)$/i);
  if (signatureMatch) {
    return { top: signatureMatch[2].trim(), bottom: signatureMatch[1].trim() };
  }

  if (/signature/i.test(normalized)) {
    return { top: "", bottom: normalized };
  }

  return { top: normalized, bottom: "" };
}

function signatureHeight(block) {
  return Math.max(48, Math.min(96, Math.round(block.width * 0.28)));
}

function signatureTopOffset(block, topText) {
  if (!String(topText || "").trim()) {
    return 0;
  }
  return Math.max(18, Math.round(Math.max(1, block.fontSize) * 1.8));
}

function drawTextLines(ctx, lines, x, y, width, align, lineHeight) {
  ctx.textAlign = align;
  ctx.textBaseline = "top";
  const drawX = align === "left" ? x : align === "right" ? x + width : x + width / 2;
  lines.forEach((line, index) => {
    if (line !== "") {
      ctx.fillText(line, drawX, y + index * lineHeight);
    }
  });
}

async function loadAsset(src) {
  const value = String(src || "").trim();
  if (!value) {
    return null;
  }

  try {
    if (/^data:image\//i.test(value)) {
      const commaIndex = value.indexOf(",");
      if (commaIndex === -1) {
        return null;
      }
      const header = value.slice(0, commaIndex);
      const body = value.slice(commaIndex + 1);
      const buffer = /;base64/i.test(header)
        ? Buffer.from(body, "base64")
        : Buffer.from(decodeURIComponent(body), "utf8");
      return await loadImage(buffer);
    }

    if (/^https?:\/\//i.test(value) && typeof fetch === "function") {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      try {
        const response = await fetch(value, { signal: controller.signal });
        if (!response.ok) {
          return null;
        }
        return await loadImage(Buffer.from(await response.arrayBuffer()));
      } finally {
        clearTimeout(timeout);
      }
    }

    const cleanValue = value.replace(/[?#].*$/, "");
    const candidates = [];
    if (/^file:\/\//i.test(cleanValue)) {
      candidates.push(decodeURIComponent(new URL(cleanValue).pathname));
    } else if (path.isAbsolute(cleanValue)) {
      candidates.push(cleanValue);
    } else if (cleanValue.startsWith("/")) {
      const relative = cleanValue.replace(/^\/+/, "");
      candidates.push(path.join(PROJECT_ROOT, relative));
      candidates.push(path.join(PROJECT_ROOT, "public", relative));
      candidates.push(path.join(path.dirname(PROJECT_ROOT), relative));
    } else {
      candidates.push(path.resolve(PROJECT_ROOT, cleanValue));
      candidates.push(path.resolve(PROJECT_ROOT, "public", cleanValue));
    }

    for (const candidate of candidates) {
      if (candidate && fs.existsSync(candidate)) {
        return await loadImage(candidate);
      }
    }
  } catch (_) {
    return null;
  }

  return null;
}

function drawImageCover(ctx, image, x, y, width, height) {
  const ratio = Math.max(width / image.width, height / image.height);
  const drawWidth = image.width * ratio;
  const drawHeight = image.height * ratio;
  ctx.drawImage(image, x + (width - drawWidth) / 2, y + (height - drawHeight) / 2, drawWidth, drawHeight);
}

function drawImageContain(ctx, image, x, y, width, height) {
  const ratio = Math.min(width / image.width, height / image.height);
  const drawWidth = image.width * ratio;
  const drawHeight = image.height * ratio;
  ctx.drawImage(image, x + (width - drawWidth) / 2, y + (height - drawHeight) / 2, drawWidth, drawHeight);
}

async function drawLogo(ctx, template) {
  const image = await loadAsset(template.logoSrc);
  if (!image) {
    return;
  }

  const { x, y, size } = template.logoBlock;
  ctx.save();
  ctx.beginPath();
  ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
  ctx.clip();
  drawImageCover(ctx, image, x, y, size, size);
  ctx.restore();

  ctx.beginPath();
  ctx.arc(x + size / 2, y + size / 2, size / 2 - 0.5, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(15, 23, 42, 0.32)";
  ctx.lineWidth = 1;
  ctx.stroke();
}

async function drawSignature(ctx, block, familyKey) {
  const parts = signatureLabelParts(block.label);
  const fontSize = Math.max(1, block.fontSize);
  const lineHeight = fontSize * 1.2;
  const topOffset = signatureTopOffset(block, parts.top);
  const imageBottomOffset = Math.max(0, topOffset - 18);
  const imageHeight = signatureHeight(block);

  ctx.fillStyle = block.color || "#000000";
  setFont(ctx, familyKey, fontSize, true);

  if (parts.top) {
    const topText = parts.top.toUpperCase();
    const lines = wrapText(ctx, topText, block.width);
    const topY = block.y - 6 - lines.length * lineHeight;
    drawTextLines(ctx, lines, block.x, topY, block.width, "center", lineHeight);
  }

  const image = await loadAsset(block.signatureSrc);
  if (image) {
    const maxImageWidth = block.width * 0.92;
    const imageY = block.y - imageBottomOffset - imageHeight;
    drawImageContain(ctx, image, block.x + (block.width - maxImageWidth) / 2, imageY, maxImageWidth, imageHeight);
  }

  ctx.strokeStyle = block.color || "#000000";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(block.x, block.y + 0.5);
  ctx.lineTo(block.x + block.width, block.y + 0.5);
  ctx.stroke();

  if (parts.bottom) {
    setFont(ctx, familyKey, fontSize, true);
    const bottomText = parts.bottom.toUpperCase();
    const lines = wrapText(ctx, bottomText, block.width);
    drawTextLines(ctx, lines, block.x, block.y + 8, block.width, "center", lineHeight);
  }
}

async function render(payload) {
  const template = normalizeTemplate(payload.template || payload);
  const page = PAGE_SIZES[template.pageSize] || PAGE_SIZES.A4;
  const scale = Math.max(1, Math.min(3, numberValue(payload.scale, 2)));
  const canvas = createCanvas(Math.round(page.width * scale), Math.round(page.height * scale));
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);

  drawTheme(ctx, page, THEMES[template.themeKey] || THEMES.none);
  drawWrappedText(ctx, template.contentBlock, template.fontFamily, 1.55);
  template.textBlocks.forEach((block) => drawWrappedText(ctx, block, template.fontFamily, 1.45));

  for (const block of template.signatureBlocks) {
    await drawSignature(ctx, block, template.fontFamily);
  }

  await drawLogo(ctx, template);

  return canvas.toBuffer("image/png");
}

async function main() {
  const input = await readStdin();
  const payload = input.trim() ? JSON.parse(input) : {};
  const png = await render(payload);

  const outIndex = process.argv.indexOf("--out");
  if (outIndex !== -1 && process.argv[outIndex + 1]) {
    fs.writeFileSync(process.argv[outIndex + 1], png);
    return;
  }

  process.stdout.write(png);
}

main().catch((error) => {
  process.stderr.write(`${error && error.message ? error.message : "Certificate image rendering failed."}\n`);
  process.exit(1);
});
