export interface PrtgProbeMapping {
  id: string;
  probeObjid: number;
  probeName: string;
  clientId: string;
  autoTicket: boolean;
  autoTicketSince: string | null;
  createdAt: string;
}

export interface AvailablePrtgProbe {
  objid: number;
  name: string;
  connected: boolean;
  /** Cliente al que ya está mapeado, o null. */
  clientId: string | null;
}

export interface CreatePrtgProbeRequest {
  probeObjid: number;
  probeName: string;
  clientId: string;
}

export interface UpdatePrtgProbeRequest {
  autoTicket?: boolean;
  clientId?: string;
}

export interface PrtgMute {
  sensorObjid: number;
  sensorName: string;
  deviceName: string;
  reason: string | null;
  /** Id de usuario (no se resuelve a nombre en esta pantalla). */
  mutedBy: string | null;
  mutedAt: string;
}
