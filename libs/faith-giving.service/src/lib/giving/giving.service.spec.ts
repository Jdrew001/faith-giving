import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { GivingMapperService } from '@faith-giving/faith-giving.mapper';
import { Giving, Individual, Offering, PaymentDTO } from '@faith-giving/faith-giving.model';
import { EmailService } from '../email/email.service';
import { IndividualService } from '../individual/individual.service';
import { PaymentMethodService } from '../payment-method/payment-method.service';
import { ReferenceService } from '../reference/reference.service';
import { StripeService } from '../stripe/stripe.service';
import { UserService } from '../user/user.service';
import { GivingService } from './giving.service';

jest.mock('@faith-giving/faith-giving.service', () => ({ Utils: { formatDate: jest.fn() } }));

describe('GivingService', () => {
  let service: GivingService;
  const individual = { id: 'donor-id', stripeCustomerId: 'cus_test' };
  const stripe = {
    getOrCreateCustomer: jest.fn().mockResolvedValue(individual.stripeCustomerId),
    getPaymentMethodCustomerId: jest.fn().mockResolvedValue(individual.stripeCustomerId),
    submitPayment: jest.fn().mockImplementation(async (_payment, total) => ({
      status: 'succeeded', id: 'pi_test', amount_received: Math.round(total * 100),
    })),
  };
  const save = jest.fn();
  const sendEmailToTemplate = jest.fn();
  const funds = [
    { id: 1, label: 'General Offering', isProject: false, activeInd: 'A', disabled: false },
    { id: 10, label: 'Food pantry', isProject: true, activeInd: 'A', disabled: false },
    { id: 11, label: 'Other', isProject: true, activeInd: 'A', disabled: false },
    { id: 12, label: 'Inactive project', isProject: true, activeInd: 'I', disabled: false },
    { id: 13, label: 'Disabled project', isProject: true, activeInd: 'A', disabled: true },
  ];
  const gift = (category: number, amount = 25) => ({ category, amount, other: '' });

  function makePayment(offerings = [gift(10)], tithe = 0): PaymentDTO {
    return {
      projects: true,
      paymentMethodId: 'pm_test',
      giveDetails: {
        email: 'donor@example.test', firstName: 'Alex', lastName: 'Donor', phone: '5555550100',
        tithe, offerings, feeCovered: true,
      },
    };
  }

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GivingService,
        GivingMapperService,
        { provide: StripeService, useValue: stripe },
        { provide: EmailService, useValue: { sendEmailToTemplate } },
        { provide: UserService, useValue: { findAdmins: jest.fn().mockResolvedValue([{ email: 'admin@example.test' }]) } },
        { provide: getRepositoryToken(Giving), useValue: { save } },
        { provide: getRepositoryToken(Offering), useValue: {} },
        { provide: getRepositoryToken(Individual), useValue: {} },
        { provide: ReferenceService, useValue: { findAll: jest.fn().mockResolvedValue(funds) } },
        { provide: IndividualService, useValue: {
          findIndividualByPhone: jest.fn().mockResolvedValue(individual),
          findIndividualByNameEmailPhone: jest.fn().mockResolvedValue(individual),
        } },
        { provide: PaymentMethodService, useValue: {} },
      ],
    }).compile();

    service = module.get<GivingService>(GivingService);
  });

  it.each(['canceled', 'requires_payment_method', 'requires_action', 'processing'])(
    'keeps %s payments out of saved gifts and donor totals', async status => {
      stripe.submitPayment.mockResolvedValueOnce({ status });
      await expect(service.submitPayment(makePayment())).resolves.toBeNull();
      expect(save).not.toHaveBeenCalled();
      expect(sendEmailToTemplate).not.toHaveBeenCalled();
    }
  );

  it.each([true, false])('records projects and names them on receipts with savePaymentMethod=%s', async savePaymentMethod => {
    const payment = makePayment([gift(10, 25), gift(11, 10)]);
    payment.savePaymentMethod = savePaymentMethod;
    await service.submitPayment(payment);

    expect(stripe.submitPayment).toHaveBeenCalledWith(payment, 36.07, 'cus_test', savePaymentMethod);
    expect(save).toHaveBeenCalledWith(expect.objectContaining({
      tithe: 0, paidCents: 3607, coveredFeeCents: 107, paymentIntentId: 'pi_test',
      offerings: [expect.objectContaining({ type: 10, amount: 25 }), expect.objectContaining({ type: 11, amount: 10 })],
    }));
    await new Promise(resolve => setImmediate(resolve));
    expect(sendEmailToTemplate.mock.calls.map(call => [call[0], call[3].offerings])).toEqual([
      ['admin@example.test', [{ label: 'Food pantry', amount: '25.00' }, { label: 'Other', amount: '10.00' }]],
      ['donor@example.test', [{ label: 'Food pantry', amount: '25.00' }, { label: 'Other', amount: '10.00' }]],
    ]);
  });

  it.each([
    ['a regular offering', makePayment([gift(1)])],
    ['a mixed gift', makePayment([gift(10), gift(1)])],
    ['a retired project', makePayment([gift(12)])],
    ['a disabled project', makePayment([gift(13)])],
    ['an unknown project', makePayment([gift(999)])],
    ['a zero amount', makePayment([gift(10, 0)])],
    ['a fractional cent', makePayment([gift(10, 1.001)])],
    ['a tithe', makePayment([gift(10)], 25)],
    ['an empty list', makePayment([])],
    ['a project submitted through standard giving', { ...makePayment(), projects: undefined }],
  ])('rejects %s before reaching Stripe', async (_scenario, payment) => {
    await expect(service.submitPayment(payment)).rejects.toHaveProperty('status', 400);
    expect(stripe.getOrCreateCustomer).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });

  it('accepts a legacy tithe and offering payment', async () => {
    const { giveDetails, paymentMethodId } = makePayment([gift(1)], 25);
    await service.submitPayment({ giveDetails, paymentMethodId });
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ tithe: 25 }));
  });
});
