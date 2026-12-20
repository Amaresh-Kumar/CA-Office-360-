import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { PermissionKey, UserAccount, UserRole } from './types.ts';

const ALL_PERMISSIONS: PermissionKey[] = [
  'dashboard:view',
  'accounting:view',
  'accounting:create',
  'accounting:post',
  'accounting:reverse',
  'accounting:lock_fy',
  'gst:view',
  'gst:manage',
  'gst:file_confirm',
  'tax:view',
  'tax:manage',
  'tax:approve',
  'tds:view',
  'tds:manage',
  'audit:view',
  'audit:work',
  'audit:review',
  'audit:approve',
  'billing:view',
  'billing:manage',
  'payroll:view',
  'payroll:manage',
  'payroll:approve',
  'clients:view',
  'clients:manage',
  'portal:view',
  'documents:view',
  'documents:manage',
  'compliance:view',
  'compliance:manage',
  'firm:manage',
  'ai:use',
];

export const ROLE_PERMISSIONS: Record<UserRole, PermissionKey[]> = {
  SUPER_ADMIN: ALL_PERMISSIONS,
  FIRM_OWNER: ALL_PERMISSIONS,
  CHARTERED_ACCOUNTANT: [
    'dashboard:view',
    'accounting:view',
    'accounting:create',
    'accounting:post',
    'accounting:reverse',
    'accounting:lock_fy',
    'gst:view',
    'gst:manage',
    'gst:file_confirm',
    'tax:view',
    'tax:manage',
    'tax:approve',
    'tds:view',
    'tds:manage',
    'audit:view',
    'audit:work',
    'audit:review',
    'audit:approve',
    'billing:view',
    'billing:manage',
    'payroll:view',
    'clients:view',
    'clients:manage',
    'portal:view',
    'documents:view',
    'documents:manage',
    'compliance:view',
    'compliance:manage',
    'ai:use',
  ],
  ACCOUNTANT: [
    'dashboard:view',
    'accounting:view',
    'accounting:create',
    'accounting:post',
    'gst:view',
    'gst:manage',
    'tds:view',
    'tds:manage',
    'billing:view',
    'billing:manage',
    'clients:view',
    'documents:view',
    'documents:manage',
    'compliance:view',
    'ai:use',
  ],
  TAX_CONSULTANT: [
    'dashboard:view',
    'accounting:view',
    'gst:view',
    'gst:manage',
    'tax:view',
    'tax:manage',
    'tds:view',
    'tds:manage',
    'clients:view',
    'documents:view',
    'documents:manage',
    'compliance:view',
    'compliance:manage',
    'ai:use',
  ],
  AUDITOR: [
    'dashboard:view',
    'accounting:view',
    'gst:view',
    'tax:view',
    'tds:view',
    'audit:view',
    'audit:work',
    'audit:review',
    'clients:view',
    'documents:view',
    'compliance:view',
    'ai:use',
  ],
  HR_PAYROLL_MANAGER: [
    'dashboard:view',
    'payroll:view',
    'payroll:manage',
    'payroll:approve',
    'documents:view',
    'documents:manage',
    'compliance:view',
  ],
  BUSINESS_OWNER: [
    'dashboard:view',
    'accounting:view',
    'gst:view',
    'tax:view',
    'billing:view',
    'payroll:view',
    'portal:view',
    'documents:view',
    'compliance:view',
    'ai:use',
  ],
  CLIENT: ['portal:view', 'documents:view', 'documents:manage', 'billing:view', 'compliance:view'],
  EMPLOYEE: ['dashboard:view', 'compliance:view', 'documents:view', 'payroll:view'],
};

export function hasPermission(role: UserRole, permission: PermissionKey): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, key] = storedHash.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

const TOKEN_SECRET = process.env.SESSION_SIGNING_SECRET || crypto.randomBytes(32).toString('hex');

export function generateSessionToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(rawToken);
  return { rawToken, tokenHash };
}

export function hashToken(rawToken: string): string {
  return crypto.createHmac('sha256', TOKEN_SECRET).update(rawToken).digest('hex');
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token.length > 0 ? token : null;
}

// Lightweight sliding-window rate limiter for auth endpoints
const authRateMap = new Map<string, { count: number; resetAt: number }>();

export function authRateLimiter(req: Request, res: Response, next: NextFunction): void {
  const key = req.ip || 'unknown';
  const now = Date.now();
  const entry = authRateMap.get(key);
  if (!entry || now > entry.resetAt) {
    authRateMap.set(key, { count: 1, resetAt: now + 60_000 });
    next();
    return;
  }
  if (entry.count >= 25) {
    res.status(429).json({ error: 'Too many authentication attempts. Please try again in a minute.' });
    return;
  }
  entry.count += 1;
  next();
}

export function sanitizeUser(user: UserAccount) {
  return {
    id: user.id,
    tenantId: user.tenantId,
    name: user.name,
    email: user.email,
    role: user.role,
    designation: user.designation,
    branchId: user.branchId,
    clientId: user.clientId,
    mfaEnabled: user.mfaEnabled,
    emailVerified: user.emailVerified,
    avatarUrl: user.avatarUrl,
    membershipNo: user.membershipNo,
    assignedClientIds: user.assignedClientIds,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  };
}
