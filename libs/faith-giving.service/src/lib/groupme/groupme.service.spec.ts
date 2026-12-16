import { ConfigService } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';
import { Test, TestingModule } from '@nestjs/testing';
import { GroupmeService } from './groupme.service';

describe('GroupmeService', () => {
  let service: GroupmeService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GroupmeService,
        { provide: ConfigService, useValue: { get: jest.fn() } },
        { provide: HttpService, useValue: { post: jest.fn() } },
      ],
    }).compile();

    service = module.get<GroupmeService>(GroupmeService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
