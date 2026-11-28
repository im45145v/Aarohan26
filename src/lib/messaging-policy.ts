export type AudienceIdentity = {
  id: string;
  collegeId?: string;
  roles: { role: string; collegeId?: string }[];
  deleted?: boolean;
};

/** Includes participants from target colleges and the POCs assigned to those colleges. */
export function resolveCollegeAudience(
  users: AudienceIdentity[],
  collegeIds: string[],
): string[] {
  const targets = new Set(collegeIds);
  return [...new Set(
    users
      .filter((user) => !user.deleted)
      .filter((user) =>
        (user.collegeId && targets.has(user.collegeId)) ||
        user.roles.some((grant) => grant.role === "college_poc" && grant.collegeId && targets.has(grant.collegeId)),
      )
      .map((user) => user.id),
  )];
}

export function isWithinCooldown(
  sentAt: Date | null | undefined,
  now: Date,
  cooldownMs = 6 * 60 * 60_000,
) {
  return Boolean(sentAt && now.getTime() - sentAt.getTime() < cooldownMs);
}
