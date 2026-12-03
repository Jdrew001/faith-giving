import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { ReactiveFormsModule } from '@angular/forms';
import { CookieService } from 'ngx-cookie-service';
import { GivingFormService } from './giving-form.service';
import { GrowlService } from '../../core/growl.service';
import { TestBed } from '@angular/core/testing';

import { GivingService } from './giving.service';
import { GivingFlowService } from '../../core/services/giving-flow.service';

describe('GivingService', () => {
  let service: GivingService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule, ReactiveFormsModule],
      providers: [
        GivingService,
        GivingFormService,
        CookieService,
        { provide: GrowlService, useValue: { showErrorMessage: jest.fn() } },
      ],
    });
    service = TestBed.inject(GivingService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it.each(['new', 'saved'])('submits the project allocations with a %s card', async card => {
    TestBed.inject(GivingFlowService).projectsMode = true;
    const form = TestBed.inject(GivingFormService);
    const http = TestBed.inject(HttpTestingController);
    form.createGivingForm(true);
    form.offerings.at(0).patchValue({ category: 20, amount: '$25.00' });
    service.categories = [{ id: 20, label: 'Food Pantry', activeInd: 'A', disabled: false }];
    service.giveTotal = 25;

    if (card === 'new') {
      const stripe = { createPaymentMethod: jest.fn().mockResolvedValue({ paymentMethod: { id: 'pm_new' } }) };
      await service.submitPayment(stripe, null, '12345');
    } else {
      await service.submitPaymentWithSavedMethod('pm_saved');
    }

    const payment = http.expectOne(request => request.url.endsWith('/submitPayment'));
    expect(payment.request.body).toMatchObject({
      projects: true,
      paymentMethodId: `pm_${card}`,
      giveDetails: { tithe: 0, offerings: [{ category: 20, amount: 25 }] },
    });
    payment.flush({ success: true });
    http.expectOne(request => request.url.endsWith('/individualBySession')).flush({ success: true, data: null });
    expect(service.confirmationDetails?.items).toEqual([{ label: 'Food Pantry', amount: 25 }]);
    expect(form.offerings.length).toBe(1);
    expect(form.offerings.at(0).get('category').value).toBeNull();
    service.stopWatchingGiftAmounts();
    http.verify();
  });
});
