// Which users a caller may reach: every tenant, or only the caller's own.
export type UserScope = 'platform' | { tenantId: string; actorId: string };
