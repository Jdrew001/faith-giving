import { Component, HostListener, OnDestroy, OnInit } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { finalize, Observable, Subject, takeUntil } from 'rxjs';
import { AdminApi } from './admin-api.service';

@Component({
  selector: 'faith-giving-root',
  templateUrl: './admin.component.html',
  styleUrls: ['./admin.component.css'],
})
export class AdminComponent implements OnInit, OnDestroy {
  state:
    | 'checking'
    | 'unavailable'
    | 'phone'
    | 'code'
    | 'ledger'
    | 'logoutFailed' = 'checking';
  directory = false;
  profileId?: string;

  @HostListener('window:hashchange')
  readRoute() {
    const hash = window.location.hash;
    this.directory = hash === '#/donors' || hash.startsWith('#/donors/');
    this.profileId = hash.startsWith('#/donors/')
      ? hash.slice('#/donors/'.length)
      : undefined;
  }

  phone = '';
  code = '';
  busy = false;
  message = '';
  private deadline = 0;
  private expiry?: ReturnType<typeof setTimeout>;
  private destroyed = new Subject<void>();

  constructor(private api: AdminApi) {}

  ngOnInit() {
    document.title = 'Administration | Faith Giving';
    this.readRoute();
    this.restore();
  }

  restore() {
    this.state = 'checking';
    this.api
      .session()
      .pipe(takeUntil(this.destroyed))
      .subscribe({
        next: (session) => this.enter(session.remainingMs),
        error: (err: HttpErrorResponse) =>
          (this.state = [401, 403].includes(err.status)
            ? 'phone'
            : 'unavailable'),
      });
  }

  private enter(remainingMs: number) {
    this.deadline = Date.now() + remainingMs;
    this.state = 'ledger';
    this.phone = this.code = this.message = '';
    this.refreshExpiry();
  }

  refreshExpiry() {
    clearTimeout(this.expiry);
    const remaining = Math.min(this.deadline - Date.now(), 30 * 60 * 1000);
    this.expiry = setTimeout(() => this.expired(), remaining);
  }

  expired() {
    clearTimeout(this.expiry);
    this.state = 'phone';
    this.message = 'Your session ended. Sign in again to continue.';
  }

  changePhone() {
    this.code = this.message = '';
    this.state = 'phone';
  }

  request() {
    if (this.busy) return;
    const number = this.phone.replace(/[ ().-]/g, '');
    if (!/^(?:1?\d{10}|\+[1-9]\d{7,14})$/.test(number)) {
      this.message = 'Enter a valid phone number, including the area code.';
      return;
    }
    this.submit(this.api.request(this.phone), () => {
      this.code = '';
      this.state = 'code';
      this.message = 'If this number has access, a code will arrive shortly.';
    });
  }

  verify() {
    if (this.busy) return;
    this.submit(this.api.verify(this.phone, this.code), (session) =>
      this.enter(session.remainingMs)
    );
  }

  private submit<T>(request: Observable<T>, success: (result: T) => void) {
    this.busy = true;
    this.message = '';
    request
      .pipe(
        takeUntil(this.destroyed),
        finalize(() => (this.busy = false))
      )
      .subscribe({
        next: success,
        error: (err: HttpErrorResponse) => {
          if (err.status === 429)
            this.message = 'Too many attempts. Try again in 10 minutes.';
          else if (err.status === 401)
            this.message =
              'Invalid or expired code. Check the code or request another.';
          else
            this.message =
              'Unable to sign in. Check your connection and try again.';
        },
      });
  }

  signOut() {
    clearTimeout(this.expiry);
    this.state = 'checking';
    this.api
      .signOut()
      .pipe(takeUntil(this.destroyed))
      .subscribe({
        next: () => this.changePhone(),
        error: () => (this.state = 'logoutFailed'),
      });
  }

  ngOnDestroy() {
    clearTimeout(this.expiry);
    this.destroyed.next();
    this.destroyed.complete();
  }
}
