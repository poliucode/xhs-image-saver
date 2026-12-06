import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

interface OneTimeCodeEntry {
  expiresAtMs: number;
  remainingUses: number;
  note?: string;
}

interface IpAttemptState {
  failures: number;
  windowStartMs: number;
  lockedUntilMs: number;
}

export interface IssuedGuideCode {
  code: string;
  expiresAt: string;
  maxUses: number;
  ttlSeconds: number;
}

export type VerifyCodeResult =
  | { ok: true; source: 'one-time' | 'static' }
  | { ok: false; reason: 'LOCKED'; retryAfterSeconds: number }
  | { ok: false; reason: 'INVALID'; remainingAttempts: number };

const MAX_FAILED_ATTEMPTS = 5;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const LOCK_DURATION_MS = 15 * 60 * 1000;
const MAX_ACTIVE_CODES = 200;

function sha256(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

function constantTimeEquals(a: string, b: string): boolean {
  return timingSafeEqual(sha256(a), sha256(b));
}

export class GuideAuthService {
  private readonly signingKey: Buffer;
  private readonly staticCodes: string[];
  private readonly oneTimeCodes = new Map<string, OneTimeCodeEntry>();
  private readonly attemptsByIp = new Map<string, IpAttemptState>();

  constructor(
    private readonly config: {
      apiKey: string;
      accessCodes: string;
      sessionSecret: string;
      sessionTtlSeconds: number;
      defaultCodeTtlSeconds: number;
    }
  ) {
    this.staticCodes = config.accessCodes
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const secretSeed =
      config.sessionSecret.trim() ||
      `${config.apiKey.trim()}:${config.accessCodes.trim()}:xhs-guide-v1`;
    this.signingKey = sha256(secretSeed);
  }

  private pruneExpiredCodes(now: number): void {
    for (const [code, entry] of this.oneTimeCodes.entries()) {
      if (now > entry.expiresAtMs || entry.remainingUses <= 0) {
        this.oneTimeCodes.delete(code);
      }
    }
  }

  issueOneTimeCode(options: {
    ttlSeconds?: number;
    maxUses?: number;
    note?: string;
  } = {}): IssuedGuideCode {
    const now = Date.now();
    this.pruneExpiredCodes(now);

    if (this.oneTimeCodes.size >= MAX_ACTIVE_CODES) {
      const oldestKey = this.oneTimeCodes.keys().next().value;
      if (oldestKey !== undefined) {
        this.oneTimeCodes.delete(oldestKey);
      }
    }

    const ttlSeconds = options.ttlSeconds ?? this.config.defaultCodeTtlSeconds;
    const maxUses = options.maxUses ?? 1;
    const expiresAtMs = now + ttlSeconds * 1000;

    let code = '';
    for (let i = 0; i < 10; i += 1) {
      const candidate = String(randomInt(100000, 1000000));
      if (!this.oneTimeCodes.has(candidate) && !this.staticCodes.includes(candidate)) {
        code = candidate;
        break;
      }
    }
    if (!code) {
      code = String(randomInt(100000, 1000000));
    }

    this.oneTimeCodes.set(code, {
      expiresAtMs,
      remainingUses: maxUses,
      note: options.note,
    });

    return {
      code,
      expiresAt: new Date(expiresAtMs).toISOString(),
      maxUses,
      ttlSeconds,
    };
  }

  verifyCode(rawCode: string, clientIp: string): VerifyCodeResult {
    const now = Date.now();
    this.pruneExpiredCodes(now);

    const ipState = this.attemptsByIp.get(clientIp);
    if (ipState && ipState.lockedUntilMs > now) {
      const retryAfterSeconds = Math.max(1, Math.ceil((ipState.lockedUntilMs - now) / 1000));
      return { ok: false, reason: 'LOCKED', retryAfterSeconds };
    }

    const normalized = rawCode.trim();
    if (normalized) {
      // 1. Check one-time issued codes
      for (const [storedCode, entry] of this.oneTimeCodes.entries()) {
        if (constantTimeEquals(normalized, storedCode)) {
          if (entry.expiresAtMs >= now && entry.remainingUses > 0) {
            entry.remainingUses -= 1;
            if (entry.remainingUses <= 0) {
              this.oneTimeCodes.delete(storedCode);
            }
            this.attemptsByIp.delete(clientIp);
            return { ok: true, source: 'one-time' };
          }
        }
      }

      // 2. Check static configured backup codes
      for (const staticCode of this.staticCodes) {
        if (constantTimeEquals(normalized, staticCode)) {
          this.attemptsByIp.delete(clientIp);
          return { ok: true, source: 'static' };
        }
      }
    }

    // Record failure
    const current =
      !ipState || now - ipState.windowStartMs > ATTEMPT_WINDOW_MS
        ? { failures: 0, windowStartMs: now, lockedUntilMs: 0 }
        : ipState;

    current.failures += 1;
    if (current.failures >= MAX_FAILED_ATTEMPTS) {
      current.lockedUntilMs = now + LOCK_DURATION_MS;
      this.attemptsByIp.set(clientIp, current);
      return {
        ok: false,
        reason: 'LOCKED',
        retryAfterSeconds: Math.ceil(LOCK_DURATION_MS / 1000),
      };
    }

    this.attemptsByIp.set(clientIp, current);
    return {
      ok: false,
      reason: 'INVALID',
      remainingAttempts: Math.max(0, MAX_FAILED_ATTEMPTS - current.failures),
    };
  }

  createSessionToken(): string {
    const expiresAtMs = Date.now() + this.config.sessionTtlSeconds * 1000;
    const nonce = randomBytes(12).toString('base64url');
    const payload = `${expiresAtMs}.${nonce}`;
    const signature = createHmac('sha256', this.signingKey).update(payload).digest('base64url');
    return `${payload}.${signature}`;
  }

  verifySessionToken(token?: string): boolean {
    if (!token) {
      return false;
    }

    const parts = token.split('.');
    if (parts.length !== 3) {
      return false;
    }

    const [expiresStr, nonce, providedSig] = parts;
    const expiresAtMs = Number(expiresStr);
    if (!Number.isFinite(expiresAtMs) || Date.now() > expiresAtMs || !nonce || !providedSig) {
      return false;
    }

    const expectedSig = createHmac('sha256', this.signingKey)
      .update(`${expiresStr}.${nonce}`)
      .digest('base64url');

    return constantTimeEquals(providedSig, expectedSig);
  }
}
