import { Test, TestingModule } from '@nestjs/testing';

import { AppController } from './app.controller';
import { AppService, AppVersionInfo } from './app.service';
import { ReferenceService } from '@faith-giving/faith-giving.service';

describe('AppController', () => {
  let app: TestingModule;
  let appController: AppController;
  const references = [{ id: 'reference-1' }];
  const findForGiving = jest.fn().mockResolvedValue(references);
  const version: AppVersionInfo = {
    service: 'faith-giving-api',
    version: '1.0.4',
    buildVersion: '1.0.4-build.1234567890',
    buildNumber: '1234567890',
    buildDate: '2026-08-07T00:00:00Z',
    environment: 'production',
  };

  beforeAll(async () => {
    app = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        {
          provide: AppService,
          useValue: {
            getVersion: jest.fn().mockReturnValue(version),
          },
        },
        {
          provide: ReferenceService,
          useValue: {
            findForGiving,
          },
        },
      ],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  it('returns public status without disclosing administrator contacts', () => {
    expect(appController.getData()).toEqual({ status: 'ok' });
  });

  it('returns reference data from the reference service', async () => {
    await expect(appController.getReferenceData()).resolves.toEqual(references);
    expect(findForGiving).toHaveBeenLastCalledWith(false);
    await expect(appController.getReferenceData('true')).resolves.toEqual(references);
    expect(findForGiving).toHaveBeenLastCalledWith(true);
  });

  it('returns deployed API version metadata', () => {
    expect(appController.getVersion()).toEqual(version);
  });
});
