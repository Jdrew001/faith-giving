import { Test } from '@nestjs/testing';
import { Response } from 'express';
import { GivingService } from '@faith-giving/faith-giving.service';
import { PaymentDTO } from '@faith-giving/faith-giving.model';
import { GivingController } from './giving.controller';

describe('GivingController', () => {
  const giving = {
    submitPayment: jest
      .fn()
      .mockResolvedValue({
        individual: { id: 'donor' },
        paymentIntentId: 'private',
      }),
    calculateTotal: jest.fn().mockReturnValue('10.52'),
  };
  let controller: GivingController;

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      controllers: [GivingController],
      providers: [{ provide: GivingService, useValue: giving }],
    })
      .useMocker(() => ({
        saveNewClientSession: jest.fn().mockResolvedValue({}),
        mapEntityToDTO: jest.fn().mockReturnValue({}),
        encrypt: jest.fn().mockReturnValue('encrypted'),
      }))
      .compile();
    controller = module.get(GivingController);
  });

  it('sets only the donor cookie and keeps payment metadata private', async () => {
    const res = {
      cookie: jest.fn(),
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
    const payment = { paymentMethodId: 'pm_test' } as PaymentDTO;
    await controller.submitPayment(payment, res as unknown as Response);
    expect(giving.submitPayment).toHaveBeenCalledWith(payment);
    expect(res.cookie).toHaveBeenCalledTimes(1);
    expect(res.cookie).toHaveBeenCalledWith(
      'client_data',
      'encrypted',
      expect.objectContaining({ httpOnly: true })
    );
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      message: 'Giving submitted successfully',
    });
  });

  it('returns the checkout total', () => {
    const gift = { tithe: 10, offerings: [], feeCovered: true };
    expect(controller.calculateTotal(gift)).toEqual({
      success: true,
      data: '10.52',
    });
    expect(giving.calculateTotal).toHaveBeenCalledWith(gift);
  });
});
