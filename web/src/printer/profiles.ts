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
export const DEVICE_NAME_FILTERS = PRINTER_PROTOCOLS.flatMap(protocol =>
  protocol.deviceNamePrefixes.map(namePrefix => ({ namePrefix })),
);
export const OPTIONAL_SERVICES = Array.from(new Set(
  PRINTER_PROTOCOLS.flatMap(protocol => protocol.optionalServices),
));

interface PrinterMatch {
  provider: PrinterProtocolProvider;
  profile: PrinterProfile;
}

function findPrinterMatch(deviceName: string): PrinterMatch {
  for (const protocol of PRINTER_PROTOCOLS) {
    const profile = protocol.detectProfile(deviceName);
    if (profile) return { provider: protocol, profile };
  }

  for (const provider of PRINTER_PROTOCOLS) {
    if (provider.defaultProfile) {
      return { provider, profile: provider.defaultProfile };
    }
  }
  throw new Error('No default printer profile is registered');
}

export function detectPrinterProfile(deviceName: string): PrinterProfile {
  return findPrinterMatch(deviceName).profile;
}

export function createPrinterProtocol(deviceName: string) {
  const { provider, profile } = findPrinterMatch(deviceName);
  return { profile, protocol: provider.createProtocol(profile) };
}
