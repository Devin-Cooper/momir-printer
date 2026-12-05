export interface Creature {
  n: string;
  t: string;
  p: string | number;
  h: string | number;
  x: string;
  m: string;
  f?: boolean;
}

export type CreatureBuckets = Record<string, Creature[]>;

export type PrinterState = 'disconnected' | 'connecting' | 'ready' | 'printing';

export interface AppSettings {
  autoPrint: boolean;
  includeFunny: boolean;
  printArt: boolean;
  hidePreview: boolean;
}
