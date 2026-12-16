import { Test, TestingModule } from '@nestjs/testing';
import { IndividualController } from './individual.controller';

describe('IndividualController', () => {
  let controller: IndividualController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [IndividualController],
    })
      .useMocker(() => ({}))
      .compile();

    controller = module.get<IndividualController>(IndividualController);
  });

  it('does not accept a ledger session as a donor session', async () => {
    const request = {
      cookies: { faith_admin: 'admin' },
    } as unknown as import('express').Request;
    await expect(
      controller.fetchIndividualWithSession(request)
    ).resolves.toMatchObject({ success: false });
  });
});
