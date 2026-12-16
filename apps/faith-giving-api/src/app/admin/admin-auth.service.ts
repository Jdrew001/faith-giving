import {
  HttpException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RoleName } from '@faith-giving/faith-giving.model';
import { createHash, randomBytes } from 'crypto';
import { DataSource } from 'typeorm';
import twilio = require('twilio');

export const maxAge = 8 * 60 * 60 * 1000;
const hash = (value: string) =>
  createHash('sha256').update(value).digest('hex');

function phoneNumber(input: unknown): string | null {
  if (typeof input !== 'string' || !/^[+0-9 ().-]{10,24}$/.test(input))
    return null;
  const normalized = input.replace(/[ ().-]/g, '');
  if (/^\+[1-9]\d{7,14}$/.test(normalized)) return normalized;
  return /^1?\d{10}$/.test(normalized) ? '+1' + normalized.slice(-10) : null;
}

@Injectable()
export class AdminVerification {
  constructor(private config: ConfigService) {}

  private provider() {
    const get = (key: string) => this.config.get<string>(key)?.trim();
    const sid = get('TWILIO_ADMIN_VERIFY_SERVICE_SID');
    const account = get('TWILIO_ACCOUNT_SID') || get('TWILIO_ACCOUNTSID');
    const token = get('TWILIO_AUTH_TOKEN') || get('TWILIO_AUTH');
    if (
      !sid ||
      !account ||
      !token ||
      sid === get('TWILIO_VERIFY_SERVICE_SID') ||
      sid === get('VERIFY_SERVICE_SID')
    ) {
      throw new ServiceUnavailableException('Admin verification unavailable');
    }
    return twilio(account, token).verify.v2.services(sid);
  }

  async send(to: string) {
    await this.provider().verifications.create({ to, channel: 'sms' });
  }

  async check(to: string, code: string) {
    try {
      const check = await this.provider().verificationChecks.create({
        to,
        code,
      });
      return check.status === 'approved';
    } catch {
      return false;
    }
  }
}

@Injectable()
export class AdminAuthService {
  constructor(
    private db: DataSource,
    private verification: AdminVerification
  ) {}

  private async approvedUsers() {
    return this.db.query(
      `
      SELECT u.id, u.phonenumber FROM "user" u
      JOIN user_roles_role r ON r."userId" = u.id
      WHERE u.can_access_ledger AND r."roleId" = $1
    `,
      [RoleName.Admin]
    ) as Promise<{ id: string; phonenumber: string }[]>;
  }

  private async lookup(phone: string) {
    const matches = (await this.approvedUsers()).filter(
      (u) => phoneNumber(u.phonenumber) === phone
    );
    return matches.length === 1 ? matches[0] : null;
  }

  private async limit(key: string, maximum: number) {
    const [row] = await this.db.query(
      `
      INSERT INTO admin_attempt(key, attempts, expires_at)
      VALUES ($1, 1, now() + interval '10 minutes')
      ON CONFLICT (key) DO UPDATE SET
        attempts = CASE WHEN admin_attempt.expires_at <= now() THEN 1 ELSE admin_attempt.attempts + 1 END,
        expires_at = CASE WHEN admin_attempt.expires_at <= now() THEN excluded.expires_at ELSE admin_attempt.expires_at END
      RETURNING attempts
    `,
      [hash(key)]
    );
    if (row.attempts > maximum)
      throw new HttpException('Please try again later', 429);
  }

  async request(input: unknown, ip: string) {
    await this.limit('request-ip:' + ip, 30);
    const phone = phoneNumber(input);
    if (!phone) return;
    await this.limit('request:' + phone, 3);
    await this.db.query('DELETE FROM admin_attempt WHERE expires_at <= now()');
    // Return the same acknowledgement and timing for unknown and approved numbers.
    void this.sendIfApproved(phone).catch(() =>
      Logger.warn('Administrator verification unavailable')
    );
  }

  private async sendIfApproved(phone: string) {
    if (await this.lookup(phone)) await this.verification.send(phone);
  }

  async verify(input: unknown, code: unknown, ip: string) {
    await this.limit('verify-ip:' + ip, 60);
    const phone = phoneNumber(input);
    if (!phone || typeof code !== 'string' || !/^\d{6}$/.test(code))
      throw new UnauthorizedException();
    await this.limit('verify:' + phone, 6);
    const user = await this.lookup(phone);
    if (!user || !(await this.verification.check(phone, code)))
      throw new UnauthorizedException();

    const token = randomBytes(32).toString('hex');
    await this.db
      .query(`DELETE FROM admin_session WHERE last_seen <= now() - interval '30 minutes'
      OR created_at <= now() - interval '8 hours'`);
    await this.db.query(
      `INSERT INTO admin_session(token_hash, user_id, phone_hash)
      VALUES ($1, $2, $3)`,
      [hash(token), user.id, hash(phone)]
    );
    return token;
  }

  async authorize(token: string) {
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token))
      throw new UnauthorizedException();
    const [session] = await this.db.query(
      `
      WITH active AS (
        UPDATE admin_session SET last_seen = now()
        WHERE token_hash = $1 AND last_seen > now() - interval '30 minutes'
          AND created_at > now() - interval '8 hours'
        RETURNING user_id, phone_hash,
          floor(extract(epoch FROM (created_at + interval '8 hours' - now()))*1000)::int AS remaining
      ) SELECT * FROM active
    `,
      [hash(token)]
    );
    if (!session) throw new UnauthorizedException();
    const users = await this.approvedUsers();
    const matches = users.filter(
      (u) => hash(phoneNumber(u.phonenumber) || '') === session.phone_hash
    );
    if (matches.length !== 1 || matches[0].id !== session.user_id) {
      await this.revoke(token);
      throw new UnauthorizedException();
    }
    return {
      userId: session.user_id as string,
      remainingMs: session.remaining as number,
    };
  }

  async revoke(token: string) {
    if (typeof token === 'string')
      await this.db.query('DELETE FROM admin_session WHERE token_hash = $1', [
        hash(token),
      ]);
  }
}
