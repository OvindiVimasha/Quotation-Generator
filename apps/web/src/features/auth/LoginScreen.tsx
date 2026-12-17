import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { checkPin, PIN_LENGTH, type Lang, type Trade } from '@qg/shared';
import { useAuth } from './AuthContext.js';
import { LanguagePicker } from '../../app/LanguagePicker.js';
import { OfflineError } from '../../sync/api.js';
import './login.css';

type Mode = 'login' | 'register';

interface ServerError {
  message: string;
  body?: {
    error?: string;
    attemptsRemaining?: number;
    lockedUntil?: number | null;
    reason?: string;
  };
}

export function LoginScreen() {
  const { t, i18n } = useTranslation();
  const auth = useAuth();

  const [mode, setMode] = useState<Mode>('login');
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [name, setName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [trade, setTrade] = useState<Trade>('both');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function describeError(err: unknown): string {
    if (err instanceof OfflineError) return t('auth.errors.offline');

    const e = err as ServerError;
    const code = e.body?.error ?? e.message;

    switch (code) {
      case 'invalid_credentials': {
        const left = e.body?.attemptsRemaining;
        return typeof left === 'number' && left > 0
          ? t('auth.errors.wrongPinWithCount', { count: left })
          : t('auth.errors.wrongPin');
      }
      case 'locked': {
        const until = e.body?.lockedUntil;
        const mins = until ? Math.max(1, Math.ceil((until - Date.now()) / 60000)) : 1;
        return t('auth.errors.locked', { count: mins });
      }
      case 'phone_taken': return t('auth.errors.phoneTaken');
      case 'invalid_phone': return t('auth.errors.invalidPhone');
      case 'invalid_pin':
        return e.body?.reason === 'weak'
          ? t('auth.errors.weakPin')
          : t('auth.errors.invalidPin');
      default: return t('auth.errors.generic');
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const problem = checkPin(pin);
    if (problem) {
      setError(problem === 'weak' ? t('auth.errors.weakPin') : t('auth.errors.invalidPin'));
      return;
    }
    if (mode === 'register' && !name.trim()) {
      setError(t('auth.errors.nameRequired'));
      return;
    }

    setBusy(true);
    try {
      if (mode === 'login') {
        await auth.login(phone, pin);
      } else {
        await auth.register({
          phone, pin, name: name.trim(),
          businessName: businessName.trim() || undefined,
          lang: i18n.language as Lang, trade,
        });
      }
    } catch (err) {
      setError(describeError(err));
      setPin('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <div className="login-card">
        <h1 className="login-title">{t('app.name')}</h1>
        <p className="muted small">{t('app.tagline')}</p>

        <div className="login-tabs" role="tablist">
          <button
            type="button" role="tab" aria-selected={mode === 'login'}
            className={'login-tab' + (mode === 'login' ? ' is-active' : '')}
            onClick={() => { setMode('login'); setError(null); }}
          >
            {t('auth.login')}
          </button>
          <button
            type="button" role="tab" aria-selected={mode === 'register'}
            className={'login-tab' + (mode === 'register' ? ' is-active' : '')}
            onClick={() => { setMode('register'); setError(null); }}
          >
            {t('auth.register')}
          </button>
        </div>

        <form onSubmit={submit} noValidate>
          <label className="field">
            <span className="field-label">{t('auth.phone')}</span>
            <input
              className="field-input tnum"
              type="tel"
              /* numeric keypad on Android, and autofill knows what this is */
              inputMode="tel"
              autoComplete="tel"
              name="phone"
              placeholder="077 123 4567"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              required
            />
          </label>

          {mode === 'register' && (
            <>
              <label className="field">
                <span className="field-label">{t('auth.name')}</span>
                <input
                  className="field-input" type="text" autoComplete="name"
                  value={name} onChange={(e) => setName(e.target.value)} required
                />
              </label>
              <label className="field">
                <span className="field-label">{t('auth.businessName')}</span>
                <input
                  className="field-input" type="text" autoComplete="organization"
                  value={businessName} onChange={(e) => setBusinessName(e.target.value)}
                />
              </label>
              <div className="field">
                <span className="field-label">{t('auth.trade')}</span>
                <div className="trade-row">
                  {(['ac', 'plumbing', 'both'] as Trade[]).map((tr) => (
                    <button
                      key={tr} type="button"
                      className={'trade-btn' + (trade === tr ? ' is-active' : '')}
                      aria-pressed={trade === tr}
                      onClick={() => setTrade(tr)}
                    >
                      {t('auth.trades.' + tr)}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          <label className="field">
            <span className="field-label">
              {t('auth.pin')} <span className="muted small">({PIN_LENGTH} {t('auth.digits')})</span>
            </span>
            <input
              className="field-input pin-input tnum"
              type="password"
              /* numeric keypad, and never autocorrected or capitalised */
              inputMode="numeric"
              pattern="\d*"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              maxLength={PIN_LENGTH}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
              required
            />
          </label>

          {error && <div className="form-error" role="alert">{error}</div>}

          <button className="btn-primary" type="submit" disabled={busy}>
            {busy ? t('common.loading') : mode === 'login' ? t('auth.login') : t('auth.register')}
          </button>
        </form>

        {mode === 'login' && (
          <p className="muted small login-help">{t('auth.forgotPin')}</p>
        )}

        <div className="login-lang">
          <LanguagePicker />
        </div>
      </div>
    </div>
  );
}
