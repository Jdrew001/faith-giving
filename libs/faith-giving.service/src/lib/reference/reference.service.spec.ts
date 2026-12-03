import { OfferingType } from '@faith-giving/faith-giving.model';
import { Repository } from 'typeorm';
import { ReferenceService } from './reference.service';

jest.mock('@faith-giving/faith-giving.service', () => ({ Utils: { formatDate: jest.fn() } }));

describe('ReferenceService', () => {
  it('separates regular funds from active projects and keeps historical reference data', async () => {
    const funds: OfferingType[] = [
      { id: 30, label: 'Retired project', isProject: true, activeInd: 'I', disabled: false },
      { id: 12, label: 'Food pantry', isProject: true, activeInd: 'A', disabled: false },
      { id: 21, label: 'Disabled project', isProject: true, activeInd: 'A', disabled: true },
      { id: 10, label: 'Playground', isProject: true, activeInd: 'A', disabled: false },
      { id: 1, label: 'General Offering', isProject: false, activeInd: 'A', disabled: false },
    ];
    const repository = { find: jest.fn().mockResolvedValue(funds) };
    const service = new ReferenceService(repository as unknown as Repository<OfferingType>);

    expect(await service.findForGiving(false)).toEqual([
      { id: 1, label: 'General Offering', activeInd: 'A', disabled: false },
    ]);
    expect(await service.findForGiving(true)).toEqual([
      { id: 10, label: 'Playground', activeInd: 'A', disabled: false },
      { id: 12, label: 'Food pantry', activeInd: 'A', disabled: false },
    ]);
    expect((await service.findAll()).map(fund => fund.id)).toEqual([1, 10, 12, 21, 30]);
  });
});
