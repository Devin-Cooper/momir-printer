import {
  CMD_FIN_M02,
  FIN_M04,
  INIT_M02,
  INIT_M04,
  SEND_PROFILES,
  type SendProfile,
} from './phomemo';

export type PrinterFamily = 'M02' | 'M02S' | 'M04S' | 'Unknown';

export interface PrinterProfile {
  family: PrinterFamily;
  printWidth: number;
  initCommands: Uint8Array;
  finishCommands: Uint8Array;
  sendProfile: SendProfile | null;
}

const PROFILES: Record<PrinterFamily, PrinterProfile> = {
  M02: {
    family: 'M02',
    printWidth: 384,
    initCommands: INIT_M02,
    finishCommands: CMD_FIN_M02,
    sendProfile: SEND_PROFILES.M02,
  },
  M02S: {
    family: 'M02S',
    printWidth: 576,
    initCommands: INIT_M02,
    finishCommands: CMD_FIN_M02,
    sendProfile: SEND_PROFILES.M02S,
  },
  M04S: {
    family: 'M04S',
    printWidth: 1232,
    initCommands: INIT_M04,
    finishCommands: FIN_M04,
    sendProfile: SEND_PROFILES.M04S,
  },
  Unknown: {
    family: 'Unknown',
    printWidth: 576,
    initCommands: INIT_M02,
    finishCommands: CMD_FIN_M02,
    sendProfile: SEND_PROFILES.M02S,
  },
};

export function detectPrinterProfile(deviceName: string): PrinterProfile {
  const name = deviceName.toUpperCase();
  if (name.includes('M04')) return PROFILES.M04S;
  if (name.includes('M02S') || name.includes('M02 PRO')) return PROFILES.M02S;
  if (name.includes('T02') || name.includes('M02')) return PROFILES.M02;
  return PROFILES.Unknown;
}
