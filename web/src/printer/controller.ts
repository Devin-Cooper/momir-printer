import { prepareForPrinter, renderCardToCanvas } from '../renderer';
import { scryfallImageUrl } from '../cardData';
import type { AppSettings, Creature, PrinterState } from '../types';
import type { WebBluetoothApi, WebBluetoothDevice } from './gatt';
import type { PrinterProtocol } from './profile-types';
import {
  createPrinterProtocol,
  DEVICE_NAME_FILTERS,
  OPTIONAL_SERVICES,
  type PrinterProfile,
} from './profiles';

export interface PrinterCallbacks {
  onMessage(message: string): void;
  onStateChange(state: PrinterState): void;
}

function isWebBluetoothApi(value: unknown): value is WebBluetoothApi {
  if (typeof value !== 'object' || value === null || !('requestDevice' in value)) return false;
  return typeof value.requestDevice === 'function';
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class PrinterController {
  private currentState: PrinterState = 'disconnected';
  private device: WebBluetoothDevice | null = null;
  private protocol: PrinterProtocol | null = null;
  private profile: PrinterProfile | null = null;

  constructor(private readonly callbacks: PrinterCallbacks) {}

  get state(): PrinterState {
    return this.currentState;
  }

  private setState(state: PrinterState): void {
    this.currentState = state;
    this.callbacks.onStateChange(state);
  }

  private readonly handleDisconnect = (): void => {
    this.protocol?.handleDisconnect();
    this.protocol = null;
    this.profile = null;
    this.setState('disconnected');
    this.callbacks.onMessage('Printer disconnected');
  };

  async connect(): Promise<void> {
    const bluetooth = (navigator as Navigator & { bluetooth?: unknown }).bluetooth;
    if (!isWebBluetoothApi(bluetooth)) {
      this.callbacks.onMessage('Web Bluetooth is not available in this browser');
      return;
    }

    this.setState('connecting');
    this.callbacks.onMessage('Connecting...');
    try {
      const device = await bluetooth.requestDevice({
        filters: DEVICE_NAME_FILTERS,
        optionalServices: OPTIONAL_SERVICES,
      });
      this.device = device;
      device.addEventListener('gattserverdisconnected', this.handleDisconnect);

      const server = await device.gatt?.connect();
      if (!server) throw new Error('The printer does not provide a GATT server');

      const { profile, protocol } = createPrinterProtocol(device.name ?? '');
      this.profile = profile;
      this.protocol = protocol;
      await protocol.connect(server, device.name ?? 'printer');

      this.setState('ready');
      this.callbacks.onMessage(
        `Connected to ${device.name ?? 'printer'} (${profile.family}, ${profile.printWidth} dots)`,
      );
    } catch (error) {
      if (this.protocol) {
        try {
          await this.protocol.disconnect();
        } catch (cleanupError) {
          console.warn('Failed to clean up printer protocol after connection error:', cleanupError);
        }
      }
      this.protocol = null;
      this.profile = null;
      this.setState('disconnected');
      this.callbacks.onMessage(`Connection failed: ${getErrorMessage(error)}`);
    }
  }

  async printCard(card: Creature, settings: AppSettings): Promise<void> {
    const protocol = this.protocol;
    const profile = this.profile;
    if (this.currentState !== 'ready' || !protocol) return;
    if (!profile) throw new Error('Printer profile is not available');

    this.setState('printing');
    this.callbacks.onMessage('Printing...');
    let printStage = 'rendering card';

    try {
      let artImage: ImageBitmap | null = null;
      if (settings.printArt) {
        try {
          const artResponse = await fetch(scryfallImageUrl(card.n, 'art_crop'));
          artImage = await createImageBitmap(await artResponse.blob());
        } catch (error) {
          console.warn('Failed to fetch art:', error);
        }
      }

      const rendered = renderCardToCanvas(card, artImage);
      const canvas = prepareForPrinter(rendered, profile.printWidth);
      printStage = 'sending printer data';
      await protocol.printImage(canvas);

      this.setState('ready');
      this.callbacks.onMessage(`Printed: ${card.n}`);
    } catch (error) {
      console.error(
        `Print failed during ${printStage} for ${this.device?.name ?? 'printer'}`,
        error,
      );
      try {
        await protocol.disconnect();
      } catch (cleanupError) {
        console.warn('Failed to clean up printer protocol after print error:', cleanupError);
      }
      if (this.protocol === protocol) this.protocol = null;
      this.profile = null;
      this.setState('disconnected');
      this.callbacks.onMessage(`Print failed during ${printStage}: ${getErrorMessage(error)}`);
    }
  }
}
