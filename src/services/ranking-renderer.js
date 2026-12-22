import { createCanvas, Path2D } from "@napi-rs/canvas";

import { voiceSecondsForLevel } from "../domain/level-math.js";
import { COLORS, fetchAvatar, fitText, formatDuration } from "./rank-card-renderer.js";

const WIDTH = 820;
const GAP = 16;
const TABLE_TOP = 124;
const ROW = 76;
const FONT = '"Segoe UI", "Noto Sans CJK JP", "Noto Sans JP", sans-serif';
const MEDAL_COLORS = { 1: "#ffd067", 2: "#cbd7ed", 3: "#ffa67b" };
const MEDAL_SHAPE = new Path2D("M0 -23 L20 -12 V12 L0 23 L-20 12 V-12 Z");

function label(ctx, value, x, y, size, color, align = "center", maxWidth) {
  ctx.font = `700 ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  ctx.fillText(String(value), x, y, maxWidth);
}

function box(ctx, x, y, width, height, radius, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
  ctx.fill();
}

function drawHeader(ctx, title, metric) {
  label(ctx, title, 28, 44, 38, COLORS.text, "left");
  const y = TABLE_TOP - 26;
  label(ctx, "RANK", 50, y, 18, COLORS.text);
  label(ctx, "MEMBER", 96, y, 18, COLORS.muted, "left");
  label(ctx, "LEVEL", 390, y, 18, COLORS.muted);
  label(ctx, metric, 518, y, 18, COLORS.muted);
  label(ctx, "PROGRESS", 702, y, 18, COLORS.muted);
}

function drawRank(ctx, rank, y) {
  const medal = MEDAL_COLORS[rank];
  if (medal) {
    ctx.save();
    ctx.translate(50, y);
    ctx.fillStyle = medal;
    ctx.fill(MEDAL_SHAPE);
    ctx.restore();
  }
  label(ctx, rank, 50, y, 25, medal ? "#171b2b" : COLORS.text);
}

function drawMember(ctx, { displayName, avatar }, y) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(122, y, 24, 0, 2 * Math.PI);
  ctx.clip();
  if (avatar) {
    ctx.drawImage(avatar, 98, y - 24, 48, 48);
  } else {
    // アバターが取得できない場合はシルエットで補う。
    ctx.fillStyle = COLORS.track;
    ctx.fill();
    box(ctx, 113, y - 15, 18, 18, 9, COLORS.muted);
    box(ctx, 104, y + 6, 36, 30, 15, COLORS.muted);
  }
  ctx.restore();

  ctx.beginPath();
  ctx.arc(122, y, 25, 0, 2 * Math.PI);
  ctx.strokeStyle = COLORS.accent;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.font = `700 26px ${FONT}`;
  label(ctx, fitText(ctx, displayName, 182), 160, y, 26, COLORS.text, "left");
}

/** 累計と、現在のレベル内での進捗を同じ単位で表示する。 */
export function rankingProgress(entry) {
  if (entry.seconds !== undefined) {
    const base = voiceSecondsForLevel(entry.level);
    const required = voiceSecondsForLevel(entry.level + 1) - base;
    const current = Math.max(0, Math.min(required, entry.seconds - base));
    return {
      total: formatDuration(entry.seconds),
      detail: `${formatDuration(current)} / ${formatDuration(required)}`,
      ratio: current / required
    };
  }

  const { xp, currentLevelXp, requiredLevelXp } = entry;
  return {
    total: xp.toLocaleString("en-US"),
    detail: `${currentLevelXp.toLocaleString("en-US")} / ${requiredLevelXp.toLocaleString("en-US")}`,
    ratio: Number(currentLevelXp) / Number(requiredLevelXp)
  };
}

function drawPanel(ctx, rows, members, title, metric, height) {
  box(ctx, 0, 0, WIDTH, height, 28, COLORS.panel);
  drawHeader(ctx, title, metric);

  if (!rows.length) {
    label(ctx, "まだ記録がありません", WIDTH / 2, (TABLE_TOP + height) / 2, 24, COLORS.muted);
  }
  rows.forEach((entry, i) => {
    const y = TABLE_TOP + ROW * (i + 0.5);
    ctx.fillStyle = COLORS.track;
    ctx.fillRect(24, y - ROW / 2, WIDTH - 48, 1);
    drawRank(ctx, entry.rank, y);
    drawMember(ctx, members.get(entry.userId), y);
    label(ctx, entry.level, 390, y, 28, COLORS.text, "center", 80);

    const { total, detail, ratio } = rankingProgress(entry);
    label(ctx, total, 518, y, 24, COLORS.muted, "center", 148);
    box(ctx, 612, y - 17, 180, 12, 6, COLORS.track);
    if (ratio > 0) {
      box(ctx, 612, y - 17, 180 * ratio, 12, 6, COLORS.accent);
    }
    label(ctx, detail, 702, y + 12, 18, COLORS.muted, "center", 184);
  });
}

/** TEXTとVOICEのランキングを1枚のPNGにまとめる。 */
export async function renderRanking({ text, voice, members }) {
  const profiles = new Map();
  await Promise.all([...members].map(async ([id, { displayName, avatarUrl }]) => {
    const avatar = avatarUrl ? await fetchAvatar(avatarUrl).catch(() => null) : null;
    profiles.set(id, { displayName, avatar });
  }));

  const height = TABLE_TOP + Math.max(1, text.length, voice.length) * ROW + 12;
  const canvas = createCanvas(WIDTH * 2 + GAP * 3, height + GAP * 2);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = COLORS.backgroundBottom;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.translate(GAP, GAP);
  drawPanel(ctx, text, profiles, "TEXT", "XP", height);
  ctx.translate(WIDTH + GAP, 0);
  drawPanel(ctx, voice, profiles, "VOICE", "TIME", height);

  return canvas.encode("png");
}
