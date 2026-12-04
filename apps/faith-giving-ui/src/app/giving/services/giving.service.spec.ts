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

  it.each([
    ['8', 8],
    ['999', null],
    [null, null],
  ])('selects only a listed project for link ID %s', (projectId, expectedCategory) => {
    const flow = TestBed.inject(GivingFlowService);
    flow.projectsMode = true;
    flow.prefillProjectId = projectId;
    const form = TestBed.inject(GivingFormService);
    const http = TestBed.inject(HttpTestingController);
    form.createGivingForm(true);

    service.getCategoryReferenceData(true);
    const reference = http.expectOne(request => request.params.get('projects') === 'true');
    const firstGift = form.offerings.at(0);
    expect(firstGift.get('category').value).toBeNull();
    reference.flush([{ id: 8, label: 'Guatemalan Church', activeInd: 'A', disabled: false }]);

    expect(firstGift.get('category').value).toBe(expectedCategory);
    expect(firstGift.get('amount').value).toBe('$0.00');
    expect(service.categories[0].disabled).toBe(expectedCategory === 8);
    http.verify();
  });

  it.each([
    ['new', null],
    ['saved', null],
    ['new', '20'],
  ])('submits project allocations with a %s card and linked project %s', async (card, projectId) => {
    const flow = TestBed.inject(GivingFlowService);
    flow.projectsMode = true;
    flow.prefillProjectId = projectId;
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
    expect(form.offerings.at(0).value).toMatchObject({
      category: projectId ? 20 : null,
      amount: '$0.00',
    });
    service.stopWatchingGiftAmounts();
    http.verify();
  });
});
