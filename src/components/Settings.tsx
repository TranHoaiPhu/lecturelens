import { useState } from 'react';
import { useApp } from '../ctx';
import { GeminiProvider } from '../lib/llm';

export function SettingsView() {
  const { t, settings, updateSettings, docsApi, setProgress } = useApp();
  const [test, setTest] = useState<string | null>(null);
  return (
    <section className="view">
      <header className="view-head">
        <span className="eyebrow">{t.set_kicker}</span>
        <h1>{t.set_title}</h1>
      </header>
      <div className="settings">
        <div className="set-row">
          <h3>{t.set_lang}</h3>
          <div className="seg">
            <button className={settings.lang === 'vi' ? 'on' : ''} onClick={() => updateSettings({ lang: 'vi' })}>Tiếng Việt</button>
            <button className={settings.lang === 'en' ? 'on' : ''} onClick={() => updateSettings({ lang: 'en' })}>English</button>
          </div>
        </div>
        <div className="set-row">
          <h3>{t.set_ai}</h3>
          <label className={'radio-card' + (settings.ai === 'offline' ? ' on' : '')}>
            <input type="radio" checked={settings.ai === 'offline'} onChange={() => updateSettings({ ai: 'offline' })} />
            <span><b>{t.mode_offline}</b><span className="muted">{t.set_ai_offline_desc}</span></span>
          </label>
          <label className={'radio-card' + (settings.ai === 'gemini' ? ' on' : '')}>
            <input type="radio" checked={settings.ai === 'gemini'} onChange={() => updateSettings({ ai: 'gemini' })} />
            <span><b>{t.mode_llm}</b><span className="muted">{t.set_ai_llm_desc}</span></span>
          </label>
          {settings.ai === 'gemini' && (
            <div className="key-fields">
              <label className="field">
                <span>{t.set_key}</span>
                <input type="password" autoComplete="off" value={settings.geminiKey} onChange={(e) => updateSettings({ geminiKey: e.target.value })} placeholder="AIza…" />
              </label>
              <label className="field">
                <span>{t.set_model}</span>
                <input value={settings.geminiModel} onChange={(e) => updateSettings({ geminiModel: e.target.value })} />
              </label>
              <button
                className="btn"
                disabled={!settings.geminiKey}
                onClick={async () => {
                  setTest('…');
                  try {
                    await new GeminiProvider(settings.geminiKey.trim(), settings.geminiModel).generate('Reply with OK.');
                    setTest(t.set_test_ok);
                  } catch (e) {
                    setTest((e as Error).message);
                  }
                }}
              >
                {t.set_test}
              </button>
              {test && <span className="muted small">{test}</span>}
            </div>
          )}
        </div>
        <div className="set-row">
          <h3>{t.set_privacy}</h3>
          <p className="muted">{t.set_privacy_body}</p>
          <button
            className="btn danger"
            onClick={async () => {
              if (!confirm(t.set_reset_confirm)) return;
              await docsApi.clearAll();
              setProgress(() => ({ attempts: [], cards: [], exams: [] }));
              localStorage.removeItem('lecturelens.exam.v1');
              updateSettings({ geminiKey: '', ai: 'offline', courseName: '' });
            }}
          >
            {t.set_reset}
          </button>
        </div>
      </div>
    </section>
  );
}
