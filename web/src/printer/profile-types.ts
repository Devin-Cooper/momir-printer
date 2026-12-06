import type { GattServer } from './gatt';

export interface SendProfile {
  chunkSize: number;
  chunksPerBurst: number;
  burstDelay: number;
}

export interface PrinterProfile {
  family: string;
  printWidth: number;
  initCommands: Uint8Array;
  finishCommands: Uint8Array;
  sendProfile: SendProfile | null;
}

export interface PrinterProtocol {
  readonly profile: PrinterProfile;
  connect(server: GattServer, deviceName: string): Promise<void>;
  disconnect(): Promise<void>;
  handleDisconnect(): void;
  printImage(image: HTMLCanvasElement): Promise<void>;
}

export interface PrinterProtocolProvider {
  readonly profiles: Readonly<Record<string, PrinterProfile>>;
  readonly defaultProfile?: PrinterProfile;
  readonly deviceNamePrefixes: readonly string[];
  readonly optionalServices: readonly string[];
  detectProfile(deviceName: string): PrinterProfile | null;
  createProtocol(profile: PrinterProfile): PrinterProtocol;
}
