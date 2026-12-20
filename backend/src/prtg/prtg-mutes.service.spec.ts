import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { PrtgMutesService } from './prtg-mutes.service';
import { PrtgMutedSensor } from './entities/prtg-muted-sensor.entity';

describe('PrtgMutesService', () => {
  let service: PrtgMutesService;
  let repo: { find: jest.Mock; findOne: jest.Mock; save: jest.Mock; delete: jest.Mock; create: jest.Mock };

  beforeEach(async () => {
    repo = {
      find: jest.fn(),
      findOne: jest.fn(),
      save: jest.fn((e) => Promise.resolve(e)),
      delete: jest.fn(),
      create: jest.fn((e) => e),
    };
    const module = await Test.createTestingModule({
      providers: [PrtgMutesService, { provide: getRepositoryToken(PrtgMutedSensor), useValue: repo }],
    }).compile();
    service = module.get(PrtgMutesService);
  });

  it('mute creates a row', async () => {
    repo.findOne.mockResolvedValue(null);
    const r = await service.mute(5, 'Ping', 'SRV1', 'ruido', 'u1');
    expect(r).toMatchObject({ sensorObjid: 5, sensorName: 'Ping', deviceName: 'SRV1', reason: 'ruido', mutedBy: 'u1' });
  });

  it('mute twice updates the same row without duplicating', async () => {
    const existing = { sensorObjid: 5, sensorName: 'Ping', deviceName: 'SRV1', reason: null, mutedBy: 'u1' };
    repo.findOne.mockResolvedValue(existing);
    await service.mute(5, 'Ping2', 'SRV1', 'otro', 'u2');
    expect(repo.create).not.toHaveBeenCalled();
    expect(repo.save).toHaveBeenCalledWith(expect.objectContaining({ sensorObjid: 5, sensorName: 'Ping2', reason: 'otro', mutedBy: 'u2' }));
  });

  it('mute stores null reason when omitted', async () => {
    repo.findOne.mockResolvedValue(null);
    const r = await service.mute(5, 'Ping', 'SRV1', undefined, 'u1');
    expect(r.reason).toBeNull();
  });

  it('unmute deletes by sensor objid', async () => {
    await service.unmute(5);
    expect(repo.delete).toHaveBeenCalledWith({ sensorObjid: 5 });
  });

  it('mutedIds returns a set of objids', async () => {
    repo.find.mockResolvedValue([{ sensorObjid: 1 }, { sensorObjid: 2 }]);
    expect(await service.mutedIds()).toEqual(new Set([1, 2]));
  });
});
