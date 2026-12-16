import { of, throwError } from 'rxjs';
import { AdminComponent } from './admin.component';
import { AdminApi } from './admin-api.service';

describe('Admin sign-in', () => {
  const api = {
    session: jest.fn(),
    request: jest.fn(),
    verify: jest.fn(),
    signOut: jest.fn(),
  };
  const component = () => new AdminComponent(api as unknown as AdminApi);

  it('requests an admin code, supports a retry and signs out', () => {
    const page = component();
    api.session.mockReturnValue(throwError(() => ({ status: 401 })));
    page.ngOnInit();
    expect(page.state).toBe('phone');
    page.phone = '8175550123';
    api.request.mockReturnValue(of({ remainingMs: 28800000 }));
    page.request();
    expect(page.state).toBe('code');
    page.code = '123456';
    api.verify
      .mockReturnValueOnce(throwError(() => ({ status: 401 })))
      .mockReturnValue(of({ remainingMs: 28800000 }));
    page.verify();
    expect(page.message).toContain('Invalid');
    page.verify();
    expect(page.state).toBe('ledger');
    expect(page.code).toBe('');
    api.signOut.mockReturnValue(of({ remainingMs: 28800000 }));
    page.signOut();
    expect(page.state).toBe('phone');
  });

  it.each([
    [28800000, 1800000],
    [15000, 15000],
  ])('clears the dashboard on expiry with %i ms left', (remainingMs, delay) => {
    jest.useFakeTimers();
    const page = component();
    api.session.mockReturnValue(of({ remainingMs }));
    page.ngOnInit();
    expect(page.state).toBe('ledger');
    jest.advanceTimersByTime(delay - 1);
    expect(page.state).toBe('ledger');
    jest.advanceTimersByTime(1);
    expect(page.state).toBe('phone');
    jest.useRealTimers();
  });
});
