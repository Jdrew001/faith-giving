import type {
  DonorDirectoryPage,
  DonorProfile,
  LedgerPage,
  LedgerScope,
} from '@faith-giving/faith-giving.model';
import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BaseConstants } from '../utils/base.constants';

@Injectable({ providedIn: 'root' })
export class AdminApi {
  private readonly base =
    (process.env['NODE_ENV'] === 'development'
      ? BaseConstants.DEV_URL
      : BaseConstants.PROD_URL) + 'api/admin/';
  constructor(private http: HttpClient) {}

  donors(search: string, page: number) {
    return this.http.get<DonorDirectoryPage>(this.base + 'donors', {
      params: { search, page },
      withCredentials: true,
    });
  }

  donor(id: string) {
    return this.http.get<DonorProfile>(
      this.base + 'donors/' + encodeURIComponent(id),
      {
        withCredentials: true,
      }
    );
  }

  donations(scope: LedgerScope, page: number) {
    return this.http.get<LedgerPage>(this.base + 'donations', {
      params: { ...scope, page },
      withCredentials: true,
    });
  }

  export(scope: LedgerScope) {
    return this.http.get(this.base + 'donations/export', {
      params: { ...scope },
      responseType: 'blob',
      observe: 'response',
      withCredentials: true,
    });
  }

  session() {
    return this.http.get<{ remainingMs: number }>(this.base + 'auth/session', {
      withCredentials: true,
    });
  }

  request(phone: string) {
    return this.http.post(
      this.base + 'auth/requestOtp',
      { phone },
      { withCredentials: true }
    );
  }

  verify(phone: string, code: string) {
    return this.http.post<{ remainingMs: number }>(
      this.base + 'auth/verifyOtp',
      { phone, code },
      { withCredentials: true }
    );
  }

  signOut() {
    return this.http.post(
      this.base + 'auth/signOut',
      {},
      { withCredentials: true }
    );
  }
}
