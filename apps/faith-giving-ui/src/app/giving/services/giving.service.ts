import { ElementRef, Injectable } from '@angular/core';
import { BaseService } from '../../utils/base.service';
import { HttpClient } from '@angular/common/http';
import { Reference } from '../models/reference.model';
import { catchError, debounceTime, firstValueFrom, merge, of, Subscription, tap } from 'rxjs';
import { GiveConstants } from '../giving.constants';
import { GrowlService } from '../../core/growl.service';
import { PaymentIntent, UserDetails } from '../models/giving.model';
import { GivingFormService } from './giving-form.service';
import { FormArray } from '@angular/forms';
import { CookieService } from 'ngx-cookie-service';
import { GivingFlowService } from '../../core/services/giving-flow.service';

@Injectable()
export class GivingService extends BaseService {

  private _categories: Reference[] = [];
  get categories() { return this._categories; }
  set categories(value) { this._categories = value; }
  referenceStatus: 'loading' | 'ready' | 'error' = 'loading';
  get projectsAvailable() {
    return this.referenceStatus === 'ready' && this.categories.length > 0;
  }
  get linkedProject() {
    const projectId = this.flow.prefillProjectId;
    if (!this.flow.projectsMode || !projectId) return undefined;
    return this.categories.find(({ id }) => String(id) === projectId);
  }

  private _paymentIntent: PaymentIntent;
  get paymentIntent() { return this._paymentIntent; }
  set paymentIntent(value) { this._paymentIntent = value; }

  private _individualInfo: UserDetails;
  get individualInfo() { return this._individualInfo; }
  set individualInfo(value) { this._individualInfo = value; }

  private _userEdit: boolean = true;
  get userEdit() { return this._userEdit; }
  set userEdit(value) { this._userEdit = value; }

  activeIndex = 0;
  formSubmitted = false;
  requestInit = false;
  refreshingProjectTotal = false;
  giveTotal = 0;
  private amountChanges?: Subscription;
  private totalRequest?: Subscription;
  confirmationDetails: { total: number; date: Date; paymentMethod: string; items: { label: string; amount: number }[]; feeCovered: boolean; feeAmount: number } | null = null;

  constructor(
    private http: HttpClient,
    protected override growlService: GrowlService,
    private formService: GivingFormService,
    private cookieService: CookieService,
    private flow: GivingFlowService
  ) {
    super(growlService);
  }

  fetchIndividual() {
    const url = this.getApiUrl(GiveConstants.FETCH_INDIVIDUAL);
    this.http.get(url, { withCredentials: true })
      .subscribe((result: {success: boolean, data: UserDetails}) => {
        if (!result.data) return;
        this.individualInfo = result.data;
        this.userEdit = false;
        this.formService.updateUserFields(this.individualInfo);
      });
  }

  fetchIndividualAsPromise(): Promise<UserDetails | null> {
    const url = this.getApiUrl(GiveConstants.FETCH_INDIVIDUAL);
    return new Promise(resolve => {
      this.http.get<{success: boolean, data: UserDetails}>(url, { withCredentials: true })
        .subscribe({
          next: result => {
            if (result?.data) {
              this.individualInfo = result.data;
              this.userEdit = false;
              resolve(result.data);
            } else {
              resolve(null);
            }
          },
          error: () => resolve(null)
        });
    });
  }

  fetchPaymentMethods() {
    const url = this.getApiUrl(GiveConstants.PAYMENT_METHODS);
    return this.http.get<{success: boolean, data: any[]}>(url, { withCredentials: true });
  }

  deletePaymentMethod(id: string) {
    const url = this.getApiUrl(`${GiveConstants.PAYMENT_METHODS}/${id}`);
    return this.http.delete<{success: boolean}>(url, { withCredentials: true });
  }

  generatePaymentIntent(body: any) {
    const url = this.getApiUrl(GiveConstants.GIVE_PAYMENT_INTENT_PATH);
    this.http.post(url, body)
      .pipe(catchError((err) => this.handleError(err)))
      .subscribe((result: PaymentIntent) => {
        this.paymentIntent = result;
        this.activeIndex = 1;
      });
  }

  async createPaymentMethod(stripe, number: ElementRef, zipCode: string | number) {
    return await stripe.createPaymentMethod(this.generateBodyForPaymentMethod(number, zipCode));
  }

  async submitPayment(stripe, element: ElementRef, zipCode: string | number, savePaymentMethod?: boolean) {
    this.requestInit = true;
    const result = await this.createPaymentMethod(stripe, element, zipCode);
    if (!result?.paymentMethod) {
      this.requestInit = false;
      this.growlService.showErrorMessage('There was a problem with your payment method. Please try again.');
      return;
    }

    const { id, card } = result.paymentMethod;
    const paymentLabel = card?.last4 ? `•••• ${card.last4}` : 'Card';
    this.processPayment(id, savePaymentMethod, paymentLabel);

  }

  async submitPaymentWithSavedMethod(paymentMethodId: string, savePaymentMethod?: boolean, paymentLabel = 'Saved card') {
    this.requestInit = true;
    this.processPayment(paymentMethodId, savePaymentMethod, paymentLabel);
  }

  getCategoryReferenceData(projects = false) {
    this.referenceStatus = 'loading';
    this.categories = [];
    const url = this.getApiUrl(GiveConstants.GIVE_REFERENCE_PATH);
    this.http.get<Reference[]>(url, {
      params: projects ? { projects: 'true' } : {},
    }).subscribe({
      next: data => {
        this.categories = data;
        this.referenceStatus = 'ready';
        if (projects) {
          this.prefillProject();
          this.updateRefDataState();
        }
      },
      error: err => {
        this.referenceStatus = 'error';
        if (!projects) this.handleError(err);
      },
    });
  }

  private prefillProject() {
    const project = this.linkedProject;
    if (!project) return;
    this.formService.offerings.at(0)?.get('category')?.setValue(project.id, { emitEvent: false });
  }

  registerTitheOfferingChanges() {
    this.stopWatchingGiftAmounts();
    this.amountChanges = merge(
      this.formService.tithe.valueChanges,
      this.formService.offerings.valueChanges.pipe(tap(() => this.updateRefDataState())),
      this.formService.feeCovered.valueChanges
    ).pipe(
      tap(() => this.totalRequest?.unsubscribe()),
      debounceTime(800)
    ).subscribe(() => {
      if (!this.flow.projectsMode || (this.activeIndex === 0 && !this.refreshingProjectTotal)) {
        this.calculateTotal();
      }
    });
  }

  stopWatchingGiftAmounts() {
    this.amountChanges?.unsubscribe();
    this.totalRequest?.unsubscribe();
  }

  private calculateTotal() {
    this.totalRequest?.unsubscribe();
    this.totalRequest = this.requestTotal().subscribe({
      next: result => { if (result.success) this.giveTotal = Number(result.data); },
      error: err => console.error(err),
    });
  }

  async prepareProjectTotal(): Promise<boolean> {
    if (this.refreshingProjectTotal) return false;
    this.refreshingProjectTotal = true;
    this.totalRequest?.unsubscribe();
    try {
      const result = await firstValueFrom(this.requestTotal());
      const total = Number(result.data);
      if (!result.success || !Number.isFinite(total) || total <= 0) {
        this.growlService.showErrorMessage('We couldn’t calculate your gift total. Please try again.');
        return false;
      }
      this.giveTotal = total;
      return true;
    } catch {
      this.growlService.showErrorMessage('We couldn’t calculate your gift total. Please try again.');
      return false;
    } finally {
      this.refreshingProjectTotal = false;
    }
  }

  private requestTotal() {
    const { tithe, offerings, feeCovered } = this.convertStringValueToNumber(this.formService.givingForm.getRawValue());
    if (this.flow.projectsMode && !offerings.some(offering => offering.amount > 0)) {
      return of({ success: true, data: 0 });
    }
    const url = this.getApiUrl(GiveConstants.CALCULATE_TOTAL);
    return this.http.post<{ success: boolean; data: number | string }>(url, {
      tithe,
      offerings: offerings.map(({ amount }) => ({ amount })),
      feeCovered,
    });
  }

  updateRefDataState() {
    const selectedOfferingsArr = this.formService.offerings as FormArray;
    const selectedOfferings = selectedOfferingsArr.value as Array<{category: number}>;
    this.categories.forEach(category => {
      const selected = selectedOfferings.some(offering => offering.category === category.id);
      category.disabled = selected && (this.flow.projectsMode || category.label !== 'Other');
    });

    this.formService.givingForm.updateValueAndValidity();
  }

  convertToNumber(value: string | null) {
    return parseFloat(value?.replace(/[$,]/g, '') || '0');
  }

  private processPayment(paymentMethodId: string, savePaymentMethod: boolean | undefined, paymentLabel: string) {
    const body = {
      paymentMethodId,
      giveDetails: this.convertStringValueToNumber(this.formService.givingForm.getRawValue()),
      savePaymentMethod,
      ...(this.flow.projectsMode ? { projects: true } : {}),
    };
    const url = this.getApiUrl(GiveConstants.GIVE_PAYMENT_PATH);
    this.http.post(url, body, { observe: 'response', withCredentials: true })
      .pipe(catchError((err) => {this.requestInit = false; return this.handleError(err)}))
      .subscribe((response: any) => {
        this.fetchIndividual();
        this.requestInit = false;
        this.handlePaymentSuccess(response?.body, paymentLabel);
      });
  }

  private generateBodyForPaymentMethod(number: ElementRef, zipCode: string | number) {
    return {
      type: 'card',
      card: number,
      billing_details: {
        email: this.formService.email.value,
        name: `${this.formService.firstName.value} ${this.formService.lastName.value}`,
        phone: this.formService.phone.value,
        address: {
          postal_code: zipCode
        }
      }
    }
  }

  private convertStringValueToNumber(rawValue) {
    let convertedTithe = this.flow.projectsMode ? 0 : this.convertToNumber(rawValue.tithe);
    let convertedOfferings = rawValue.offerings.map(val => {
      return {
        ...val,
        amount: this.convertToNumber(val.amount)
      }
    });

    return {
      ...rawValue,
      tithe: convertedTithe,
      offerings: convertedOfferings
    }
  }

  private buildConfirmationItems(giveDetails: any) {
    const items: { label: string; amount: number }[] = [];

    if (giveDetails.tithe > 0) {
      items.push({ label: 'Tithe', amount: giveDetails.tithe });
    }

    giveDetails.offerings?.forEach(offering => {
      if (offering.amount <= 0) return;
      const category = this.categories.find(item => item.id === offering.category);
      if (this.flow.projectsMode) {
        items.push({ label: category?.label || 'Project', amount: offering.amount });
        return;
      }
      const categoryLabel = category?.label || 'Offering';
      const label = categoryLabel === 'Other' && offering.other ? `Offering - ${offering.other}` : `Offering - ${categoryLabel}`;
      items.push({ label, amount: offering.amount });
    });

    return items;
  }

  getGiftItems() {
    const details = this.convertStringValueToNumber(this.formService.givingForm.getRawValue());
    return this.buildConfirmationItems(details);
  }

  private handlePaymentSuccess(result: any, paymentMethod: string) {
    if (result['success']) {
      const giveDetails = this.convertStringValueToNumber(this.formService.givingForm.getRawValue());
      const items = this.buildConfirmationItems(giveDetails);
      const subtotal = items.reduce((sum, item) => sum + item.amount, 0);

      this.confirmationDetails = {
        total: this.giveTotal,
        date: new Date(),
        paymentMethod,
        items,
        feeCovered: giveDetails.feeCovered,
        feeAmount: giveDetails.feeCovered ? +(this.giveTotal - subtotal).toFixed(2) : 0
      };
      this.formService.createGivingForm(this.flow.projectsMode, this.linkedProject?.id);
      if (this.flow.projectsMode) this.updateRefDataState();
      this.formService.givingForm.markAsPristine();
      this.formSubmitted = false;
      this.activeIndex = 2;
      this.giveTotal = 0;
      this.registerTitheOfferingChanges();
    } else {
      this.growlService.showErrorMessage('There was a problem with your giving. Please try again.');
    }
  }
}
