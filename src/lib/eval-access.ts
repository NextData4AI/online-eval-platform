export type OperatorRole = 'admin' | 'user' | null;
export const ROLE_LABELS = { admin: '产品运营 admin', user: '产品运营' };
export function canSample(role: OperatorRole) { return role === 'admin'; }
export function canReviewAssigned(role: OperatorRole, userId: string, assignedTo: string | null | undefined) { return role === 'user' && Boolean(userId) && assignedTo === userId; }
