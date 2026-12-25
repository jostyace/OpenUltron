/**
 * Instant phone commands, understood here without an AI: they work at once, offline and with no key.
 * Each pattern must cover the whole sentence; anything longer goes to the AI or to Pilot.
 * Adapted from Vikas Kashyap's Ultron phone app (mobile/src/phone/commands.ts). CommandPlugin.kt does them.
 * English and Spanish (es-ES / es-MX) are understood here; the phone replies in the chosen language.
 */
import { invoke } from '@tauri-apps/api/core';

export type Command = { action: string; text?: string; number?: number; hour?: number; minute?: number };

/** "7", "7:30 am", "19:05", "noon", "mediodía", "7 y media", "7 de la tarde": the next time the clock shows that. */
export function nextClock(text: string, now: Date, morning = false): Date | null {
  let t = text
    .trim()
    .toLowerCase()
    .replace(/\./g, '')
    .replace(/\s*o'?clock/, '')
    .replace(/^(?:a|para)\s+las?\s+/, '')
    .replace(/\s+en punto$/, '')
    .trim();
  let h: number, mi = 0, half = '';
  const partOfDay = t.match(/\bde la (mañana|manana|tarde|noche)\b/)?.[1];
  if (partOfDay) {
    half = /tarde|noche/.test(partOfDay) ? 'pm' : 'am';
    t = t.replace(/\s*\bde la (mañana|manana|tarde|noche)\b/, '').trim();
  }
  const y = t.match(/^(\d{1,2})\s+y\s+(media|cuarto)$/);
  if (y) {
    const mins = y[2] === 'media' ? '30' : '15';
    mi = Number(mins);
    t = `${y[1]}:${mins}`;
  }
  const named = /^(?:noon|midnight|mediod[ií]a|medianoche)$/.test(t);
  if (t === 'noon' || t === 'mediodía' || t === 'mediodia') h = 12;
  else if (t === 'midnight' || t === 'medianoche') h = 0;
  else {
    const m = t.match(/^(\d{1,2})(?:[: ](\d{2}))?\s*(am|pm)?$/);
    if (!m) return null;
    h = Number(m[1]);
    mi = Number(m[2] ?? mi);
    const hm = m[3] ?? half;
    if (h > 23 || mi > 59 || (hm && (h < 1 || h > 12))) return null;
    if (hm) h = (h % 12) + (hm === 'pm' ? 12 : 0);
    half = hm;
  }
  const at = new Date(now);
  at.setHours(h, mi, 0, 0);
  // A bare "7" may mean the evening, whichever comes first; "wake me at 7" never does.
  const vague = !half && h >= 1 && h <= 12 && !named && !morning;
  while (at <= now) at.setTime(at.getTime() + (vague ? 12 : 24) * 3600_000);
  return at;
}

const UNIT: Record<string, number> = { s: 1, m: 60, h: 3600 };
const WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, five: 5, ten: 10, fifteen: 15, twenty: 20, thirty: 30,
  un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9,
  diez: 10, once: 11, doce: 12, quince: 15, veinte: 20, veintiuno: 21, veintiún: 21, veintidos: 22, veintidós: 22,
  veintitres: 23, veintitrés: 23, veinticuatro: 24, veinticinco: 25, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60,
};
const SPAN = String.raw`(\d{1,4}|an?|one|two|three|five|ten|fifteen|twenty|thirty|un[oa]?|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|quince|veinte|veinti\w+|treinta|cuarenta|cincuenta|sesenta)\s*-?\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?|segundos?|segs?|minutos?|mins?|horas?)`;
const seconds = (n: string, unit: string) => (WORDS[n.toLowerCase()] ?? Number(n)) * UNIT[unit[0].toLowerCase()];
const CLOCK = String.raw`(?:(?:a|para)\s+)?(?:las?\s+)?([\d:. ]+(?: y (?:media|cuarto))?(?:\s*[ap]\.?m\.?)?(?: de la (?:mañana|manana|tarde|noche))?|noon|midnight|mediod[ií]a|medianoche)`;
const NAME = String.raw`([\p{L}\p{M}\p{N} .'&+-]{1,40}?)(?: (?:app|aplicaci[oó]n))?`;
const PIECE = String.raw`(?:(?:the|this|my|la|el|esta|mi) )?(?:song|track|music|video|playback|audio|canci[oó]n|tema|pista|m[uú]sica|v[ií]deo|audio)`;

const alarm = (at: Date | null, text = ''): Command | null =>
  at && { action: 'alarm', hour: at.getHours(), minute: at.getMinutes(), text: text.trim() };
// A reminder is an alarm or timer with your words on it: the clock app rings on time, also after a restart.
// ponytail: so it reaches 24 hours ahead; later days need the calendar.
const DAY = 24 * 3600_000;
const remindIn = (what: string, s: number): Command => (s >= 1 && s * 1000 <= DAY ? { action: 'remindin', number: s, text: what.trim() } : { action: 'toofar' });
function remindAt(what: string, clock: string, tomorrow: boolean, now: Date): Command | null {
  // "tomorrow at 9" is its morning; read it from midnight.
  const from = tomorrow ? new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, -1) : now;
  const at = nextClock(clock, from, tomorrow);
  if (!at) return null;
  return at.getTime() - now.getTime() > DAY ? { action: 'toofar' } : { action: 'remindat', hour: at.getHours(), minute: at.getMinutes(), text: what.trim() };
}
const torch = (how: string): Command => ({ action: 'torch', number: /\b(?:on|enable|enciende|prende|activa)\b/i.test(how) ? 1 : 0 });
const LIGHT = String.raw`(?:the |my |la |mi |el )?(?:flash ?light|torch(?: ?light)?|linterna)`;

/** Android settings pages, by what people call them. CommandPlugin.kt has the same names. */
const PAGES: Record<string, string> = {
  '': 'main', phone: 'main', telefono: 'main', 'teléfono': 'main', configuracion: 'main', 'configuración': 'main', ajustes: 'main',
  wifi: 'wifi', 'wi-fi': 'wifi', bluetooth: 'bluetooth', display: 'display', screen: 'display', pantalla: 'display',
  sound: 'sound', sonido: 'sound', volume: 'sound', volumen: 'sound', battery: 'battery', bateria: 'battery', 'batería': 'battery',
  storage: 'storage', almacenamiento: 'storage', apps: 'apps', app: 'apps', aplicaciones: 'apps',
  location: 'location', ubicacion: 'location', 'ubicación': 'location', notification: 'notifications', notifications: 'notifications', notificaciones: 'notifications',
};

type Rule = [string, (m: RegExpMatchArray, now: Date) => Command | null];
const RULES: Rule[] = [
  [`(?:pause|stop|halt)(?: playing)? ${PIECE}|pause|stop playing|(?:pausa|det[eé]n|para)(?: (?:la |el |mi )?(?:m[uú]sica|canci[oó]n|reproducci[oó]n))?`, () => ({ action: 'pause' })],
  [`(?:resume|continue|unpause)(?: playing)? ${PIECE}|play (?:some |the |my )?music|(?:reanuda|contin[uú]a|sigue|reproduce|pon|ponme|toca) (?:la |mi )?m[uú]sica`, () => ({ action: 'play' })],
  ['(?:(?:play|skip to|go to) )?(?:the )?next (?:song|track|video)|skip (?:this |the )?(?:song|track|video)|(?:siguiente|pr[oó]xima) (?:canci[oó]n|pista|v[ií]deo)|cambia (?:de|a la siguiente) (?:canci[oó]n|pista)|salta(?: esta)?(?: canci[oó]n| pista)?', () => ({ action: 'next' })],
  ['(?:(?:play|go (?:back )?to) )?(?:the )?(?:previous|last) (?:song|track|video)|(?:canci[oó]n|pista|v[ií]deo) anterior|(?:regresa|vuelve|ve) a la (?:canci[oó]n|pista) anterior|anterior canci[oó]n', () => ({ action: 'previous' })],
  ['(?:turn )?(?:the )?volume (up|down)|turn (up|down) (?:the )?volume|(?:make it |play it )?(louder|quieter)|(?:sube|subir|aumenta|aumentar) (?:el )?volumen|(?:baja|bajar|reduce|reducir) (?:el )?volumen|(?:(?:pon(?:lo)?|hazlo|suena) (?:m[aá]s )?|m[aá]s )(alto|fuerte|bajo|bajito|suave)', (m) => ({ action: /up|louder|sube|aumenta|alto|fuerte/i.test(m[1] ?? m[2] ?? m[3] ?? m[0]) ? 'louder' : 'quieter' })],
  ['(?:set (?:the |my )?|turn (?:the |my )?)?volume (?:to |at )?(\\d{1,3})\\s*(?:%|percent)?', (m) => (Number(m[1]) <= 100 ? { action: 'volume', number: Number(m[1]) } : null)],
  ['(?:pon(?:me)? |baja(?: el)? |sube(?: el)? |ajusta(?: el)? )?(?:el |la |mi )?volumen (?:to |at |a |al |en )?(\\d{1,3})\\s*(?:%|percent|por ciento)?', (m) => (Number(m[1]) <= 100 ? { action: 'volume', number: Number(m[1]) } : null)],
  ['mute(?: (?:the )?(?:sound|volume|music|phone))?|silencia(?:r)?(?: (?:el |la )?(?:sonido|volumen|m[uú]sica|tel[eé]fono))?', () => ({ action: 'volume', number: 0 })],
  [`(?:turn|switch) (on|off) ${LIGHT}|(enable|disable) ${LIGHT}|(?:turn |switch )?${LIGHT} (on|off)|(?:enciende|prende|activa|apaga|desactiva) (?:la |el |mi )?linterna`, (m) => torch(m[1] ?? m[2] ?? m[3] ?? m[0])],
  [`(?:set|create|make) (?:an |my )?alarm (?:for |at )?${CLOCK}(?: (?:called|named|for|to) (.{1,60}))?`, (m, now) => alarm(nextClock(m[1], now), m[2] ?? '')],
  [`(?:pon(?:me)?|programa|crea|agrega|haz) (?:una |mi )?alarma ${CLOCK}(?: (?:llamada|para|con nombre) (.{1,60}))?`, (m, now) => alarm(nextClock(m[1], now), m[2] ?? '')],
  [`wake me(?: up)? at ${CLOCK}`, (m, now) => alarm(nextClock(m[1], now, true), 'Wake up')],
  [`despi[eé]rtame ${CLOCK}`, (m, now) => alarm(nextClock(m[1], now, true), 'Despertar')],
  [
    `(?:(?:set|start) (?:a |an )?)?(?:timer (?:for |of )?${SPAN}|${SPAN} timer)`,
    (m) => {
      const s = seconds(m[1] ?? m[3], m[2] ?? m[4]);
      return s >= 1 && s <= 86400 ? { action: 'timer', number: s } : null;
    },
  ],
  [`(?:pon(?:me)? |inicia |crea )?(?:un )?temporizador (?:de |por )?${SPAN}`, (m) => {
    const s = seconds(m[1], m[2]);
    return s >= 1 && s <= 86400 ? { action: 'timer', number: s } : null;
  }],
  [`${SPAN} de temporizador`, (m) => {
    const s = seconds(m[1], m[2]);
    return s >= 1 && s <= 86400 ? { action: 'timer', number: s } : null;
  }],
  [`remind me (?:in|after) ${SPAN} (?:to|about|that) (.{2,100})`, (m) => remindIn(m[3], seconds(m[1], m[2]))],
  [`remind me (?:to|about|that) (.{2,100}?) (?:in|after) ${SPAN}`, (m) => remindIn(m[1], seconds(m[2], m[3]))],
  [`remind me (tomorrow )?at ${CLOCK}( tomorrow)? (?:to|about|that) (.{2,100})`, (m, now) => remindAt(m[4], m[2], !!(m[1] || m[3]), now)],
  [`remind me (tomorrow )?(?:to|about|that) (.{2,100}?)( tomorrow)? at ${CLOCK}( tomorrow)?`, (m, now) => remindAt(m[2], m[4], !!(m[1] || m[3] || m[5]), now)],
  [`(?:recu[eé]rdame|av[ií]same) (?:en |dentro de )?${SPAN} (?:que |de |para |a )?(.{2,100})`, (m) => remindIn(m[3], seconds(m[1], m[2]))],
  [`(?:recu[eé]rdame|av[ií]same) (?:que |de |para )?(.{2,100}?) (?:en|dentro de) ${SPAN}`, (m) => remindIn(m[1], seconds(m[2], m[3]))],
  [`(?:recu[eé]rdame|av[ií]same) (mañana )?${CLOCK}( mañana)? (?:que |de |a )?(.{2,100})`, (m, now) => remindAt(m[4], m[2], !!(m[1] || m[3]), now)],
  [`(?:recu[eé]rdame|av[ií]same) (?:que |de |a )?(.{2,100}?)( mañana)? ${CLOCK}( mañana)?`, (m, now) => remindAt(m[1], m[3], !!(m[2] || m[4]), now)],
  ["what(?:'?s| is) (?:my |the )?battery(?: level| status| percentage)?|how much battery (?:do i have|is left)(?: left)?|(?:my )?battery (?:level|status|percentage)|cu[aá]nta bater[ií]a (?:tengo|me queda|queda)|(?:nivel|estado|porcentaje) de (?:la )?bater[ií]a", () => ({ action: 'battery' })],
  ['(?:open|show|go to) (?:the |my )?(?:([\\p{L}-]+) )?settings', (m) => {
    const page = PAGES[(m[1] ?? '').toLowerCase()];
    return page ? { action: 'settings', text: page } : null;
  }],
  ['(?:abre|abrir|muestra|ve a|ir a|entra a|entrar a) (?:los |las |la |el |mis )?(?:ajustes|configuraci[oó]n)(?: (?:de|del)(?: (?:la|el|los|las))? ?([\\p{L}-]+))?', (m) => {
    const key = (m[1] ?? '').toLowerCase();
    const page = PAGES[key];
    return page ? { action: 'settings', text: page } : null;
  }],
  // A number only: names need the contacts permission, which comes later.
  ['(?:call|dial|phone) (\\+?[\\d ()-]{3,20})', (m) => ({ action: 'call', text: m[1].replace(/[^\d+]/g, '') })],
  ['llama(?:r)? (?:a |al )?(\\+?[\\d ()-]{3,20})', (m) => ({ action: 'call', text: m[1].replace(/[^\d+]/g, '') })],
  ['play (?!(?:me |a |an |the |some |any |my )*(?:games?|quiz|chess|cards|trivia|music|songs?|videos?|something|anything|along|with|it|that|this|them|one|store)$)(?!.*\\b(?:game|quiz|chess|with me|and then)\\b)(.{2,80})', (m) => {
    const what = m[1].replace(/^(?:me )?(?:(?:a|the|this|some) )?(?:(?:song|track|video)s? (?:called|named|of|by) )?/i, '').trim();
    const on = what.match(/^(.{2,}) (?:on|in|with) (youtube|spotify)$/i);
    return what.split(/\s+/).length > 10 ? null : { action: 'playthis', text: on ? on[1] : what };
  }],
  ['(?:reproduce|pon(?:me)?|toca|escucha) (?!(?:me |a |an |the |some |any |my |la |el |una |un |los |las |mi )*(?:alarma|temporizador|recordatorio|volumen|linterna|m[uú]sica|canci[oó]n|juegos?|ajedrez|trivia)$)(.{2,80})', (m) => {
    const what = m[1].replace(/^(?:me )?(?:(?:la|el|una|un|los|las|mi) )?(?:(?:canci[oó]n|tema|pista|v[ií]deo) (?:llamad[oa]|de|por) )?/i, '').trim();
    const on = what.match(/^(.{2,}) en (youtube|spotify)$/i);
    return what.length < 2 || what.split(/\s+/).length > 10 ? null : { action: 'playthis', text: on ? on[1] : what };
  }],
  // Last, and only when the phone really has such an app: "open the door" goes to the AI.
  [`(?:open|launch|start|abre|abrir|inicia|iniciar|lanza|lanzar|ejecuta) (?:the |my |la |el |los |las |mis )?(?:(?:app|aplicaci[oó]n) )?${NAME}`, (m) => ({ action: 'open', text: m[1].trim() })],
];

// Not \W: that also strips Hindi letters and vowel signs.
const FILLER = /^[^\p{L}\p{M}\p{N}+]*((hey|ok|okay|oye|hola)\s+)?(ultron[\s,.!]+)?((please|can you|could you|por favor|puedes|me puedes|disculpa)[\s,]+)*|([\s,]+(please|ultron|sir|señor|por favor))*[^\p{L}\p{M}\p{N}%]*$/giu;
const ON_PHONE = /\s+(?:on|in) (?:my |the |this )?(?:phone|mobile)|\s+en (?:mi|el) (?:tel[eé]fono|m[oó]vil|celular)$/i;

/** The command *said* is, or null when it is for the AI. *linked*: the PC does these, unless you say "on my phone". */
export function parseCommand(said: string, linked = false, now = new Date()): Command | null {
  const words = said.trim().replace(FILLER, '');
  if (linked && !ON_PHONE.test(words)) return null;
  const text = words.replace(ON_PHONE, '').trim();
  for (const [pattern, act] of RULES) {
    const m = text.match(new RegExp(`^(?:${pattern})$`, 'iu'));
    const command = m && act(m, now);
    if (command) return command;
  }
  return null;
}

/** Does it. What Ultron says, or null when the phone can't (no such app): then the AI gets the sentence. */
export const runCommand = (c: Command, lang = ''): Promise<string | null> =>
  c.action === 'toofar'
    ? Promise.resolve(/^es/i.test(lang) ? 'Por ahora solo puedo poner recordatorios con hasta 24 horas de antelación.' : 'I can set reminders up to 24 hours ahead for now.')
    : invoke<{ said?: string }>('plugin:ultroncommand|run', { ...c, lang }).then((r) => r.said || null, () => null);
