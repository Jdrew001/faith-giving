import { fakeAsync, tick } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { AdminApi } from './admin-api.service';
import { DonorsComponent } from './donors.component';
import { displayPhone, initials } from './donor-display';

describe('Donor directory', () => {
  const api = { donors: jest.fn() };
  const result = { rows: [{ id: 'alex' }], count: 52, pageSize: 50 };
  let view: DonorsComponent;
  beforeEach(() => {
    api.donors.mockReset().mockReturnValue(of(result));
    view = new DonorsComponent(api as unknown as AdminApi);
    view.ngOnChanges();
  });
  afterEach(() => view.ngOnDestroy());

  it('formats initials and contact information', () => {
    expect(initials('David & Sarah Jenkins')).toBe('DJ');
    expect(initials('alex')).toBe('A');
    expect(displayPhone('+18175550111')).toBe('(817) 555-0111');
    expect(displayPhone('')).toBe('');
  });

  it('cancels prior searches immediately and resets paging', fakeAsync(() => {
    expect(view.pageCount).toBe(2);
    const pending = new Subject();
    api.donors.mockReturnValueOnce(pending);
    view.load(2);
    view.updateSearch('build');
    pending.next(result);
    tick(200);
    view.updateSearch('building');
    tick(299);
    expect(view.data).toBeUndefined();
    expect(api.donors).toHaveBeenCalledTimes(2);
    tick(1);
    expect(api.donors).toHaveBeenLastCalledWith('building', 1);
    view.updateSearch('');
    expect(api.donors).toHaveBeenLastCalledWith('', 1);
  }));

  it('retries without stale data and expires revoked sessions', () => {
    api.donors.mockReturnValueOnce(throwError(() => ({ status: 500 })));
    view.load(2);
    expect(view.data).toBeUndefined();
    expect(view.failed).toBe(true);
    view.load(view.page);
    expect(view.data).toEqual(result);
    const expired = jest.fn();
    view.expired.subscribe(expired);
    api.donors.mockReturnValueOnce(throwError(() => ({ status: 403 })));
    view.load();
    expect(expired).toHaveBeenCalled();
    expect(view.data).toBeUndefined();
  });

  it('keeps the page and term across profile navigation without loading unrelated donors', () => {
    view.search = 'alex';
    view.load(2);
    view.profileId = 'id';
    view.ngOnChanges();
    expect(view.data).toBeUndefined();
    expect(api.donors).toHaveBeenCalledTimes(2);
    view.profileId = undefined;
    view.ngOnChanges();
    expect(api.donors).toHaveBeenLastCalledWith('alex', 2);
  });
});
