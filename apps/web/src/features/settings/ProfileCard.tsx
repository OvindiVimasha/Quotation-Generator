import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { normalizePhone } from '@qg/shared';
import { useAuth } from '../auth/AuthContext';
import { OfflineError } from '../../sync/api';
import { fileToLogo } from './logo';

/**
 * The details printed on every quote: name, business name, phone and logo.
 * Saving needs a connection because the customer's PDF is made on the
 * server from this profile.
 */
export function ProfileCard() {
  const { t } = useTranslation();
  const { technician, updateProfile } = useAuth();
  const [name, setName] = useState(technician?.name ?? '');
  const [business, setBusiness] = useState(technician?.businessName ?? '');
  const [phone, setPhone] = useState(technician?.publicPhone ?? '');
  const [logo, setLogo] = useState<string | null>(technician?.logoDataUrl ?? null);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function pickLogo(file: File | undefined) {
    if (!file) return;
    setMsg(null);
    try {
      setLogo(await fileToLogo(file));
    } catch {
      setMsg({ kind: 'err', text: t('profile.errors.logo') });
    }
  }

  async function save() {
    setMsg(null);
    if (!name.trim()) return setMsg({ kind: 'err', text: t('auth.errors.nameRequired') });
    if (phone.trim() && !normalizePhone(phone).ok) {
      return setMsg({ kind: 'err', text: t('profile.errors.phone') });
    }
    setBusy(true);
    try {
      await updateProfile({
        name, businessName: business.trim() || null, publicPhone: phone.trim() || null, logoDataUrl: logo,
      });
      setMsg({ kind: 'ok', text: t('profile.saved') });
    } catch (e) {
      setMsg({
        kind: 'err',
        text: e instanceof OfflineError ? t('profile.needOnline') : t('auth.errors.generic'),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card profile-card">
      <h2>{t('profile.title')}</h2>
      <p className="muted small">{t('profile.hint')}</p>

      <div className="logo-row">
        {logo ? <img className="logo-preview" src={logo} alt="" /> : <div className="logo-preview logo-empty" aria-hidden />}
        <div className="logo-actions">
          <label className="btn-secondary logo-pick">
            {t('profile.chooseLogo')}
            <input type="file" accept="image/*" hidden
              onChange={(e) => { void pickLogo(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
          {logo && (
            <button type="button" className="btn-secondary btn-danger-text" onClick={() => setLogo(null)}>
              {t('profile.removeLogo')}
            </button>
          )}
        </div>
      </div>

      <label className="field">
        <span className="field-label">{t('profile.name')}</span>
        <input className="field-input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="field">
        <span className="field-label">{t('profile.businessName')}</span>
        <input className="field-input" value={business} maxLength={80} onChange={(e) => setBusiness(e.target.value)} />
      </label>
      <label className="field">
        <span className="field-label">{t('profile.publicPhone')}</span>
        <input className="field-input" type="tel" inputMode="tel" value={phone} placeholder={technician?.phone}
          onChange={(e) => setPhone(e.target.value)} />
        <span className="muted small">{t('profile.publicPhoneHint')}</span>
      </label>

      {msg && <div className={msg.kind === 'ok' ? 'notice' : 'form-error'} role="status">{msg.text}</div>}
      <button className="btn-primary" disabled={busy} onClick={() => void save()}>{t('common.save')}</button>
    </section>
  );
}
