import { of, Subject, throwError } from 'rxjs';
import { AdminApi } from './admin-api.service';
import { DonorProfileComponent } from './donor-profile.component';

describe('Individual donor summary', () => {
  const first = '12345678-1234-4000-8000-123456789001';
  const second = '12345678-1234-4000-8000-123456789002';
  const api = { donor: jest.fn() };
  let view: DonorProfileComponent;
  beforeEach(() => {
    api.donor.mockReset();
    view = new DonorProfileComponent(api as unknown as AdminApi);
    view.id = first;
  });
  afterEach(() => view.ngOnDestroy());

  it('cancels stale reads, checks identity and clears missing profiles', () => {
    const slow = new Subject();
    api.donor.mockReturnValueOnce(slow).mockReturnValueOnce(of({ id: second }));
    view.ngOnChanges();
    view.id = second;
    view.ngOnChanges();
    slow.next({ id: first });
    expect(api.donor).toHaveBeenLastCalledWith(second);
    expect(view.profile?.id).toBe(second);
    api.donor.mockReturnValueOnce(of({ id: first }));
    view.load();
    expect(view.profile).toBeUndefined();
    expect(view.error).toBe('missing');
    api.donor.mockReturnValueOnce(throwError(() => ({ status: 404 })));
    view.load();
    expect(view.error).toBe('missing');
  });

  it('rejects invalid profile paths before sending a request', () => {
    view.id = '../auth';
    view.ngOnChanges();
    expect(view.error).toBe('missing');
    expect(api.donor).not.toHaveBeenCalled();
  });

  it('retries a failure and clears the profile when access expires', () => {
    const expired = jest.fn();
    view.expired.subscribe(expired);
    api.donor
      .mockReturnValueOnce(throwError(() => ({ status: 500 })))
      .mockReturnValueOnce(of({ id: first }))
      .mockReturnValueOnce(throwError(() => ({ status: 401 })));
    view.ngOnChanges();
    expect(view.error).toBe('failed');
    view.load();
    expect(view.profile?.id).toBe(first);
    view.load();
    expect(expired).toHaveBeenCalled();
    expect(view.profile).toBeUndefined();
  });
});
