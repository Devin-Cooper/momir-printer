import { canvasToPackedBytes } from '../renderer';
import type { GattCharacteristic, GattServer } from './gatt';
import type {
  PrinterProfile,
  PrinterProtocol,
  SendProfile as PrinterSendProfile,
} from './profile-types';

export type SendProfile = PrinterSendProfile;

export const SEND_PROFILES: Record<'M02' | 'M02S' | 'M04S', PrinterSendProfile> = {
  M02: { chunkSize: 512, chunksPerBurst: 1, burstDelay: 50 },
  M02S: { chunkSize: 512, chunksPerBurst: 2, burstDelay: 50 },
  M04S: { chunkSize: 205, chunksPerBurst: 3, burstDelay: 50 },
};

const SERVICE_UUID = '0000ff00-0000-1000-8000-00805f9b34fb';
const WRITE_UUID = '0000ff02-0000-1000-8000-00805f9b34fb';
const MAX_LINES_PER_BLOCK = 255;
export const POST_PRINT_DELAY = 2000;

export const CMD_FIN_M02 = new Uint8Array([
  0x1b, 0x64, 0x02, 0x1b, 0x64, 0x02, 0x1f, 0x11, 0x08,
  0x1f, 0x11, 0x0e, 0x1f, 0x11, 0x07, 0x1f, 0x11, 0x09,
]);

export const INIT_M02 = new Uint8Array([
  0x1b, 0x40, 0x1f, 0x11, 0x02, 0x04, 0x1b, 0x61, 0x01,
  0x1f, 0x11, 0x24, 0x00,
]);

export const INIT_M04 = new Uint8Array([
  0x1f, 0x11, 0x02, 0x04, 0x1f, 0x11, 0x37, 0x96,
  0x1f, 0x11, 0x0b, 0x1f, 0x11, 0x35, 0x00,
]);

export const FIN_M04 = new Uint8Array([0x1b, 0x64, 0x02]);

export function buildPrintCommands(
  packedBytes: Uint8Array,
  height: number,
  bytesPerLine: number,
  initCommands: Uint8Array,
  finishCommands: Uint8Array,
): Uint8Array {
  const commands: number[] = [...initCommands];
  let offset = 0;
  while (offset < height) {
    const lines = Math.min(MAX_LINES_PER_BLOCK, height - offset);
    commands.push(0x1d, 0x76, 0x30, 0x00);
    commands.push(bytesPerLine & 0xff, (bytesPerLine >> 8) & 0xff);
    commands.push(lines & 0xff, (lines >> 8) & 0xff);
    const start = offset * bytesPerLine;
    const end = start + lines * bytesPerLine;
    for (let i = start; i < end; i++) {
      commands.push(packedBytes[i]!);
    }
    offset += lines;
  }
  commands.push(...finishCommands);
  return new Uint8Array(commands);
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export async function sendPhomemoData(
  characteristic: GattCharacteristic,
  data: Uint8Array,
  profile: SendProfile,
  writeWithoutResponse: boolean,
  deviceName: string,
): Promise<void> {
  const reportedLimit = Number(characteristic.maxWriteValueLength);
  const characteristicLimit = Number.isFinite(reportedLimit) && reportedLimit > 0
    ? Math.floor(reportedLimit)
    : 20;
  const effectiveChunkSize = Math.max(1, Math.min(profile.chunkSize, characteristicLimit));
  const adaptiveWriteDelay = effectiveChunkSize < profile.chunkSize ? 10 : 0;
  const burstByteLimit = profile.chunkSize * profile.chunksPerBurst;
  let burstBytes = 0;

  for (let offset = 0; offset < data.length; offset += effectiveChunkSize) {
    const chunk = data.slice(offset, offset + effectiveChunkSize);
    try {
      if (writeWithoutResponse) {
        await characteristic.writeValueWithoutResponse(chunk);
      } else {
        await characteristic.writeValue(chunk);
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      console.error(
        `GATT data write failed for ${deviceName} at byte ${offset} (${chunk.length}-byte chunk of ${data.length})`,
        error,
      );
      throw new Error(`GATT data write failed at byte ${offset} (${chunk.length}-byte chunk): ${detail}`);
    }

    if (adaptiveWriteDelay) await sleep(adaptiveWriteDelay);
    burstBytes += chunk.length;
    if (burstBytes >= burstByteLimit) {
      await sleep(profile.burstDelay);
      burstBytes = 0;
    }
  }
}

export class PhomemoProtocol implements PrinterProtocol {
  static readonly profiles = {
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
  } satisfies Record<string, PrinterProfile>;

  static readonly deviceNamePrefixes = ['Mr.in_', 'M04', 'M02', 'T02'] as const;
  static readonly optionalServices = [SERVICE_UUID] as const;

  static readonly defaultProfile = {
    family: 'Unknown',
    printWidth: 576,
    initCommands: INIT_M02,
    finishCommands: CMD_FIN_M02,
    sendProfile: SEND_PROFILES.M02S,
  } satisfies PrinterProfile;

  private characteristic: GattCharacteristic | null = null;
  private writeWithoutResponse = true;
  private deviceName = 'printer';

  constructor(readonly profile: PrinterProfile) {}

  static detectProfile(deviceName: string): PrinterProfile | null {
    const name = deviceName.toUpperCase();
    if (name.includes('M04')) return this.profiles.M04S;
    if (name.includes('M02S') || name.includes('M02 PRO')) return this.profiles.M02S;
    if (name.includes('T02') || name.includes('M02')) return this.profiles.M02;
    return null;
  }

  static createProtocol(profile: PrinterProfile): PhomemoProtocol {
    return new PhomemoProtocol(profile);
  }

  async connect(server: GattServer, deviceName: string): Promise<void> {
    const service = await server.getPrimaryService(SERVICE_UUID);
    const characteristic = await service.getCharacteristic(WRITE_UUID);
    const writeWithoutResponse = characteristic.properties.writeWithoutResponse;
    if (!writeWithoutResponse && !characteristic.properties.write) {
      throw new Error('Printer characteristic does not support writes');
    }

    this.characteristic = characteristic;
    this.writeWithoutResponse = writeWithoutResponse;
    this.deviceName = deviceName;
  }

  async disconnect(): Promise<void> {
    this.characteristic = null;
  }

  handleDisconnect(): void {
    this.characteristic = null;
  }

  async printImage(image: HTMLCanvasElement): Promise<void> {
    const characteristic = this.characteristic;
    const sendProfile = this.profile.sendProfile;
    if (!characteristic || !sendProfile) {
      throw new Error('Phomemo printer connection is not ready');
    }

    const bytesPerLine = image.width / 8;
    const packed = canvasToPackedBytes(image);
    const commands = buildPrintCommands(
      packed,
      image.height,
      bytesPerLine,
      this.profile.initCommands,
      this.profile.finishCommands,
    );
    await sendPhomemoData(
      characteristic,
      commands,
      sendProfile,
      this.writeWithoutResponse,
      this.deviceName,
    );
    await new Promise(resolve => setTimeout(resolve, POST_PRINT_DELAY));
  }
}
