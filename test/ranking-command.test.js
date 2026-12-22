import assert from "node:assert/strict";
import { describe, it } from "node:test";

import "./helpers/env.js";

import * as levelRanking from "../src/discord/commands/level-ranking.js";

async function runCommand(boards, { cache = new Map(), failRender = false } = {}) {
  const state = { deferred: false, fetched: [], replies: [], rendered: null };
  const members = {
    async fetch(id) {
      state.fetched.push(id);
      if (id !== "u1") {
        throw new Error("unknown member");
      }
      return {
        displayName: "サーバー内のニックネーム",
        displayAvatarURL: ({ extension }) => `https://cdn.example.test/guild.${extension}`
      };
    }
  };

  const interaction = {
    guildId: "guild-1",
    guild: { members },
    client: { users: { cache } },
    async deferReply() {
      state.deferred = true;
    },
    async editReply(payload) {
      state.replies.push(payload);
    }
  };

  await levelRanking.execute(interaction, {
    getRanking: async (guildId) => {
      assert.equal(state.deferred, true);
      assert.equal(guildId, interaction.guildId);
      return boards;
    },
    renderRanking: async (options) => {
      state.rendered = options;
      if (failRender) {
        throw new Error("canvas unavailable");
      }
      return Buffer.from("png");
    }
  });
  assert.equal(state.replies.length, 1);
  return state;
}

const ranking = {
  text: [{ userId: "u1", rank: 1, level: 3, xp: 1200n }],
  voice: [{ userId: "u1", rank: 1, level: 1, seconds: 45000 }]
};

describe("/level ranking", () => {
  it("defers, loads both boards for the guild and sends one PNG", async () => {
    const { fetched, rendered, replies } = await runCommand(ranking);
    assert.deepEqual(fetched, ["u1"]);
    assert.deepEqual(rendered.text, ranking.text);
    assert.deepEqual(rendered.voice, ranking.voice);
    assert.deepEqual(rendered.members.get("u1"), {
      displayName: "サーバー内のニックネーム",
      avatarUrl: "https://cdn.example.test/guild.png"
    });
    const [reply] = replies;
    assert.equal(reply.files.length, 1);
    assert.equal(reply.files[0].name, "level-ranking.png");
  });

  it("uses cached users or placeholders if guild members are unavailable", async () => {
    const cache = new Map();
    cache.set("u2", {
      displayName: "cached",
      displayAvatarURL: () => "https://cdn.example.test/u2.png"
    });
    const boards = { text: [{ userId: "u2" }, { userId: "12345" }], voice: [] };
    const { rendered } = await runCommand(boards, { cache });

    assert.equal(rendered.members.get("u2").displayName, "cached");
    assert.match(rendered.members.get("12345").displayName, /2345$/);
    assert.equal(rendered.members.get("12345").avatarUrl, undefined);
    assert.deepEqual(rendered.voice, []);
  });

  it("renders empty boards without fetching any members", async () => {
    const { fetched, rendered } = await runCommand({ text: [], voice: [] });
    assert.deepEqual(fetched, []);
    assert.equal(rendered.members.size, 0);
  });

  it("falls back to both rankings without pinging users when rendering fails", async () => {
    const { replies } = await runCommand(ranking, { failRender: true });
    const [reply] = replies;
    const [text, voice] = reply.embeds[0].data.fields;
    assert.deepEqual(reply.allowedMentions.parse, []);
    assert.equal(text.name, "TEXT");
    assert.match(text.value, /#1.*<@u1>.*Lv\.3.*1,200 XP/);
    assert.equal(voice.name, "VOICE");
    assert.match(voice.value, /#1.*<@u1>.*Lv\.1.*12h 30m/);
  });
});
