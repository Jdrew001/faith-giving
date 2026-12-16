import { Component, Input } from '@angular/core';
import type { GiftAmounts } from '@faith-giving/faith-giving.model';

@Component({
  selector: 'faith-giving-report-header',
  templateUrl: './report-header.component.html',
  styleUrls: ['./report-header.component.css'],
})
export class ReportHeaderComponent {
  @Input() directory = false;
  @Input() donorCount?: number;
  @Input() giftCount?: number;
  @Input() totals?: GiftAmounts;
  @Input() calculatedCount?: number;
  @Input() failed = false;
}
