import { AdminAuthService, AdminVerification } from './admin-auth.service';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';

describe('Administrator authentication', () => {
  const phone = '+18175550123';
  const user = { id: 'user', phonenumber: '(817) 555-0123' };
  const verification = { send: jest.fn(), check: jest.fn() };
  const query = jest.fn();
  const auth = new AdminAuthService(
    { query } as unknown as DataSource,
    verification as unknown as AdminVerification
  );
  beforeEach(() => jest.resetAllMocks());

  it('rejects donor cookies without looking up a user', async () => {
    await expect(auth.authorize('donor')).rejects.toHaveProperty('status', 401);
    expect(query).not.toHaveBeenCalled();
  });

  it('refuses to use the donor verification service', async () => {
    const provider = new AdminVerification(
      new ConfigService({
        TWILIO_ACCOUNT_SID: 'ACmock',
        TWILIO_AUTH_TOKEN: 'mock',
        TWILIO_VERIFY_SERVICE_SID: 'VAone',
        TWILIO_ADMIN_VERIFY_SERVICE_SID: 'VAone',
      })
    );
    await expect(provider.send(phone)).rejects.toHaveProperty('status', 503);
  });

  it('throttles repeated requests before contacting the provider', async () => {
    query
      .mockResolvedValueOnce([{ attempts: 1 }])
      .mockResolvedValueOnce([{ attempts: 4 }]);
    await expect(auth.request(phone, 'ip')).rejects.toHaveProperty(
      'status',
      429
    );
    expect(verification.send).not.toHaveBeenCalled();
  });

  it.each([[], [user, user]])(
    'denies missing or ambiguous phone matches',
    async (...users) => {
      query
        .mockResolvedValueOnce([{ attempts: 1 }])
        .mockResolvedValueOnce([{ attempts: 1 }])
        .mockResolvedValueOnce(users);
      await expect(auth.verify(phone, '123456', 'ip')).rejects.toHaveProperty(
        'status',
        401
      );
      expect(verification.check).not.toHaveBeenCalled();
    }
  );

  it('checks the phone on the approved account and rejects an invalid code', async () => {
    query
      .mockResolvedValueOnce([{ attempts: 1 }])
      .mockResolvedValueOnce([{ attempts: 1 }])
      .mockResolvedValueOnce([user]);
    verification.check.mockResolvedValue(false);
    await expect(auth.verify(phone, '123456', 'ip')).rejects.toHaveProperty(
      'status',
      401
    );
    expect(verification.check).toHaveBeenCalledWith(phone, '123456');
  });
});
