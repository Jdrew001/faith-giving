import { fakeAsync, tick } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { AdminApi } from './admin-api.service';
import { LedgerComponent } from './ledger.component';

describe('Donation ledger', () => {
  const api = { donations: jest.fn(), export: jest.fn() };
  const result = { count: 51, rows: [], pageSize: 50 };
  let page: LedgerComponent;
  beforeEach(() => {
    jest.resetAllMocks();
    api.donations.mockReturnValue(of(result));
    page = new LedgerComponent(api as unknown as AdminApi);
    page.ngOnInit();
  });
  afterEach(() => page.ngOnDestroy());

  it('cancels stale results immediately and waits 300 ms before searching', fakeAsync(() => {
    const stale = new Subject();
    api.donations.mockReturnValueOnce(stale);
    page.load(2);
    page.scope = { type: 'offerings', search: 'pantry' };
    page.load(1, 300);
    stale.next(result);
    tick(299);
    expect(page.data).toBeUndefined();
    expect(api.donations).toHaveBeenCalledTimes(2);
    tick(1);
    expect(api.donations).toHaveBeenLastCalledWith(
      { type: 'offerings', search: 'pantry' },
      1
    );
    expect(page.pageCount).toBe(2);
  }));

  it('clears stale totals on failure and retries the same scope', () => {
    api.donations.mockReturnValueOnce(throwError(() => ({ status: 500 })));
    page.load();
    expect(page.failed).toBe(true);
    expect(page.data).toBeUndefined();
    page.load();
    expect(page.failed).toBe(false);
    expect(page.data).toEqual(result);
  });

  it('clears filters without reloading and blocks empty exports', () => {
    api.donations.mockReturnValueOnce(of({ ...result, count: 0 }));
    page.scope = { type: 'tithing', search: 'unknown' };
    page.load();
    page.download();
    expect(page.exportMessage).toContain('no donations');
    expect(api.export).not.toHaveBeenCalled();
    page.clear();
    expect(api.donations).toHaveBeenLastCalledWith(
      { type: 'all', search: '' },
      1
    );
  });

  it('exports the whole scope and handles a revoked session', () => {
    const expired = jest.fn();
    page.expired.subscribe(expired);
    api.export.mockReturnValue(throwError(() => ({ status: 401 })));
    page.scope = { search: 'alex', type: 'offerings' };
    page.load(2);
    page.download();
    expect(api.export).toHaveBeenCalledWith({
      search: 'alex',
      type: 'offerings',
    });
    expect(expired).toHaveBeenCalled();
  });
});
