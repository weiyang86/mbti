import { Injectable, Optional } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { MbtiConfigService } from "../plugins/mbti-config/mbti-config.service";
import { reject } from "./mbti.http";
import { MbtiSocialService } from "./mbti-social.service";
import { TYPE_METAS } from "./mbti.types";

function invalid(): never { return reject(422, "INVALID_RADAR_INPUT", "雷达请求参数无效"); }
function requireType(code: string | undefined) {
  if (!code || !TYPE_METAS.some(item => item.type_code === code)) {
    reject(422, "RADAR_TYPE_REQUIRED", "请先设置本人的 MBTI 类型");
  }
  return code;
}

/** Internal candidate: participation is a choice, never location consent.
 * Counts are anonymous aggregates only; no location source is read or stored.
 */

/** Below this many other participants, return a coarse state instead of an exact count. */
const DISCLOSURE_THRESHOLD = 10;

@Injectable()
export class MbtiRadarService {
  constructor(private readonly prisma: PrismaService, private readonly social: MbtiSocialService,
    @Optional() private readonly configs?: MbtiConfigService) {}

  private async discoverySettings() {
    try { return await this.configs?.publishedDiscovery(); } catch { return null; }
  }

  private query(url: string, allowed: readonly string[]) {
    // Inspect the wire query: Express parsers can discard special keys or coerce duplicates.
    const query = new URLSearchParams(url.includes("?") ? url.slice(url.indexOf("?") + 1) : "");
    const result: Record<string, string> = {};
    for (const [key, value] of query) {
      if (!allowed.includes(key) || Object.hasOwn(result, key)) invalid();
      result[key] = value;
    }
    return result;
  }

  async participation(ownerId: string, url: string) {
    this.query(url, []);
    const row = await this.prisma.mbtiRadarParticipation.findUnique({ where: { ownerId }, select: { enrolled: true } });
    return { enrolled: row?.enrolled ?? false };
  }

  async update(ownerId: string, url: string, input: unknown) {
    this.query(url, []);
    if (!input || typeof input !== "object" || Array.isArray(input)) invalid();
    const body = input as Record<string, unknown>;
    if (Object.keys(body).length !== 1 || !Object.hasOwn(body, "enrolled") || typeof body.enrolled !== "boolean") invalid();
    const enrolled = body.enrolled;
    const settings = await this.discoverySettings();
    if (enrolled && settings?.radar === false) reject(403, "RADAR_DISABLED", "同型雷达当前未开放");
    return this.prisma.$transaction(async tx => {
      // Same lock as F4 card updates/F5; type cannot change during an enrollment decision.
      await this.social.lockOwners(tx, ownerId);
      if (enrolled) requireType((await tx.mbtiCard.findUnique({ where: { ownerId }, select: { typeCode: true } }))?.typeCode);
      const existing = await tx.mbtiRadarParticipation.findUnique({ where: { ownerId } });
      const row = existing?.enrolled === enrolled ? existing : await tx.mbtiRadarParticipation.upsert({
        where: { ownerId }, create: { ownerId, enrolled }, update: { enrolled }
      });
      return { enrolled: row.enrolled };
    });
  }

  async sameType(ownerId: string, url: string) {
    const query = this.query(url, ["type_code"]);
    if (query.type_code !== undefined && !TYPE_METAS.some(item => item.type_code === query.type_code)) invalid();
    return this.prisma.$transaction(async tx => {
      const type = requireType((await tx.mbtiCard.findUnique({ where: { ownerId }, select: { typeCode: true } }))?.typeCode);
      if (query.type_code !== undefined && query.type_code !== type) reject(422, "RADAR_TYPE_MISMATCH", "查询类型与本人名片不一致");
      const participation = await tx.mbtiRadarParticipation.findUnique({ where: { ownerId }, select: { enrolled: true } });
      if (!participation?.enrolled) return { count: null, status: "not_enrolled" as const };
      // Anonymous aggregate: only enrolled owners of the same type, never self, never blocked pairs.
      // Participation does not require a public card, so discoverable is intentionally not filtered.
      const count = await tx.mbtiRadarParticipation.count({ where: {
        enrolled: true, ownerId: { not: ownerId },
        owner: {
          card: { is: { typeCode: type } },
          socialBlocksSent: { none: { active: true, blockedId: ownerId } },
          socialBlocksReceived: { none: { active: true, blockerId: ownerId } }
        }
      } });
      if (count < DISCLOSURE_THRESHOLD) return { count: null, status: "insufficient" as const };
      return { count, status: "ok" as const };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }
}
