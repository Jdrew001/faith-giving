import {
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  ViewChild,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Subscription } from 'rxjs';
import type { DonorProfile } from '@faith-giving/faith-giving.model';
import { AdminApi } from './admin-api.service';
import { displayPhone, initials, restoreScroll } from './donor-display';

@Component({
  selector: 'faith-giving-donor-profile',
  templateUrl: './donor-profile.component.html',
  styleUrls: ['./donor-profile.component.css'],
})
export class DonorProfileComponent implements OnChanges, OnDestroy {
  @Input() id = '';
  @Output() authorized = new EventEmitter<void>();
  @Output() expired = new EventEmitter<void>();
  @ViewChild('heading') set heading(
    element: ElementRef<HTMLElement> | undefined
  ) {
    if (element) {
      element.nativeElement.focus({ preventScroll: true });
      // Wait for the directory's focused row to leave the layout before positioning the new view.
      this.frame = requestAnimationFrame(() => restoreScroll(0));
    }
  }
  readonly initials = initials;
  readonly displayPhone = displayPhone;
  profile?: DonorProfile;
  error?: 'missing' | 'failed';
  private request?: Subscription;
  private frame?: number;

  constructor(private api: AdminApi) {}

  ngOnChanges() {
    this.load();
  }

  load() {
    this.request?.unsubscribe();
    this.profile = undefined;
    this.error = undefined;
    if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(this.id)) {
      this.error = 'missing';
      return;
    }
    this.request = this.api.donor(this.id).subscribe({
      next: (profile) => {
        this.authorized.emit();
        if (profile.id.toLowerCase() === this.id.toLowerCase())
          this.profile = profile;
        else this.error = 'missing';
      },
      error: (err: HttpErrorResponse) => {
        if (err.status === 401 || err.status === 403) this.expired.emit();
        else this.error = err.status === 404 ? 'missing' : 'failed';
      },
    });
  }

  ngOnDestroy() {
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    this.request?.unsubscribe();
  }
}
