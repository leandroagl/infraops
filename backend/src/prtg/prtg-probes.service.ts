import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PrtgProbeClient } from './entities/prtg-probe-client.entity';
import { PrtgApiService } from '../integrations/prtg/prtg-api.service';
import { PrtgProbe } from '../integrations/prtg/prtg.types';

export interface PrtgProbeClientInfo {
  clientId: string;
  autoTicket: boolean;
  autoTicketSince: Date | null;
}

@Injectable()
export class PrtgProbesService {
  constructor(
    @InjectRepository(PrtgProbeClient)
    private readonly repo: Repository<PrtgProbeClient>,
    private readonly api: PrtgApiService,
  ) {}

  /** Probes en vivo de PRTG con el cliente al que están asignadas (null = libre). */
  async getAvailableProbes(): Promise<(PrtgProbe & { clientId: string | null })[]> {
    const [live, mapped] = await Promise.all([this.api.getProbes(), this.repo.find()]);
    const byObjid = new Map(mapped.map((m) => [m.probeObjid, m.clientId]));
    return live.map((p) => ({ ...p, clientId: byObjid.get(p.objid) ?? null }));
  }

  findAll(): Promise<PrtgProbeClient[]> {
    return this.repo.find();
  }

  async create(dto: { probeObjid: number; probeName: string; clientId: string }): Promise<PrtgProbeClient> {
    const existing = await this.repo.findOne({ where: { probeObjid: dto.probeObjid } });
    if (existing) throw new ConflictException('La probe ya está asignada a un cliente');
    return this.repo.save(
      this.repo.create({
        probeObjid: dto.probeObjid,
        probeName: dto.probeName,
        clientId: dto.clientId,
        autoTicket: false,
        autoTicketSince: null,
      }),
    );
  }

  async update(id: string, dto: { autoTicket?: boolean; clientId?: string }): Promise<PrtgProbeClient> {
    const existing = await this.repo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException('Probe no encontrada');
    const remapped = dto.clientId !== undefined && dto.clientId !== existing.clientId;
    if (dto.clientId !== undefined) existing.clientId = dto.clientId;
    if (dto.autoTicket !== undefined) {
      // Activar (o reactivar) resetea la ventana: no se ticketea el backlog. Desactivar conserva la fecha.
      if (dto.autoTicket && !existing.autoTicket) existing.autoTicketSince = new Date();
      existing.autoTicket = dto.autoTicket;
    }
    // Re-mapear a otro cliente con ticket automático activo tampoco ticketea lo que ya estaba en alarma.
    if (remapped && existing.autoTicket) existing.autoTicketSince = new Date();
    return this.repo.save(existing);
  }

  async remove(id: string): Promise<void> {
    const existing = await this.repo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException('Probe no encontrada');
    await this.repo.delete(id);
  }

  async clientByProbe(): Promise<Map<number, PrtgProbeClientInfo>> {
    const rows = await this.repo.find();
    return new Map(
      rows.map((r) => [r.probeObjid, { clientId: r.clientId, autoTicket: r.autoTicket, autoTicketSince: r.autoTicketSince }]),
    );
  }
}
