export interface GattCharacteristic extends EventTarget {
  readonly maxWriteValueLength?: number;
  readonly properties: {
    readonly notify: boolean;
    readonly write: boolean;
    readonly writeWithoutResponse: boolean;
  };
  readonly value: DataView | null;
  startNotifications(): Promise<GattCharacteristic>;
  stopNotifications(): Promise<GattCharacteristic>;
  writeValue(value: Uint8Array): Promise<void>;
  writeValueWithoutResponse(value: Uint8Array): Promise<void>;
}

export interface GattService {
  getCharacteristic(uuid: string): Promise<GattCharacteristic>;
}

export interface GattServer {
  connect(): Promise<GattServer>;
  getPrimaryService(uuid: string): Promise<GattService>;
}

export interface WebBluetoothDevice extends EventTarget {
  readonly gatt: GattServer | null;
  readonly name?: string;
}

export interface WebBluetoothApi {
  requestDevice(options: {
    filters: Array<{ namePrefix: string }>;
    optionalServices: string[];
  }): Promise<WebBluetoothDevice>;
}
