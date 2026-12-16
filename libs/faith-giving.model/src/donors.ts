import type { GiftAmounts } from './ledger';

export type DonorStatus =
  | 'First-Time Donor'
  | 'Recurring Tither'
  | 'Repeat Donor';

export interface DonorSummary {
  id: string;
  donor: string;
  email: string;
  phone: string;
  lastGift: string;
  status: DonorStatus;
  giftCount: number;
  totals: GiftAmounts;
  calculatedCount: number;
}

export interface DonorDirectoryPage {
  rows: DonorSummary[];
  count: number;
  page: number;
  pageSize: number;
  giftCount: number;
  totals: GiftAmounts;
  calculatedCount: number;
}

export interface DonorProfile extends DonorSummary {
  firstGift: string;
  topFund: string | null;
  averageGift: number;
  coveredPercent: number;
  tithePercent: number;
  offeringPercent: number;
}
