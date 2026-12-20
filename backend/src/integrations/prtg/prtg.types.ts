export interface PrtgAlarmSensor {
  objid: number;
  name: string;
  deviceObjid: number;
  deviceName: string;
  group: string;
  probeObjid: number;
  probeName: string;
  statusRaw: number;
  message: string;
  lastValue: string;
  downSince: string | null;
  tags: string[];
}

export interface PrtgProbe {
  objid: number;
  name: string;
  connected: boolean;
}
