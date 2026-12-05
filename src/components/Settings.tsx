import { useId, useState } from 'react';
import { ChevronDown, Globe, KeyRound, Palette, PlugZap, ShieldCheck, Sparkles, Trash2, WifiOff } from 'lucide-react';
import { useApp } from '../ctx';
import { LANGS, LOCALE_INFO, type Lang } from '../i18n';
import { GeminiProvider } from '../lib/llm';
import { ThemeCards } from './ThemePicker';
import { AiStatusChip } from './AiStatusChip';
import { Card } from './ui';

export function SettingsView() {
  const { t, settings, updateSettings, docsApi, setProgress } = useApp();
  const [test, setTest] = useState<string | null>(null);
  const langId = useId();
  const keyId = useId();
  const modelId = useId();
  const semanticId = useId();

  return (
    <section className="view">
      <header className="view-head">
        <h1 tabIndex={-1}>{t.set_title}</h1>
      </header>

      <div className="settings-stack">
        {/* Language */}
        <Card as="section">
          <div className="settings-card-head">
            <span className="settings-icon" aria-hidden="true">
              <Globe size={19} strokeWidth={1.75} />
            </span>
            <h2>{t.set_lang}</h2>
          </div>
          <div className="field lang-select-field">
            <label htmlFor={langId} className="visually-hidden">
              {t.set_lang}
            </label>
            <div className="select-wrap">
              <select
                id={langId}
                className="select-control"
                value={settings.lang}
                onChange={(e) => updateSettings({ lang: e.target.value as Lang })}
              >
                {LANGS.map((code) => (
                  <option key={code} value={code} lang={code}>
                    {LOCALE_INFO[code].nativeName}
                  </option>
                ))}
              </select>
              <ChevronDown size={16} strokeWidth={2} className="select-chev" aria-hidden="true" />
            </div>
          </div>
        </Card>

        {/* Appearance */}
        <Card as="section">
          <div className="settings-card-head">
            <span className="settings-icon" aria-hidden="true">
              <Palette size={19} strokeWidth={1.75} />
            </span>
            <h2>{t.theme_title}</h2>
          </div>
          <ThemeCards t={t} value={settings.theme} onChange={(theme) => updateSettings({ theme })} />
        </Card>

        {/* AI mode */}
        <Card as="section">
          <div className="settings-card-head">
            <span className="settings-icon" aria-hidden="true">
              <Sparkles size={19} strokeWidth={1.75} />
            </span>
            <h2>{t.set_ai}</h2>
          </div>

          <div className="radio-group" role="radiogroup" aria-label={t.set_ai}>
            <label className={`radio-card${settings.ai === 'offline' ? ' on' : ''}`}>
              <input
                type="radio"
                name="ai-mode"
                checked={settings.ai === 'offline'}
                onChange={() => updateSettings({ ai: 'offline' })}
              />
              <span className="radio-card-body">
                <span className="radio-card-title">
                  <WifiOff size={15} strokeWidth={1.75} aria-hidden="true" />
                  {t.mode_offline}
                </span>
                <span className="radio-card-desc">{t.set_ai_offline_desc}</span>
              </span>
            </label>

            <label className={`radio-card${settings.ai === 'gemini' ? ' on' : ''}`}>
              <input
                type="radio"
                name="ai-mode"
                checked={settings.ai === 'gemini'}
                onChange={() => updateSettings({ ai: 'gemini' })}
              />
              <span className="radio-card-body">
                <span className="radio-card-title">
                  <KeyRound size={15} strokeWidth={1.75} aria-hidden="true" />
                  {t.mode_llm}
                </span>
                <span className="radio-card-desc">{t.set_ai_llm_desc}</span>
              </span>
            </label>
          </div>

          <div className="semantic-setting">
            <div className="semantic-setting-row">
              <label className="switch-field" htmlFor={semanticId}>
                <input
                  id={semanticId}
                  type="checkbox"
                  role="switch"
                  className="switch-input"
                  checked={settings.semanticSearch}
                  onChange={(e) => updateSettings({ semanticSearch: e.target.checked })}
                />
                <span>{t.sem_toggle_label}</span>
              </label>
              <AiStatusChip />
            </div>
            <p className="semantic-setting-desc">{t.sem_tooltip}</p>
          </div>

          {settings.ai === 'gemini' && (
            <div className="key-fields">
              <div className="field-grid">
                <div className="field">
                  <label htmlFor={keyId}>{t.set_key}</label>
                  <input
                    id={keyId}
                    type="password"
                    autoComplete="off"
                    value={settings.geminiKey}
                    onChange={(e) => updateSettings({ geminiKey: e.target.value })}
                    placeholder="AIza…"
                  />
                </div>
                <div className="field">
                  <label htmlFor={modelId}>{t.set_model}</label>
                  <input
                    id={modelId}
                    value={settings.geminiModel}
                    onChange={(e) => updateSettings({ geminiModel: e.target.value })}
                  />
                </div>
              </div>
              <div className="row">
                <button
                  type="button"
                  className="btn"
                  disabled={!settings.geminiKey.trim()}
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
                  <PlugZap size={16} strokeWidth={1.75} aria-hidden="true" />
                  {t.set_test}
                </button>
                {test && (
                  <span className="muted small" role="status" aria-live="polite">
                    {test}
                  </span>
                )}
              </div>
            </div>
          )}
        </Card>

        {/* Privacy & reset */}
        <Card as="section">
          <div className="settings-card-head">
            <span className="settings-icon danger" aria-hidden="true">
              <ShieldCheck size={19} strokeWidth={1.75} />
            </span>
            <h2>{t.set_privacy}</h2>
          </div>
          <p className="privacy-copy">{t.set_privacy_body}</p>
          <button
            type="button"
            className="btn danger"
            onClick={async () => {
              if (!confirm(t.set_reset_confirm)) return;
              await docsApi.clearAll();
              setProgress(() => ({ attempts: [], cards: [], exams: [] }));
              localStorage.removeItem('lecturelens.exam.v1');
              updateSettings({ geminiKey: '', ai: 'offline', courseName: '' });
            }}
          >
            <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
            {t.set_reset}
          </button>
        </Card>
      </div>
    </section>
  );
}
