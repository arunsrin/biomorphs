import { describe, expect, it } from 'vitest';
import {
  buildSessionCookie,
  clearSessionCookie,
  constantTimeEqual,
  generateRecoveryCode,
  generateSessionToken,
  hashPassword,
  isValidUsername,
  normalizeRecoveryCode,
  normalizeUsername,
  parseSessionCookie,
  PBKDF2_ITERATIONS,
  SESSION_COOKIE_NAME,
  sha256Hex,
  validatePassword,
  verifyPassword,
} from './auth';

describe('worker auth helpers', () => {
  it('validates and normalizes usernames', () => {
    expect(normalizeUsername('  Darwin_42  ')).toBe('darwin_42');
    expect(isValidUsername('darwin_42')).toBe(true);
    expect(isValidUsername('ab')).toBe(false);
    expect(isValidUsername('bad space')).toBe(false);
    expect(isValidUsername('_leading')).toBe(false);
  });

  it('validates password bounds', () => {
    expect(validatePassword('short')).toMatch(/8 characters/);
    expect(validatePassword('a'.repeat(129))).toMatch(/128/);
    expect(validatePassword('blind-watchmaker')).toBeNull();
  });

  it('hashes and verifies passwords with per-user salts', async () => {
    const first = await hashPassword('mount-improbable');
    const second = await hashPassword('mount-improbable');

    expect(first.iterations).toBe(PBKDF2_ITERATIONS);
    expect(first.salt).not.toBe(second.salt);
    expect(first.hash).not.toBe(second.hash);

    expect(
      await verifyPassword('mount-improbable', first.hash, first.salt, first.iterations),
    ).toBe(true);
    expect(
      await verifyPassword('wrong-password', first.hash, first.salt, first.iterations),
    ).toBe(false);
  });

  it('generates recovery codes and session tokens safely', async () => {
    const code = generateRecoveryCode();
    expect(code).toMatch(/^BIO-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    expect(normalizeRecoveryCode(`  ${code.toLowerCase()} `)).toBe(code);

    const tokenA = generateSessionToken();
    const tokenB = generateSessionToken();
    expect(tokenA).not.toBe(tokenB);
    expect(tokenA).toHaveLength(64);

    const hashA = await sha256Hex(tokenA);
    expect(hashA).toHaveLength(64);
    expect(constantTimeEqual(hashA, hashA)).toBe(true);
    expect(constantTimeEqual(hashA, await sha256Hex(tokenB))).toBe(false);
  });

  it('builds and parses HttpOnly session cookies across http and https', () => {
    const validToken = 'a'.repeat(64);
    const httpsCookie = buildSessionCookie(
      validToken,
      'https://biomorphs.arunsr.in/api/auth/login',
    );
    expect(httpsCookie).toContain(`${SESSION_COOKIE_NAME}=${validToken}`);
    expect(httpsCookie).toContain('HttpOnly');
    expect(httpsCookie).toContain('SameSite=Lax');
    expect(httpsCookie).toContain('Secure');

    const localCookie = buildSessionCookie(validToken, 'http://localhost:8787/api/auth/login');
    expect(localCookie).not.toContain('Secure');

    expect(parseSessionCookie(`theme=dark; ${SESSION_COOKIE_NAME}=${validToken}; foo=bar`)).toBe(
      validToken,
    );
    expect(parseSessionCookie(`${SESSION_COOKIE_NAME}=not-a-hex-token`)).toBeNull();
    expect(parseSessionCookie('theme=dark')).toBeNull();
    expect(clearSessionCookie('https://biomorphs.arunsr.in/api/auth/logout')).toContain('Max-Age=0');
  });
});
