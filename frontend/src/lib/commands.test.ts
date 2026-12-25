import { expect, it, vi } from 'vitest';

vi.mock('@tauri-apps/api/core', () => ({ invoke: async (_: string, c: { text?: string }) => (c.text === 'door' ? {} : { said: 'Opening Clock.' }) }));

import { nextClock, parseCommand, runCommand } from './commands';

const NOW = new Date(2026, 2, 1, 15, 0); // 1 March 2026, 3 pm
const said = (s: string, linked = false) => parseCommand(s, linked, NOW);

it.each([
  ['Open WhatsApp.', { action: 'open', text: 'WhatsApp' }],
  ['hey Ultron, can you open the camera app please', { action: 'open', text: 'camera' }],
  ['open माय जियो', { action: 'open', text: 'माय जियो' }],
  ['open settings', { action: 'settings', text: 'main' }],
  ['open Wi-Fi settings', { action: 'settings', text: 'wifi' }],
  ['Set an alarm for 7:30 am', { action: 'alarm', hour: 7, minute: 30, text: '' }],
  ['set alarm at 6 p.m. called gym', { action: 'alarm', hour: 18, minute: 0, text: 'gym' }],
  ['wake me up at 7', { action: 'alarm', hour: 7, minute: 0, text: 'Wake up' }],
  ['set a timer for 10 minutes', { action: 'timer', number: 600 }],
  ['start a 2 hour timer', { action: 'timer', number: 7200 }],
  ['remind me in 20 minutes to check the oven', { action: 'remindin', number: 1200, text: 'check the oven' }],
  ['remind me to stretch in an hour', { action: 'remindin', number: 3600, text: 'stretch' }],
  ['remind me to call mom at 5 pm', { action: 'remindat', hour: 17, minute: 0, text: 'call mom' }],
  ['remind me at 9 pm to lock the door', { action: 'remindat', hour: 21, minute: 0, text: 'lock the door' }],
  ['remind me tomorrow at 9 to pay the rent', { action: 'remindat', hour: 9, minute: 0, text: 'pay the rent' }],
  ['remind me to pay the rent tomorrow at 6 pm', { action: 'toofar' }],
  ['pause the music', { action: 'pause' }],
  ['play the next song', { action: 'next' }],
  ['volume 40%', { action: 'volume', number: 40 }],
  ['turn the volume up', { action: 'louder' }],
  ['turn on the flashlight', { action: 'torch', number: 1 }],
  ['torch off', { action: 'torch', number: 0 }],
  ["what's my battery", { action: 'battery' }],
  ['call +91 98765 43210', { action: 'call', text: '+919876543210' }],
  ['play Lonely by Akon', { action: 'playthis', text: 'Lonely by Akon' }],
  ['play a song called Kesariya on YouTube', { action: 'playthis', text: 'Kesariya' }],
])('%s', (text, want) => expect(said(text)).toEqual(want));

it.each([
  'open whatsapp and message Ravi, then call him back in the evening', 'turn on the lights', 'call me boss', 'call it a day', 'call Mom', 'set an alarm', 'remind me about the meeting', 'remind me to be kind',
  'set an alarm for 25', 'what is the time', 'how does a battery work', 'play a game with me', 'play chess', 'play', 'volume 400', 'set a timer for 0 seconds', '',
])('leaves "%s" to the AI', (text) => expect(said(text)).toBeNull());

it('linked to the PC, the PC does them unless you say "on my phone"', () => {
  expect(said('open youtube', true)).toBeNull();
  expect(said('open youtube on my phone', true)).toEqual({ action: 'open', text: 'youtube' });
  expect(said('turn on the torch on my phone', true)).toEqual({ action: 'torch', number: 1 });
});

it('reads clock times as the next moment they can mean', () => {
  const at = (t: string, morning = false) => nextClock(t, NOW, morning)?.toString() ?? null;
  expect(at('7')).toBe(new Date(2026, 2, 1, 19, 0).toString());
  expect(at('7', true)).toBe(new Date(2026, 2, 2, 7, 0).toString());
  expect(at('noon')).toBe(new Date(2026, 2, 2, 12, 0).toString());
  for (const bad of ['24', '7:61', '13 pm', '0 am', 'soon']) expect(at(bad)).toBeNull();
});

it('hands back what the phone cannot do', async () => {
  expect(await runCommand({ action: 'open', text: 'clock' })).toBe('Opening Clock.');
  expect(await runCommand({ action: 'open', text: 'door' })).toBeNull();
  expect(await runCommand({ action: 'toofar' })).toMatch(/24 hours/);
  expect(await runCommand({ action: 'toofar' }, 'es-ES')).toMatch(/24 horas/);
});

it.each([
  ['Abre WhatsApp.', { action: 'open', text: 'WhatsApp' }],
  ['oye Ultron, abre la cámara, por favor', { action: 'open', text: 'cámara' }],
  ['abre los ajustes de wifi', { action: 'settings', text: 'wifi' }],
  ['abre la configuración de la batería', { action: 'settings', text: 'battery' }],
  ['pon una alarma a las 7:30', { action: 'alarm', hour: 19, minute: 30, text: '' }],
  ['pon una alarma a las 7 y media de la tarde', { action: 'alarm', hour: 19, minute: 30, text: '' }],
  ['despiértame a las 7', { action: 'alarm', hour: 7, minute: 0, text: 'Despertar' }],
  ['ponme un temporizador de 10 minutos', { action: 'timer', number: 600 }],
  ['20 minutos de temporizador', { action: 'timer', number: 1200 }],
  ['recuérdame en 20 minutos que revise el horno', { action: 'remindin', number: 1200, text: 'revise el horno' }],
  ['recuérdame que llame a mamá en una hora', { action: 'remindin', number: 3600, text: 'llame a mamá' }],
  ['recuérdame a las 5 pm que llame a mamá', { action: 'remindat', hour: 17, minute: 0, text: 'llame a mamá' }],
  ['recuérdame lavar la ropa mañana a las 9', { action: 'remindat', hour: 9, minute: 0, text: 'lavar la ropa' }],
  ['recuérdame en 30 horas que riegue las plantas', { action: 'toofar' }],
  ['pausa la música', { action: 'pause' }],
  ['siguiente canción', { action: 'next' }],
  ['volumen 40', { action: 'volume', number: 40 }],
  ['pon el volumen a 30', { action: 'volume', number: 30 }],
  ['sube el volumen', { action: 'louder' }],
  ['baja el volumen', { action: 'quieter' }],
  ['más alto', { action: 'louder' }],
  ['enciende la linterna', { action: 'torch', number: 1 }],
  ['apaga la linterna', { action: 'torch', number: 0 }],
  ['silencia el teléfono', { action: 'volume', number: 0 }],
  ['cuánta batería tengo', { action: 'battery' }],
  ['llama al +34 612 345 678', { action: 'call', text: '+34612345678' }],
  ['reproduce Despacito en YouTube', { action: 'playthis', text: 'Despacito' }],
  ['ponme una canción llamada Kesariya', { action: 'playthis', text: 'Kesariya' }],
])('Spanish: %s', (text, want) => expect(said(text)).toEqual(want));

it('linked to the PC, Spanish "en mi teléfono" does it on the phone', () => {
  expect(said('abre youtube', true)).toBeNull();
  expect(said('abre youtube en mi teléfono', true)).toEqual({ action: 'open', text: 'youtube' });
  expect(said('enciende la linterna en el móvil', true)).toEqual({ action: 'torch', number: 1 });
});
