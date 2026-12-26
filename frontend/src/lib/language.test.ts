import { describe, expect, it } from 'vitest';
import { isHindi, isSpanish, replyIn } from './language';

describe('isSpanish', () => {
  it.each(['Hola, ¿cómo estás?', 'Abre la cámara', 'Ponme música', '¿Qué hora es?', 'Recuérdame a las cinco'])('Spanish: %s', (t) => expect(isSpanish(t)).toBe(true));
  it.each(['Open WhatsApp.', 'Good morning, sir', 'Play Tum Hi Ho by Arijit Singh'])('not Spanish: %s', (t) => expect(isSpanish(t)).toBe(false));
});

describe('isHindi (which voice reads it)', () => {
  it.each(['आज मौसम अच्छा है', 'YouTube Music खोल दिया, sir', 'नमस्ते'])('Hindi: %s', (t) => expect(isHindi(t)).toBe(true));
  it.each(['The word is नमस्ते, it means hello to you', 'Good morning, sir', '12:30', ''])('not Hindi: %s', (t) => expect(isHindi(t)).toBe(false));
});

describe('replyIn', () => {
  it.each(['What is the weather today?', 'Call me tomorrow', 'Switch to humanoid', 'Play Tum Hi Ho by Arijit Singh on the speaker'])('English: %s', (t) =>
    expect(replyIn(t, 'en-IN')).toMatch(/in English only/),
  );
  it.each(['आज मौसम कैसा है', 'aaj mausam kaisa hai', 'mujhe batao kya time hua', 'kya hai'])('Hindi: %s', (t) =>
    expect(replyIn(t, 'en-IN')).toMatch(/in simple Hindi/),
  );
  it('leaves a language chosen in Settings alone', () => {
    expect(replyIn('What is the weather?', 'hi-IN')).toBe('');
    expect(replyIn('What is the weather?', 'pt-BR')).toBe('');
  });
  it('ends Spanish settings with a final Spanish lock', () => {
    for (const lang of ['es-ES', 'es-MX']) {
      const note = replyIn('What is the weather?', lang);
      expect(note).toMatch(/responde ahora en español natural/);
      expect(note).toMatch(/No escribas ni hables en inglés/);
    }
    expect(replyIn('Hola, ¿qué hora es?', 'es-ES')).toMatch(/español natural/);
  });
  it('answers in Spanish when an English UI hears Spanish', () => {
    expect(replyIn('Hola, ¿qué hora es?', 'en-IN')).toMatch(/en español natural/);
    expect(replyIn('Abre la cámara', 'en-US')).toMatch(/en español natural/);
    expect(replyIn('Abre la cámara', 'en-US')).toMatch(/nunca en inglés/);
  });
  it('says nothing about numbers alone', () => expect(replyIn('12', 'en-IN')).toBe(''));
});
