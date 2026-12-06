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

export interface PrinterProtocolProvider {
  readonly profiles: Readonly<Record<string, PrinterProfile>>;
  readonly defaultProfile?: PrinterProfile;
  detectProfile(deviceName: string): PrinterProfile | null;
}
