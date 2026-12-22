import { voiceXpForSeconds } from "../../src/domain/level-math.js";

/**
 * member-repository と同じ契約を持つインメモリ実装。
 * FOR UPDATE 相当の直列化も再現する。
 */
export function createFakeRepository() {
  const rows = new Map();
  let queue = Promise.resolve();

  const key = (guildId, userId) => `${guildId}:${userId}`;

  function ensure(guildId, userId) {
    const id = key(guildId, userId);

    if (!rows.has(id)) {
      rows.set(id, {
        guildId,
        userId,
        textXp: 0n,
        voiceXp: 0n,
        nextTextXpAt: null,
        voiceSeconds: 0
      });
    }

    return rows.get(id);
  }

  // 同一行に対する更新を直列化する(SELECT ... FOR UPDATE 相当)
  function serialize(fn) {
    const result = queue.then(fn);
    queue = result.then(
      () => undefined,
      () => undefined
    );
    return result;
  }

  function rankBy(field, guildId, userId) {
    const row = rows.get(key(guildId, userId));

    if (!row) {
      return null;
    }

    let rank = 1;

    for (const other of rows.values()) {
      if (other.guildId === guildId && other[field] > row[field]) {
        rank += 1;
      }
    }

    return rank;
  }

  const repo = {
    rows,

    emptyMember(guildId, userId) {
      return {
        guildId,
        userId,
        textXp: 0n,
        voiceXp: 0n,
        totalXp: 0n,
        nextTextXpAt: null,
        voiceSeconds: 0,
        exists: false
      };
    },

    async getMember(guildId, userId) {
      const row = rows.get(key(guildId, userId));

      if (!row) {
        return null;
      }

      return { ...row, totalXp: row.textXp + row.voiceXp, exists: true };
    },

    async getTextRank(guildId, userId) {
      return rankBy("textXp", guildId, userId);
    },

    async getVoiceRank(guildId, userId) {
      return rankBy("voiceXp", guildId, userId);
    },

    async getTopMembers(guildId, limit) {
      const members = [...rows.values()].filter((row) => row.guildId === guildId);
      const top = (field, activity) =>
        members
          .filter((row) => row[activity] > 0)
          .map((row) => ({ ...row, rank: rankBy(field, guildId, row.userId) }))
          .sort((a, b) =>
            a.rank - b.rank ||
            Number(b[activity] - a[activity]) ||
            a.userId.localeCompare(b.userId)
          )
          .slice(0, limit);

      return { text: top("textXp", "textXp"), voice: top("voiceXp", "voiceSeconds") };
    },

    async grantTextXp(guildId, userId, { xp, cooldownSeconds, now = new Date() }) {
      return serialize(async () => {
        const row = ensure(guildId, userId);

        if (row.nextTextXpAt && row.nextTextXpAt.getTime() > now.getTime()) {
          return null;
        }

        const xpBefore = row.textXp;

        row.textXp += BigInt(xp);
        row.nextTextXpAt = new Date(now.getTime() + cooldownSeconds * 1000);

        return {
          gainedXp: BigInt(xp),
          xpBefore,
          xpAfter: row.textXp,
          nextTextXpAt: row.nextTextXpAt
        };
      });
    },

    async addVoiceSeconds(guildId, userId, seconds) {
      return serialize(async () => {
        const row = ensure(guildId, userId);
        const previousXp = row.voiceXp;

        row.voiceSeconds += Math.max(0, Math.floor(seconds));
        row.voiceXp = voiceXpForSeconds(row.voiceSeconds);

        return {
          gainedXp: row.voiceXp - previousXp,
          voiceSeconds: row.voiceSeconds,
          xpBefore: previousXp,
          xpAfter: row.voiceXp
        };
      });
    },

    async resetMember(guildId, userId) {
      return serialize(async () => {
        const row = ensure(guildId, userId);

        row.textXp = 0n;
        row.voiceXp = 0n;
        row.nextTextXpAt = null;
        row.voiceSeconds = 0;
      });
    }
  };

  return repo;
}
