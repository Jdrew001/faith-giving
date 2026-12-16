import { Test, TestingModule } from '@nestjs/testing';
import { StripeService } from './stripe.service';

describe('StripeService', () => {
  let service: StripeService;

  afterEach(() => jest.restoreAllMocks());

  beforeEach(async () => {
    jest.spyOn(StripeService.prototype, 'stripeKey', 'get').mockReturnValue('sk_test_fixture');
    const module: TestingModule = await Test.createTestingModule({
      providers: [StripeService],
    }).compile();

    service = module.get<StripeService>(StripeService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
