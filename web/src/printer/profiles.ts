import { PhomemoProtocol } from './phomemo';
import type { PrinterProfile, PrinterProtocolProvider } from './profile-types';

export type PrinterFamily = string;
export type { PrinterProfile } from './profile-types';

const PRINTER_PROTOCOLS: readonly PrinterProtocolProvider[] = [
  PhomemoProtocol,
];

export const PROFILES: Readonly<Record<string, PrinterProfile>> = Object.assign(
  {},
  ...PRINTER_PROTOCOLS.map(protocol => protocol.profiles),
);
export const PRINTER_FAMILIES: readonly PrinterFamily[] = Object.keys(PROFILES);

function getDefaultProfile(): PrinterProfile {
  for (const protocol of PRINTER_PROTOCOLS) {
    if (protocol.defaultProfile) return protocol.defaultProfile;
  }
  throw new Error('No default printer profile is registered');
}

export function detectPrinterProfile(deviceName: string): PrinterProfile {
  for (const protocol of PRINTER_PROTOCOLS) {
    const profile = protocol.detectProfile(deviceName);
    if (profile) return profile;
  }
  return getDefaultProfile();
}
