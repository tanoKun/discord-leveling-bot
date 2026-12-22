import { AttachmentBuilder, EmbedBuilder, SlashCommandSubcommandBuilder } from "discord.js";

import { logger } from "../../logger.js";
import { formatDuration } from "../../services/rank-card-renderer.js";
import { renderRanking } from "../../services/ranking-renderer.js";
import { getRanking } from "../../services/xp-service.js";

export const name = "ranking";

export const data = new SlashCommandSubcommandBuilder()
  .setName(name)
  .setDescription("サーバーのテキストとボイスのランキングを表示します");

async function resolveMembers(interaction, { text, voice }) {
  // 両部門に入っている人は一度だけ取得する。全員の取得や特権Intentは不要。
  const ids = new Set([...text, ...voice].map((entry) => entry.userId));
  const members = new Map();

  await Promise.all([...ids].map(async (id) => {
    const member = await interaction.guild.members.fetch(id).catch(() =>
      interaction.client.users.cache.get(id)
    );
    members.set(id, {
      displayName: member?.displayName ?? `User …${id.slice(-4)}`,
      avatarUrl: member?.displayAvatarURL({ extension: "png", size: 128 })
    });
  }));

  return members;
}

function fallbackEmbed({ text, voice }) {
  const lines = (rows, format) => rows.map((row) =>
    `**#${row.rank}** <@${row.userId}> · Lv.${row.level} · ${format(row)}`
  ).join("\n") || "まだ記録がありません";

  return new EmbedBuilder()
    .setColor(0x5865f2)
    .addFields(
      { name: "TEXT", value: lines(text, (row) => `${row.xp.toLocaleString("en-US")} XP`), inline: true },
      { name: "VOICE", value: lines(voice, (row) => formatDuration(row.seconds)), inline: true }
    );
}

export async function execute(interaction, deps = {}) {
  const { getRanking: load = getRanking, renderRanking: render = renderRanking } = deps;
  await interaction.deferReply();

  const ranking = await load(interaction.guildId);
  const members = await resolveMembers(interaction, ranking);

  try {
    const png = await render({ ...ranking, members });
    await interaction.editReply({
      files: [new AttachmentBuilder(png, { name: "level-ranking.png" })]
    });
  } catch (error) {
    logger.warn("ranking image failed, falling back to embed", error);
    await interaction.editReply({ embeds: [fallbackEmbed(ranking)], allowedMentions: { parse: [] } });
  }
}
