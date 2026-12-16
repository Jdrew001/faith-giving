import { IndividualService } from '../individual/individual.service';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ClientSession } from '@faith-giving/faith-giving.model';
import { Test, TestingModule } from '@nestjs/testing';
import { ClientSessionService } from './client-session.service';

describe('ClientSessionService', () => {
  let service: ClientSessionService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ClientSessionService,
        { provide: getRepositoryToken(ClientSession), useValue: {} },
        { provide: IndividualService, useValue: {} },
      ],
    }).compile();

    service = module.get<ClientSessionService>(ClientSessionService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
