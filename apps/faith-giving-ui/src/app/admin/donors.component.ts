import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { catchError, EMPTY, of, Subject, switchMap, timer } from 'rxjs';
import type { DonorDirectoryPage } from '@faith-giving/faith-giving.model';
import { AdminApi } from './admin-api.service';
import { displayPhone, initials, restoreScroll } from './donor-display';

@Component({
  selector: 'faith-giving-donors',
  templateUrl: './donors.component.html',
  styleUrls: ['./report.css', './donors.component.css'],
})
export class DonorsComponent implements OnChanges, OnDestroy {
  @Input() profileId?: string;
  @Output() authorized = new EventEmitter<void>();
  @Output() expired = new EventEmitter<void>();
  readonly displayPhone = displayPhone;
  readonly initials = initials;
  search = '';
  page = 1;
  data?: DonorDirectoryPage;
  failed = false;
  private returning?: { id: string; scroll: number };
  private frame?: number;
  private changes = new Subject<number>();
  private subscription = this.changes
    .pipe(
      switchMap((delay) =>
        (delay ? timer(delay) : of(0)).pipe(
          switchMap(() =>
            this.profileId !== undefined
              ? EMPTY
              : this.api.donors(this.search, this.page)
          ),
          catchError((err: HttpErrorResponse) => {
            if (err.status === 401 || err.status === 403) this.expired.emit();
            else this.failed = true;
            return EMPTY;
          })
        )
      )
    )
    .subscribe((result) => {
      this.authorized.emit();
      if (!result.rows.length && this.page > 1) {
        this.load(Math.max(1, Math.ceil(result.count / result.pageSize)));
        return;
      }
      this.data = result;
      const back = this.returning;
      if (back) {
        this.frame = requestAnimationFrame(() => {
          const link = document.getElementById('profile-' + back.id);
          restoreScroll(back.scroll);
          (link || document.getElementById('directory-search'))?.focus({
            preventScroll: !!link,
          });
          this.returning = undefined;
        });
      }
    });

  constructor(private api: AdminApi) {}

  get pageCount() {
    return this.data ? Math.ceil(this.data.count / this.data.pageSize) : 0;
  }

  ngOnChanges() {
    this.load(this.page);
  }

  load(page = 1, delay = 0) {
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    this.page = page;
    this.data = undefined;
    this.failed = false;
    this.changes.next(delay);
  }

  updateSearch(value: string) {
    this.returning = undefined;
    this.search = value;
    this.load(1, value ? 300 : 0);
  }

  remember(id: string) {
    this.returning = { id, scroll: window.scrollY };
  }

  open(event: MouseEvent, id: string) {
    if (
      (event.target as HTMLElement).closest('a') ||
      window.getSelection()?.toString()
    )
      return;
    this.remember(id);
    window.location.hash = '/donors/' + id;
  }

  ngOnDestroy() {
    this.subscription.unsubscribe();
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
  }
}
