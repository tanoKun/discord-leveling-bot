import assert from "node:assert/strict";
import { describe, it } from "node:test";

import "./helpers/env.js";

import { voiceSecondsForLevel } from "../src/domain/level-math.js";
import { getProfile, getRanking } from "../src/services/xp-service.js";
import { createFakeRepository } from "./helpers/fake-repository.js";

describe("getRanking", () => {
  it("returns the same ranks and progress as /level show for active members only", async () => {
    const repo = createFakeRepository();
    await repo.grantTextXp("guild", "b", { xp: 240, cooldownSeconds: 60 });
    await repo.grantTextXp("guild", "a", { xp: 240, cooldownSeconds: 60 });
    await repo.grantTextXp("guild", "c", { xp: 8, cooldownSeconds: 60 });
    await repo.addVoiceSeconds("guild", "c", voiceSecondsForLevel(2) + 600);
    await repo.addVoiceSeconds("guild", "d", 60);
    await repo.addVoiceSeconds("other", "x", voiceSecondsForLevel(10));
    await repo.resetMember("guild", "inactive");

    const { text, voice } = await getRanking("guild", { repo });
    assert.deepEqual(text.map((entry) => entry.userId), ["a", "b", "c"]);
    assert.deepEqual(voice.map((entry) => entry.userId), ["c", "d"]);
    const profile = await getProfile("guild", "c", { repo });
    assert.deepEqual(text[2], { userId: "c", ...profile.text });
    assert.deepEqual(voice[0], { userId: "c", ...profile.voice });
  });

  it("keeps only the ten highest scores and allows an empty category", async () => {
    const repo = createFakeRepository();
    for (let i = 1; i <= 11; i += 1) {
      await repo.grantTextXp("guild", String(i), { xp: 8 * i, cooldownSeconds: 60 });
    }

    const { text, voice } = await getRanking("guild", { repo });
    assert.equal(text.length, 10);
    assert.equal(text[0].xp, 88n);
    assert.equal(text[9].xp, 16n);
    assert.deepEqual(voice, []);
  });
});
