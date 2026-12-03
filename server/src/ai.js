// Провайдер AI-ассистента. Gemini (GEMINI_API_KEY) имеет приоритет; без него — прежний Anthropic (ANTHROPIC_API_KEY).
// Ключи читаются только из окружения и нигде не логируются.
import Anthropic from '@anthropic-ai/sdk';

export const provider = () => (process.env.GEMINI_API_KEY ? 'gemini' : process.env.ANTHROPIC_API_KEY ? 'anthropic' : null);
export const aiConfigured = () => provider() !== null;
export const geminiModel = () => process.env.GEMINI_MODEL || 'gemini-2.5-flash';

/** history: [{role:'user'|'assistant', content}], userContent: итоговый текст запроса. Возвращает строку ответа. */
export async function generate({ system, history, userContent, maxTokens = 1200, anthropicModel }) {
  if (provider() === 'gemini') {
    const { GoogleGenAI } = await import('@google/genai');
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const contents = [...history.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })), { role: 'user', parts: [{ text: userContent }] }];
    const resp = await ai.models.generateContent({ model: geminiModel(), contents, config: { systemInstruction: system, maxOutputTokens: maxTokens, temperature: 0.2 } });
    return (resp.text || '').trim();
  }
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const resp = await client.messages.create({ model: anthropicModel, max_tokens: maxTokens, system, messages: [...history.map((m) => ({ role: m.role, content: m.content })), { role: 'user', content: userContent }] });
  return resp.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
}
