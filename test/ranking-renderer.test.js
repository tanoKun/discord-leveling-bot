import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createCanvas, loadImage } from "@napi-rs/canvas";

import { voiceSecondsForLevel } from "../src/domain/level-math.js";
import { rankingProgress, renderRanking } from "../src/services/ranking-renderer.js";

function solidAvatar(color) {
  const canvas = createCanvas(8, 8);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 8, 8);
  return canvas.toDataURL("image/png");
}

describe("ranking renderer", () => {
  it("distinguishes total XP from progress within the level", () => {
    assert.deepEqual(rankingProgress({ xp: 12345n, currentLevelXp: 500n, requiredLevelXp: 2000n }), {
      total: "12,345",
      detail: "500 / 2,000",
      ratio: 0.25
    });
  });

  it("measures voice progress in seconds from the start of the level", () => {
    assert.equal(rankingProgress({ level: 0, seconds: 20 }).total, "20s");
    const start = voiceSecondsForLevel(1);
    const required = voiceSecondsForLevel(2) - start;
    assert.equal(rankingProgress({ level: 1, seconds: start }).ratio, 0);
    assert.deepEqual(rankingProgress({ level: 1, seconds: start + required / 2 }), {
      total: "15h 33m",
      detail: "5h 33m / 11h 6m",
      ratio: 0.5
    });
  });

  it("draws TEXT avatars on the left and VOICE avatars on the right in one PNG", async () => {
    const png = await renderRanking({
      text: [{ userId: "a", rank: 1, level: 0, xp: 8n, currentLevelXp: 8n, requiredLevelXp: 156n }],
      voice: [{ userId: "b", rank: 1, level: 1, seconds: 36000 }],
      members: new Map([
        ["a", { displayName: "日本語の長いニックネーム", avatarUrl: solidAvatar("red") }],
        ["b", { displayName: "Voice", avatarUrl: solidAvatar("blue") }]
      ])
    });
    assert.equal(png.toString("ascii", 1, 4), "PNG");
    const image = await loadImage(png);
    const ctx = createCanvas(image.width, image.height).getContext("2d");
    ctx.drawImage(image, 0, 0);
    const sideHasColor = (x, rgb) => {
      const { data } = ctx.getImageData(x, 0, image.width / 2, image.height);
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] === rgb[0] && data[i + 1] === rgb[1] && data[i + 2] === rgb[2]) {
          return true;
        }
      }
      return false;
    };
    assert.ok(sideHasColor(0, [255, 0, 0]));
    assert.ok(sideHasColor(image.width / 2, [0, 0, 255]));
  });

  it("still renders when one board is empty and an avatar cannot be decoded", async () => {
    const png = await renderRanking({
      text: [],
      voice: [{ userId: "b", rank: 1, level: 0, seconds: 20 }],
      members: new Map([["b", { displayName: "Voice", avatarUrl: "data:image/png;base64,AA==" }]])
    });
    assert.equal(png.toString("ascii", 1, 4), "PNG");
  });
});
