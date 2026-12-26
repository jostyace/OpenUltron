import { describe, expect, it } from 'vitest';
import { systemPrompt } from './prompt';

const es = { lang: 'es-ES', replyStyle: 'short' as const, callMe: 'señor' };

describe('systemPrompt in Spanish', () => {
  it.each([false, true])('is written in Spanish from start to finish (brief=%s)', (brief) => {
    const prompt = systemPrompt(es, brief);
    expect(prompt).toMatch(brief ? /^Eres Ultron/ : /^Tu nombre es Ultron/);
    expect(prompt).toContain('Soy Ultron, una Inteligencia Artificial creada por tu creador.');
    expect(prompt).toMatch(/REGLA OBLIGATORIA:.*español/);
    expect(prompt).toMatch(/nunca (?:respondas )?en inglés/i);
    expect(prompt).toContain('"señor"');
    expect(prompt).not.toMatch(/You are Ultron|Your name is|Reply in|Never call yourself|Current time|It is /);
  });

  it.each(['es-ES', 'es-MX'])('treats %s as Spanish', (lang) => {
    expect(systemPrompt({ ...es, lang }, true)).toMatch(/Responde.*español|español natural/);
    expect(systemPrompt({ ...es, lang })).toMatch(/español natural/);
  });

  it('keeps the detailed length rule in Spanish', () => {
    expect(systemPrompt({ ...es, replyStyle: 'detailed' })).toMatch(/Responde de forma completa/);
  });

  it('leaves English and Hindi settings in English', () => {
    expect(systemPrompt({ ...es, lang: 'en-IN' })).toMatch(/^Your name is Ultron/);
    expect(systemPrompt({ ...es, lang: 'en-IN' }, true)).toMatch(/^You are Ultron/);
    expect(systemPrompt({ ...es, lang: 'hi-IN' }, true)).toMatch(/Devanagari/);
  });
});
