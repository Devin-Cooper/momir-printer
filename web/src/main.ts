import { getRandomCreature, loadCreatures, scryfallImageUrl } from './cardData';
import { PrinterController } from './printer/controller';
import { loadSettings, saveSettings } from './settings';
import type { Creature, CreatureBuckets, PrinterState } from './types';
import './style.css';

function getElement<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing page element: ${id}`);
  return element as T;
}

const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const infoButton = getElement<HTMLButtonElement>('infoButton');
const infoOverlay = getElement<HTMLDivElement>('infoOverlay');
const infoPanel = getElement<HTMLDivElement>('infoPanel');
const infoClose = getElement<HTMLButtonElement>('infoClose');
const iosWarning = getElement<HTMLDivElement>('iosWarning');
const statusDot = getElement<HTMLDivElement>('statusDot');
const statusText = getElement<HTMLSpanElement>('statusText');
const connectButton = getElement<HTMLButtonElement>('connectBtn');
const loading = getElement<HTMLDivElement>('loading');
const mvPicker = getElement<HTMLDivElement>('mvPicker');
const cardArea = getElement<HTMLDivElement>('cardArea');
const rollButton = getElement<HTMLButtonElement>('rollBtn');
const printButton = getElement<HTMLButtonElement>('printBtn');
const autoPrintInput = getElement<HTMLInputElement>('autoPrint');
const includeFunnyInput = getElement<HTMLInputElement>('includeFunny');
const printArtInput = getElement<HTMLInputElement>('printArt');
const hidePreviewInput = getElement<HTMLInputElement>('hidePreview');
const message = getElement<HTMLDivElement>('message');

const settings = loadSettings();
autoPrintInput.checked = settings.autoPrint;
includeFunnyInput.checked = settings.includeFunny;
printArtInput.checked = settings.printArt;
hidePreviewInput.checked = settings.hidePreview;

let creaturesDB: CreatureBuckets | null = null;
let selectedManaValue: number | null = null;
let currentCard: Creature | null = null;

function showMessage(text: string): void {
  message.textContent = text;
}

function updatePrinterUI(state: PrinterState): void {
  statusDot.className = `status-dot ${state}`;
  statusText.textContent = state.charAt(0).toUpperCase() + state.slice(1);
  connectButton.disabled = isIOS || state === 'connecting';
  printButton.disabled = isIOS || !currentCard || state !== 'ready';
}

const printer = new PrinterController({
  onMessage: showMessage,
  onStateChange: updatePrinterUI,
});

function toggleInfo(): void {
  infoPanel.classList.toggle('open');
  infoOverlay.classList.toggle('open');
}

function showCard(card: Creature | null): void {
  cardArea.replaceChildren();
  if (!card) {
    const emptyMessage = document.createElement('p');
    emptyMessage.className = 'empty-state';
    emptyMessage.textContent = 'No creatures at this mana value';
    cardArea.append(emptyMessage);
    return;
  }

  const image = document.createElement('img');
  image.className = 'card-img';
  image.alt = card.n;
  image.crossOrigin = 'anonymous';
  image.src = scryfallImageUrl(card.n);
  image.addEventListener('error', () => {
    image.style.display = 'none';
  }, { once: true });

  const name = document.createElement('div');
  name.className = 'card-name';
  name.textContent = card.n;

  const type = document.createElement('div');
  type.className = 'card-type';
  type.textContent = card.t;

  cardArea.append(image, name, type);
  if (card.x) {
    const rulesText = document.createElement('div');
    rulesText.className = 'card-text';
    rulesText.textContent = card.x;
    cardArea.append(rulesText);
  }

  if (card.p && card.h) {
    const powerToughness = document.createElement('div');
    powerToughness.className = 'card-pt';
    powerToughness.textContent = `${card.p} / ${card.h}`;
    cardArea.append(powerToughness);
  }
}

function saveCurrentSettings(): void {
  settings.autoPrint = autoPrintInput.checked;
  settings.includeFunny = includeFunnyInput.checked;
  settings.printArt = printArtInput.checked;
  settings.hidePreview = hidePreviewInput.checked;
  saveSettings(settings);
}

function selectManaValue(manaValue: number, button: HTMLButtonElement): void {
  selectedManaValue = manaValue;
  mvPicker.querySelectorAll('.mv-btn').forEach(element => {
    element.classList.remove('selected');
  });
  button.classList.add('selected');
  rollButton.disabled = !creaturesDB;
}

async function roll(): Promise<void> {
  if (selectedManaValue === null || !creaturesDB) return;
  rollButton.disabled = true;
  showMessage('Rolling...');

  try {
    const creature = getRandomCreature(creaturesDB, selectedManaValue, settings.includeFunny);
    if (!creature) {
      currentCard = null;
      showCard(null);
      showMessage('No creatures at this mana value');
      updatePrinterUI(printer.state);
      return;
    }

    currentCard = creature;
    if (settings.hidePreview) {
      const hiddenMessage = document.createElement('p');
      hiddenMessage.className = 'hidden-preview';
      hiddenMessage.textContent = 'Card rolled! (preview hidden)';
      cardArea.replaceChildren(hiddenMessage);
    } else {
      showCard(creature);
    }
    showMessage('');
    updatePrinterUI(printer.state);

    if (settings.autoPrint && printer.state === 'ready') {
      await printer.printCard(creature, settings);
    }
  } finally {
    rollButton.disabled = false;
  }
}

for (let manaValue = 0; manaValue <= 16; manaValue++) {
  const button = document.createElement('button');
  button.className = 'mv-btn';
  button.textContent = String(manaValue);
  button.addEventListener('click', () => selectManaValue(manaValue, button));
  mvPicker.append(button);
}

infoButton.addEventListener('click', toggleInfo);
infoClose.addEventListener('click', toggleInfo);
infoOverlay.addEventListener('click', toggleInfo);
connectButton.addEventListener('click', () => void printer.connect());
rollButton.addEventListener('click', () => void roll());
printButton.addEventListener('click', () => {
  if (currentCard) void printer.printCard(currentCard, settings);
});
for (const input of [autoPrintInput, includeFunnyInput, printArtInput, hidePreviewInput]) {
  input.addEventListener('change', saveCurrentSettings);
}

if (isIOS) iosWarning.style.display = 'block';
updatePrinterUI(printer.state);

void loadCreatures().then(creatures => {
  creaturesDB = creatures;
  loading.style.display = 'none';
  const total = Object.values(creatures).reduce((sum, bucket) => sum + bucket.length, 0);
  console.log(`Loaded ${total} creatures`);
  rollButton.disabled = selectedManaValue === null;
}).catch(error => {
  loading.textContent = 'Failed to load card database.';
  console.error('Failed to load creatures.json:', error);
});
