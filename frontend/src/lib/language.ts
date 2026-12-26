/** Hindi words people type or say in Latin letters. None of them is an English word. */
const HINGLISH =
  /\b(kya|kyu|kyun|kyon|hai|hain|nahi|nahin|mujhe|mera|meri|mere|tum|tumhara|aap|aapka|kaise|kaisa|kaun|kahan|kab|karo|karna|kar|raha|rahi|rahe|batao|bata|chahiye|accha|acha|theek|thik|haan|abhi|yaar|bhai|kitna|kitne|aur|mein|hoon|gaya|dikhao|chalao|kholo|bolo|suno|aaj|kal|mausam)\b/gi;

/** Accents and Spanish-specific words. English words shared with Spanish ("a", "no", "con") are left out. */
const SPANISH_ACCENT = /[ñáéíóúü¿¡]/i;
const SPANISH_WORDS =
  /\b(?:hola|gracias|buenos|buenas|por favor|qué|cómo|cuál|cuándo|dónde|cuánto|quién|porque|también|mañana|hoy|ahora|siempre|nunca|tengo|quiero|puedes|podrías|dime|cuéntame|recuerda|recuérdame|acuérdate|olvida|borra|guarda|memoriza|recuerdos?|abre|cierra|pon|ponme|quita|enciende|apaga|activa|reproduce|busca|llama|envía|crea|necesito|ayúdame|señor|señora|música|batería|hora|clima|noticias|correo|trabajo|comida|rutina|alarma|temporizador|linterna|volumen|teléfono|móvil|celular|ajustes|cámara|visión|orbe|humanoide)\b/i;

/** Is this sentence Spanish? An accent or a Spanish-only word is enough. */
export function isSpanish(text: string): boolean {
  return SPANISH_ACCENT.test(text) || SPANISH_WORDS.test(text);
}

/** Is this sentence Hindi? One Hindi name in an English sentence doesn't make it Hindi. */
export function isHindi(text: string): boolean {
  const words = text.match(/[\p{L}\p{M}]+/gu) ?? [];
  const deva = words.filter((w) => /[\u0900-\u097f]/.test(w)).length;
  return deva > 0 && deva >= words.length / 3;
}

/** Added to the rules for one answer: the language of what was just said, so earlier talk in another one doesn't decide. */
export function replyIn(said: string, lang: string): string {
  // Repeated at the very end of the system message, after lookup/memory notes:
  // models otherwise drift back to English on English-heavy instructions or history.
  if (/^es/i.test(lang))
    return ' Recuerda: responde ahora en español natural y hablado. No escribas ni hables en inglés salvo nombres propios, marcas o términos técnicos sin traducción.';
  if (!/^en/.test(lang)) return ''; // Hindi and Portuguese are chosen in Settings
  const words = said.match(/[\p{L}\p{M}]+/gu) ?? [];
  if (isSpanish(said))
    return ' El usuario acaba de hablar en español: responde ahora en español natural y hablado, nunca en inglés salvo nombres propios o marcas.';
  if (!words.length) return '';
  const hinglish = said.match(HINGLISH)?.length ?? 0;
  if (isHindi(said) || (hinglish >= 2 && hinglish >= words.length / 4) || (hinglish === 1 && words.length <= 3))
    return ' The user just spoke Hindi: answer this in simple Hindi, in Devanagari script.';
  if (words.some((w) => /[^\p{Script=Latin}\p{M}\u0900-\u097f]/u.test(w))) return ' Answer in the language of the user’s last message.';
  return ' The user just spoke English: answer this in English only, whatever language was used earlier.';
}
