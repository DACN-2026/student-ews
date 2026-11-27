import { prisma } from "@/lib/prisma";
import { comparePassword } from "@/lib/auth/password";
import { signAccessToken, verifyAccessToken } from "@/lib/auth/jwt";
import { randomToken, sha256Hex } from "@/lib/utils/crypto";
import { getActorById } from "@/lib/auth/get-actor";
import type { Actor, AuthTokens, UserProfile } from "@/lib/auth/types";
import { isUUID } from "@/lib/utils/is-uuid";
import type { Prisma } from "@prisma/client";

/** A replaced token seen again within this window is two tabs refreshing together, not a stolen copy. */
const REFRESH_REUSE_GRACE_MS = 10_000;

/** Ends each session and every session that replaced it. */
async function revokeSessionChains(tx: Prisma.TransactionClient, roots: Iterable<string>) {
  const visited = new Set<string>();
  for (const root of roots) {
    let id: string | null = root;
    while (id && !visited.has(id)) {
      visited.add(id);
      // UPDATE locks each link and returns its latest replacement pointer.
      // A concurrent refresh either wins first and its child is also revoked,
      // or loses the revokedAt compare-and-set and rolls back its new child.
      const rows: Array<{ replacedBy: string | null }> = await tx.$queryRaw`
        UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, NOW())
        WHERE id = ${id}::uuid RETURNING replaced_by AS "replacedBy"
      `;
      id = rows[0]?.replacedBy || null;
    }
  }
}

export class AuthService {
  static async login(
    username: string,
    password: string
  ): Promise<{ user: UserProfile; tokens: AuthTokens; actor: Actor } | null> {
    const trimmed = username.trim();
    if (!trimmed || !password) return null;

    const user = await prisma.user.findFirst({
      where: {
        username: trimmed,
        deletedAt: null,
      },
    });

    if (!user || !user.isActive) return null;

    const passwordValid = await comparePassword(password, user.passwordHash);
    if (!passwordValid) return null;

    const actor = await getActorById(user.id);
    if (!actor) return null;

    // Create refresh token
    const rawRefresh = randomToken(48);
    const tokenHash = sha256Hex(rawRefresh);
    const refreshExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days

    const sessionId = await prisma.$transaction(async (tx) => {
      const retentionCutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      await tx.refreshToken.deleteMany({
        where: {
          OR: [
            { expiresAt: { lt: retentionCutoff } },
            { revokedAt: { lt: retentionCutoff } },
          ],
        },
      });
      const session = await tx.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt: refreshExpiresAt,
        },
      });
      return session.id;
    });

    const { token: accessToken, expiresAt } = await signAccessToken(user.id, user.username, actor, "15m", sessionId);

    const context = await AuthService.resolveUserContext(user.id);

    return {
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        fullName: user.fullName,
        isActive: user.isActive,
        facultyCode: context.facultyCode,
        className: context.className,
        classFullName: context.classFullName,
      },
      tokens: {
        accessToken,
        refreshToken: rawRefresh,
        expiresAt: expiresAt.toISOString(),
      },
      actor,
    };
  }

  static async refresh(rawRefreshToken: string): Promise<AuthTokens | null> {
    const trimmed = rawRefreshToken.trim();
    if (!trimmed) return null;

    const tokenHash = sha256Hex(trimmed);

    const tokenRecord = await prisma.refreshToken.findFirst({ where: { tokenHash } });
    if (!tokenRecord) return null;

    if (tokenRecord.revokedAt) {
      // A token that was already exchanged is in two hands: end the session for both.
      if (tokenRecord.replacedBy && Date.now() - tokenRecord.revokedAt.getTime() > REFRESH_REUSE_GRACE_MS) {
        await prisma.$transaction((tx) => revokeSessionChains(tx, [tokenRecord.id]));
      }
      return null;
    }
    if (tokenRecord.expiresAt <= new Date()) return null;

    const user = await prisma.user.findFirst({
      where: { id: tokenRecord.userId, deletedAt: null, isActive: true },
    });

    if (!user) return null;

    const actor = await getActorById(user.id);
    if (!actor) return null;

    // Rotate refresh token
    const newRawRefresh = randomToken(48);
    const newTokenHash = sha256Hex(newRawRefresh);
    const newRefreshExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    let sessionId: string;
    try {
      sessionId = await prisma.$transaction(async (tx) => {
        const newTokenRecord = await tx.refreshToken.create({
          data: {
            userId: tokenRecord.userId,
            tokenHash: newTokenHash,
            expiresAt: newRefreshExpiresAt,
          },
        });
        const revoked = await tx.refreshToken.updateMany({
          where: {
            id: tokenRecord.id,
            revokedAt: null,
            expiresAt: { gt: new Date() },
          },
          data: {
            revokedAt: new Date(),
            replacedBy: newTokenRecord.id,
          },
        });
        if (revoked.count !== 1) throw new Error("REFRESH_TOKEN_ALREADY_ROTATED");
        return newTokenRecord.id;
      });
    } catch (error) {
      if (error instanceof Error && error.message === "REFRESH_TOKEN_ALREADY_ROTATED") return null;
      throw error;
    }

    // Generate new access token
    const { token: accessToken, expiresAt } = await signAccessToken(
      user.id,
      user.username,
      actor,
      "15m",
      sessionId,
    );

    return {
      accessToken,
      refreshToken: newRawRefresh,
      expiresAt: expiresAt.toISOString(),
    };
  }

  static async revoke(rawRefreshToken: string | null, accessToken?: string | null): Promise<void> {
    const payload = accessToken ? await verifyAccessToken(accessToken) : null;
    const sessionId = payload && isUUID(payload.jti) ? payload.jti : null;
    if (!rawRefreshToken && !sessionId) return;
    await prisma.$transaction(async (tx) => {
      const refresh = rawRefreshToken ? await tx.refreshToken.findFirst({ where: { tokenHash: sha256Hex(rawRefreshToken) }, select: { id: true } }) : null;
      await revokeSessionChains(tx, [refresh?.id, sessionId].filter((id): id is string => Boolean(id)));
    });
  }

  private static async resolveUserContext(userId: string) {
    const [lecturer, advisorAssignment] = await Promise.all([
      prisma.lecturerProfile.findUnique({
        where: { userId },
        select: { facultyCode: true, staffCode: true },
      }),
      prisma.classAdvisorAssignment.findFirst({
        where: { userId, status: "active", revokedAt: null },
        orderBy: { assignedAt: "desc" },
      }),
    ]);

    let className: string | null = null;
    let classFullName: string | null = null;
    if (advisorAssignment) {
      const cls = await prisma.class.findUnique({
        where: { id: advisorAssignment.classId },
        select: { classId: true, className: true },
      });
      if (cls) {
        className = cls.classId;
        classFullName = cls.className;
      }
    }

    return {
      facultyCode: lecturer?.facultyCode || null,
      className,
      classFullName,
    };
  }

  static async getMe(userId: string, authenticatedActor?: Actor): Promise<{ user: UserProfile; actor: Actor } | null> {
    const user = await prisma.user.findUnique({
      where: { id: userId, deletedAt: null },
    });

    if (!user) return null;

    const actor = authenticatedActor?.userId === userId ? authenticatedActor : await getActorById(userId);
    if (!actor) return null;

    const context = await AuthService.resolveUserContext(userId);

    return {
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        fullName: user.fullName,
        isActive: user.isActive,
        facultyCode: context.facultyCode,
        className: context.className,
        classFullName: context.classFullName,
      },
      actor,
    };
  }
}
