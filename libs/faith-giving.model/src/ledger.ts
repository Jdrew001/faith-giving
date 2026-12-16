export type GiftType = 'all' | 'tithing' | 'offerings';

export interface LedgerScope {
  search: string;
  type: GiftType;
}

export interface GiftAmounts {
  tithe: number;
  offering: number;
  fee: number;
  paid: number;
}

export interface LedgerRow extends GiftAmounts {
  id: string;
  date: string;
  donor: string;
  email: string;
  phone: string;
  funds: string;
  calculated: boolean;
}

export interface LedgerPage {
  rows: LedgerRow[];
  totals: GiftAmounts;
  count: number;
  calculatedCount: number;
  page: number;
  pageSize: number;
}
