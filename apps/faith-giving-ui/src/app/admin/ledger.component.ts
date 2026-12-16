import {
  Component,
  EventEmitter,
  OnDestroy,
  OnInit,
  Output,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import {
  Subject,
  Subscription,
  timer,
  of,
  switchMap,
  catchError,
  EMPTY,
  finalize,
  takeUntil,
} from 'rxjs';
import type {
  GiftType,
  LedgerPage,
  LedgerScope,
} from '@faith-giving/faith-giving.model';
import { AdminApi } from './admin-api.service';

@Component({
  selector: 'faith-giving-ledger',
  templateUrl: './ledger.component.html',
  styleUrls: ['./ledger.component.css'],
})
export class LedgerComponent implements OnInit, OnDestroy {
  @Output() authorized = new EventEmitter<void>();
  @Output() expired = new EventEmitter<void>();
  readonly filters: GiftType[] = ['all', 'tithing', 'offerings'];
  scope: LedgerScope = { search: '', type: 'all' };
  data?: LedgerPage;
  page = 1;
  failed = false;
  exporting = false;
  exportMessage = '';
  private changes = new Subject<number>();
  private subscriptions = new Subscription();
  constructor(private api: AdminApi) {}

  ngOnInit() {
    // A keystroke cancels both an outstanding response and any pending debounce.
    this.subscriptions.add(
      this.changes
        .pipe(
          switchMap((delay) =>
            (delay ? timer(delay) : of(0)).pipe(
              switchMap(() => this.api.donations(this.scope, this.page)),
              catchError((err: HttpErrorResponse) => {
                if (err.status === 401 || err.status === 403)
                  this.expired.emit();
                else this.failed = true;
                return EMPTY;
              })
            )
          )
        )
        .subscribe((data) => {
          this.data = data;
          this.authorized.emit();
        })
    );
    this.load();
  }

  get pageCount() {
    return this.data ? Math.ceil(this.data.count / this.data.pageSize) : 0;
  }

  get filtered() {
    return this.scope.type !== 'all' || !!this.scope.search.trim();
  }

  clear() {
    this.scope = { search: '', type: 'all' };
    this.load();
  }

  load(page = 1, delay = 0) {
    this.exportMessage = '';
    this.data = undefined;
    this.failed = false;
    this.page = page;
    this.changes.next(delay);
  }

  download() {
    if (!this.data || this.exporting) return;
    this.exportMessage = '';
    if (!this.data.count) {
      this.exportMessage = 'There are no donations to export.';
      return;
    }
    this.exporting = true;
    this.subscriptions.add(
      this.api
        .export(this.scope)
        .pipe(
          takeUntil(this.changes),
          finalize(() => (this.exporting = false))
        )
        .subscribe({
          next: (response) => {
            this.authorized.emit();
            if (!response.body?.size) {
              this.exportMessage = 'There are no donations to export.';
              return;
            }
            const link = document.createElement('a');
            const header = response.headers.get('Content-Disposition');
            link.download =
              header?.match(
                /faith-giving-donations-\d{4}-\d{2}-\d{2}\.csv/
              )?.[0] ||
              'faith-giving-donations-' +
                new Date().toISOString().slice(0, 10) +
                '.csv';
            link.href = URL.createObjectURL(response.body);
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 1000);
          },
          error: (err: HttpErrorResponse) => {
            if (err.status === 401 || err.status === 403) this.expired.emit();
            else this.exportMessage = 'The export failed. Please try again.';
          },
        })
    );
  }

  displayPhone(value: string) {
    const digits = value.replace(/\D/g, '');
    return /^1?\d{10}$/.test(digits)
      ? digits.slice(-10).replace(/(\d{3})(\d{3})(\d{4})/, '($1) $2-$3')
      : value;
  }

  ngOnDestroy() {
    this.subscriptions.unsubscribe();
  }
}
