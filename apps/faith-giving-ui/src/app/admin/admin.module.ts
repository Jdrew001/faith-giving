import { ReportHeaderComponent } from './report-header.component';
import { DonorProfileComponent } from './donor-profile.component';
import { DonorsComponent } from './donors.component';
import { LedgerComponent } from './ledger.component';
import { NgModule } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { FormsModule } from '@angular/forms';
import { HttpClientModule } from '@angular/common/http';
import { AdminComponent } from './admin.component';

@NgModule({
  imports: [BrowserModule, FormsModule, HttpClientModule],
  declarations: [
    AdminComponent,
    LedgerComponent,
    DonorsComponent,
    DonorProfileComponent,
    ReportHeaderComponent,
  ],
  bootstrap: [AdminComponent],
})
export class AdminModule {}
