// Pluggable LLM layer. The app works fully without any provider; a provider is
// only constructed when the student pastes their own key (kept in localStorage
// on their device, sent only to the provider's own API).
export interface LlmProvider {
  id: string;
  label: string;
  generate(prompt: string, opts?: { json?: boolean }): Promise<string>;
  ocrImage?(base64: string, mime: string): Promise<string>;
}

export class GeminiProvider implements LlmProvider {
  id = 'gemini';
  label = 'Google Gemini (your key)';
  constructor(private key: string, private model = 'gemini-2.5-flash-lite') {}

  private async call(parts: unknown[], json = false): Promise<string> {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.key },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 1024, ...(json ? { responseMimeType: 'application/json' } : {}) },
      }),
    });
    if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = await res.json();
    return (data?.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? '').join('');
  }

  generate(prompt: string, opts?: { json?: boolean }) {
    return this.call([{ text: prompt }], opts?.json);
  }

  ocrImage(base64: string, mime: string) {
    return this.call([
      { text: 'Transcribe all text in this photo of lecture notes exactly, keeping Vietnamese diacritics. Put section titles on their own line prefixed with "# ". Output only the transcription.' },
      { inline_data: { mime_type: mime, data: base64 } },
    ]);
  }
}

/** Test double used by unit tests and the "simulate" switch. */
export class ScriptedProvider implements LlmProvider {
  id = 'scripted';
  label = 'Scripted';
  constructor(private reply: (prompt: string) => string) {}
  async generate(prompt: string) {
    return this.reply(prompt);
  }
}
