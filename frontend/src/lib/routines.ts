/**
 * Routines: one phrase that does several instant commands.
 * "When I say movie time, volume 40, turn off the flashlight and open Netflix." Later: "Movie time."
 * Understood here without an AI. The phone can't notice by itself yet that you got home, so "when I
 * get home, …" waits for you to say "I'm home". Only what commands.ts understands can be a step.
 */
import { parseCommand, runCommand } from './commands';
import { isSpanish } from './language';

export type Routine = { say: string; steps: string[] };

const ROUTINES = 'ultron.phone.routines';
const MOST = 30;
const load = (): Routine[] => {
  try {
    const kept = JSON.parse(localStorage.getItem(ROUTINES) || '[]');
    return Array.isArray(kept) ? kept.filter((r) => typeof r?.say === 'string' && Array.isArray(r.steps) && r.steps.every((s: unknown) => typeof s === 'string')) : [];
  } catch {
    return [];
  }
};
const save = (items: Routine[]) => localStorage.setItem(ROUTINES, JSON.stringify(items));

/** What was said without "hey Ultron, please", as typed. */
const clean = (s: string) =>
  s.trim().replace(/^[^\p{L}\p{N}]+/u, '').replace(/’/g, "'").replace(/^(?:(?:hey|ok|okay|oye|hola)\s+)?(?:ultron[\s,.!]+)?(?:(?:please|por favor|can you|could you|puedes|me puedes)\s+)*/i, '').replace(/(?:[\s,]+(?:please|por favor|ultron))?[\s.!?]+$|[\s,]+(?:please|por favor|ultron)$/i, '');
/** Two ways to say or write the same phrase give the same key. */
const key = (s: string) => clean(s).toLowerCase().replace(/\bi am\b/g, "i'm").replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();

/** Moments the phone can't notice by itself yet, and what you say instead. */
const MOMENTS: [RegExp, string][] = [
  [/^(?:get|come|arrive|reach|am|'m)(?: back)? home$/i, "I'm home"],
  [/^leave(?: (?:home|the house|for work))?$/i, "I'm leaving"],
  [/^(?:get to|arrive at|reach|am at) (?:the )?(?:work|office)$/i, "I'm at work"],
  [/^(?:get (?:in|into) (?:the|my) car|start driving|drive)$/i, "I'm driving"],
  [/^(?:go to (?:bed|sleep)|am going to (?:bed|sleep))$/i, 'good night'],
  [/^(?:wake up|get up)$/i, 'good morning'],
  [/^(?:llego|regreso|vuelvo|estoy|estoy de vuelta|llegue|regrese|vuelva|est[eé])(?: a| en)? (?:mi )?casa$/i, 'estoy en casa'],
  [/^(?:salgo|me voy|salga|me vaya)(?: de (?:casa|la casa))?(?: para (?:el )?trabajo)?$/i, 'salgo de casa'],
  [/^(?:estoy en |est[eé] en )?(?:el |la )?(?:trabajo|oficina)$/i, 'estoy en el trabajo'],
  [/^(?:voy|estoy|vaya|est[eé]) (?:conduciendo|en el (?:auto|coche)|manejando)$/i, 'estoy conduciendo'],
  [/^(?:me voy a dormir|voy a dormir|a dormir|me vaya a dormir)$/i, 'buenas noches'],
  [/^(?:me despierto|despierto|me despierte)$/i, 'buenos días'],
];
// These put another app in front of Ultron, and Android lets nothing in the background open a second one.
const LEAVES = /^(?:open|settings|playthis|call)$/;

/**
 * The instant commands in one sentence, or null when part of it is none. Speech has no commas, so any
 * word may start the next one; the shortest reading wins ("open netflix volume 40" is two).
 */
export function splitSteps(text: string): string[] | null {
  const all = text.trim().split(/\s+/);
  if (all.length > 40) return null;
  const dead = new Set<number>();
  const from = (i: number): string[] | null => {
    while (i < all.length && /^(?:and|then|also|y|luego|despu[eé]s|tambi[eé]n|,|;)$/i.test(all[i])) i++;
    if (i >= all.length) return [];
    if (dead.has(i)) return null;
    for (let j = i + 1; j <= Math.min(all.length, i + 24); j++) {
      const step = all.slice(i, j).join(' ').replace(/[,;.]+$/, '');
      const rest = parseCommand(step) && from(j);
      if (rest) return [step, ...rest];
    }
    dead.add(i);
    return null;
  };
  const steps = from(0);
  return steps?.length ? steps : null;
}

/** "When I say X, do Y and Z" in its forms: the phrase and what follows it. */
function define(text: string): { say: string; steps: string[] } | { bad: string } | null {
  const after =
    text.match(/^(.+?),? when(?:ever)? i say (?:"|“)?(.{2,40}?)(?:"|”)?$/i) ??
    text.match(/^(.+?),? cuando(?:quiera)? diga (?:"|“)?(.{2,40}?)(?:"|”)?$/i);
  if (after && !/^(?:when|cuando)/i.test(text)) {
    const steps = splitSteps(after[1]);
    if (steps) return { say: after[2], steps };
  }
  let say: ((phrase: string) => string | null) | null = null, rest = '';
  let m =
    text.match(/^(?:when(?:ever)?|if|every time) i say (.+)$/i) ??
    text.match(/^(?:cuando(?:quiera)?|si|cada vez que) (?:yo )?diga (.+)$/i) ??
    text.match(/^(?:make|create|add|set up) (?:a |an )?(?:new )?routine (?:called |named |for )?(.+)$/i) ??
    text.match(/^(?:haz|crea|a[ñn]ade|agrega|configura) (?:una |mi )?(?:nueva )?rutina (?:llamada |con nombre |para )?(.+)$/i);
  if (m) [say, rest] = [(x) => x, m[1]];
  else if ((m = text.match(/^(?:when(?:ever)?|every time) i(?: |(?='m))(.+)$/i))) [say, rest] = [(x) => MOMENTS.find(([r]) => r.test(x))?.[1] ?? null, m[1]];
  else if ((m = text.match(/^(?:cuando(?:quiera)?|cada vez que) (.+)$/i))) [say, rest] = [(x) => MOMENTS.find(([r]) => r.test(x))?.[1] ?? null, m[1]];
  if (!say) return null;
  // The phrase ends at the first place where everything after it is commands.
  const all = rest.split(/\s+/);
  for (let i = 1; i <= Math.min(8, all.length - 1); i++) {
    const phrase = say(all.slice(0, i).join(' ').replace(/^["“]|["”]?[,:;]?["”]?$/g, ''));
    const steps = phrase && splitSteps(all.slice(i).join(' ').replace(/^(?:to|do|that does|para|que hace)\s+/i, ''));
    if (phrase && steps) return { say: phrase, steps };
  }
  // With commas we can tell which part is no command. Only then: other sentences like this are for the AI.
  const parts = rest.split(/\s*[,;]\s*(?:and |then |y |luego )*/).filter(Boolean);
  const phrase = say(parts[0].replace(/["“”]/g, ''));
  const wrong = parts.slice(1).flatMap((x) => (splitSteps(x) ? [x] : x.split(/\s+(?:and|then|y|luego)\s+/)));
  if (!phrase || wrong.length < 2 || !wrong.some((x) => splitSteps(x))) return null;
  return { bad: wrong.find((x) => !splitSteps(x)) ?? '' };
}

const list = (steps: string[], es = false) =>
  steps.length < 2 ? steps.join() : `${steps.slice(0, -1).join(', ')} ${es ? 'y' : 'and'} ${steps[steps.length - 1]}`;
const leaves = (step: string) => LEAVES.test(parseCommand(step)?.action ?? '');

/** Makes, runs, lists and deletes routines. What Ultron says, or null when the sentence is something else. */
export async function routineCommand(said: string, still = () => true, lang = ''): Promise<string | null> {
  const text = clean(said), items = load();
  const es = /^es/i.test(lang) || isSpanish(said);
  const same = (phrase: string) => items.find((r) => key(r.say) === key(phrase));

  const run = same(text);
  if (run) {
    const answers: string[] = [];
    for (const step of run.steps) {
      if (!still()) break; // you spoke again or tapped stop
      const command = parseCommand(step);
      answers.push((command && (await runCommand(command, lang))) || (es ? `No pude hacer esto: ${step}.` : `I couldn’t do this: ${step}.`));
    }
    return answers.join(' ');
  }

  if (
    /^(?:(?:what(?:'s| are)|list|show(?: me)?|read) )?(?:all )?my routines$/i.test(text) ||
    /^what routines (?:do i have|are there)$/i.test(text) ||
    /^(?:(?:cu[aá]les|qu[eé]|lista|muestra|mu[eé]strame|lee)(?: son| hay)? )?(?:todas )?mis rutinas$/i.test(text) ||
    /^qu[eé] rutinas (?:tengo|hay)$/i.test(text)
  )
    return items.length
      ? es
        ? `Tienes ${items.length === 1 ? 'una rutina' : `${items.length} rutinas`}: ${items.map((r) => `“${r.say}”`).join(', ')}.`
        : `You have ${items.length === 1 ? 'one routine' : `${items.length} routines`}: ${items.map((r) => `“${r.say}”`).join(', ')}.`
      : es
        ? 'Todavía no tienes rutinas. Di, por ejemplo: cuando diga película, volumen 40 y abre Netflix.'
        : 'You have no routines yet. Say, for example: when I say movie time, volume 40 and open Netflix.';
  if (/^(?:delete|remove|forget) all(?: of)?(?: my)? routines$/i.test(text) || /^(?:borra|elimina|olvida) (?:todas )?(?:mis )?rutinas$/i.test(text)) {
    save([]);
    return es ? (items.length ? 'Hecho. Todas tus rutinas se borraron.' : 'No tienes rutinas.') : items.length ? 'Done. All your routines are gone.' : 'You have no routines.';
  }
  let m =
    text.match(/^(?:delete|remove|forget) (?:the |my )?(?:routine (.+)|(.+?) routine)$/i) ??
    text.match(/^(?:borra|elimina|olvida) (?:la |mi )?(?:rutina (.+)|(.+?) rutina)$/i);
  if (m) {
    const gone = same(m[1] ?? m[2]);
    if (!gone)
      return items.length
        ? es
          ? `No tengo ninguna rutina llamada “${m[1] ?? m[2]}”. Tienes: ${items.map((r) => r.say).join(', ')}.`
          : `I have no routine called “${m[1] ?? m[2]}”. You have: ${items.map((r) => r.say).join(', ')}.`
        : es ? 'No tienes rutinas.' : 'You have no routines.';
    save(items.filter((r) => r !== gone));
    return es ? `Rutina “${gone.say}” eliminada.` : `Deleted the routine “${gone.say}”.`;
  }
  m =
    text.match(/^what (?:does|do|happens when i say|is in|'s in) (?:the |my )?(.+?)(?: routine)?(?: do)?$/i) ??
    text.match(/^qu[eé] (?:hace|hacen|pasa cuando digo|hay en|contiene) (?:la |mi )?(.+?)(?: rutina)?(?: hace)?$/i);
  const about = m && same(m[1]);
  if (about) return es ? `“${about.say}” hace esto: ${list(about.steps, true)}.` : `“${about.say}” does this: ${list(about.steps)}.`;

  const made = define(text);
  if (!made) return null;
  if ('bad' in made)
    return es
      ? `Todavía no puedo hacer “${made.bad}” en una rutina. Sus pasos son comandos instantáneos, como “volumen 40”, “enciende la linterna” o “abre Maps”.`
      : `I can’t do “${made.bad}” in a routine yet. Its steps are instant commands, like “volume 40”, “turn on the flashlight” or “open Maps”.`;
  const { say } = made;
  if (key(say).length < 2 || parseCommand(say))
    return es ? `“${say}” ya es un comando. Elige otra frase para la rutina.` : `“${say}” is already a command. Pick another phrase for the routine.`;
  const last = made.steps.filter(leaves);
  if (last.length > 1)
    return es
      ? `Una rutina puede abrir una sola app, porque Android me detiene cuando otra app está delante. Elige una de estas: ${list(last, true)}.`
      : `A routine can open one app, because Android stops me once another app is in front. Choose one of these: ${list(last)}.`;
  const steps = [...made.steps.filter((s) => !leaves(s)), ...last];
  const old = same(say);
  if (!old && items.length >= MOST)
    return es ? `Tienes ${MOST} rutinas, que es el máximo que guardo. Borra una primero.` : `You have ${MOST} routines, which is the most I keep. Delete one first.`;
  save([...items.filter((r) => r !== old), { say, steps }]);
  return es
    ? `${old ? 'Cambiada' : 'Guardada'}. “${say}” hará esto: ${list(steps, true)}.`
    : `${old ? 'Changed' : 'Saved'}. “${say}” will do this: ${list(steps)}.`;
}
