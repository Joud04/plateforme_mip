import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import Icon from '../components/Icon';
import { Button, Input, Avatar } from '../components/primitives';
import DentalChart from '../components/DentalChart';
import { API_URL } from '../lib/api';

/**
 * 📱 Vue passeport autonome — cible du QR code (`/passport/view/:patientId`).
 *
 * Route EXEMPTÉE du redirect global marketing (montée avant la logique d'auth
 * de App.jsx). Un téléphone qui scanne le QR sans session desktop n'est PAS
 * renvoyé vers /abonnement : il obtient un portail de connexion médical intégré
 * (Patient / Praticien / Laboratoire). Une fois connecté, la session est hydratée
 * en place et le passeport se révèle immédiatement — sans boucle externe.
 *
 * Le périmètre est appliqué CÔTÉ BACKEND (`GET /api/patients/:id`) :
 *   - Patient  → historique global complet.
 *   - Praticien / Laboratoire → uniquement les actes qu'il a réalisés (accès par acte).
 */

const ongletStyle = (active) => ({
  flex: 1, padding: '8px 10px', borderRadius: 7, border: 'none', cursor: 'pointer',
  background: active ? 'var(--surface)' : 'transparent',
  color: active ? 'var(--ink-1)' : 'var(--ink-2)',
  fontSize: 12.5, fontWeight: active ? 600 : 400,
  boxShadow: active ? 'var(--shadow-1)' : 'none',
});

export default function PassportView({ onAuthChange }) {
  const { patientId } = useParams();

  const [user, setUser] = useState(() => { try { return JSON.parse(localStorage.getItem('user') || 'null'); } catch { return null; } });
  const [patient, setPatient] = useState(null);
  const [loading, setLoading] = useState(true);
  const [erreur, setErreur] = useState('');
  const [toothSel, setToothSel] = useState('');

  // Portail de connexion intégré
  const [tab, setTab] = useState('praticien');            // 'praticien' | 'labo' | 'patient'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otpStep, setOtpStep] = useState('email');        // 'email' → 'code'
  const [otpCode, setOtpCode] = useState('');
  const [otpInfo, setOtpInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const [loginErr, setLoginErr] = useState('');

  const modeOtp = tab === 'patient';

  // Charge le passeport (le backend applique le périmètre par rôle : global patient / par acte praticien).
  const chargerPasseport = useCallback(async () => {
    setLoading(true); setErreur('');
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/patients/${patientId}`, {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.status === 401) {
        // Pas de session valide → on retombe sur le portail de connexion.
        setPatient(null); setUser(null);
        localStorage.removeItem('user'); localStorage.removeItem('token');
      } else if (res.ok) {
        setPatient(await res.json());
      } else if (res.status === 403 || res.status === 404) {
        setPatient(null);
        setErreur("Vous n'êtes pas autorisé à consulter ce passeport.");
      } else {
        setPatient(null); setErreur('Passeport momentanément indisponible.');
      }
    } catch {
      setErreur('Impossible de contacter le serveur.');
    } finally {
      setLoading(false);
    }
  }, [patientId]);

  useEffect(() => { chargerPasseport(); }, [chargerPasseport]);

  const apresConnexion = async (data) => {
    localStorage.setItem('token', data.token);
    localStorage.setItem('user', JSON.stringify(data.user));
    setUser(data.user);
    if (onAuthChange) onAuthChange();   // synchronise la session globale (App)
    await chargerPasseport();           // révèle le passeport EN PLACE (aucune redirection)
  };

  const seConnecter = async (e) => {
    e.preventDefault(); setBusy(true); setLoginErr('');
    try {
      const res = await fetch(`${API_URL}/api/login`, {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) await apresConnexion(data);
      else setLoginErr(data.message || 'Email ou mot de passe incorrect.');
    } catch { setLoginErr('Impossible de contacter le serveur.'); }
    finally { setBusy(false); }
  };

  const demanderCode = async (e) => {
    e.preventDefault(); setBusy(true); setLoginErr(''); setOtpInfo('');
    try {
      const res = await fetch(`${API_URL}/api/patient/login/request-otp`, {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setOtpStep('code');
        if (data.dev_code) { setOtpCode(data.dev_code); setOtpInfo(`Mode test — votre code : ${data.dev_code}`); }
        else setOtpInfo("Un code de connexion vient d'être envoyé à votre email.");
      } else setLoginErr(data.message || "Impossible d'envoyer le code.");
    } catch { setLoginErr('Impossible de contacter le serveur.'); }
    finally { setBusy(false); }
  };

  const verifierCode = async (e) => {
    e.preventDefault(); setBusy(true); setLoginErr('');
    try {
      const res = await fetch(`${API_URL}/api/patient/login/verify-otp`, {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, code: otpCode }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) await apresConnexion(data);
      else setLoginErr(data.message || 'Code incorrect ou expiré.');
    } catch { setLoginErr('Impossible de contacter le serveur.'); }
    finally { setBusy(false); }
  };

  const seDeconnecter = () => {
    localStorage.removeItem('token'); localStorage.removeItem('user');
    setUser(null); setPatient(null); setErreur(''); setOtpStep('email'); setOtpCode('');
  };

  // ── Chrome commun (bandeau médical) ─────────────────────────────────────────
  const shell = (children) => (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '24px 16px 48px' }}>
      <div style={{ width: '100%', maxWidth: 560 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
          <Icon name="logo-mark" size={26} />
          <div style={{ fontWeight: 600, fontSize: 13.5, letterSpacing: '-0.01em' }}>
            MIP <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>· Passeport Implantaire</span>
          </div>
        </div>
        {children}
        <div style={{ marginTop: 28, display: 'flex', gap: 14, fontSize: 11, color: 'var(--ink-4)', justifyContent: 'center' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Icon name="shield" size={11} /> RGPD · HDS</span>
          <span>·</span><span>Données de santé chiffrées</span>
        </div>
      </div>
    </div>
  );

  // ── État : chargement initial ────────────────────────────────────────────────
  if (loading) {
    return shell(
      <div style={{ padding: 48, textAlign: 'center', color: 'var(--ink-3)', fontSize: 13 }}>
        Chargement du passeport…
      </div>
    );
  }

  // ── État : authentifié mais accès refusé (praticien sans acte / hors dossier) ─
  if (!patient && user) {
    return shell(
      <div style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius)', background: 'var(--surface)', padding: 28, textAlign: 'center' }}>
        <Icon name="alert" size={28} stroke="var(--danger)" />
        <div style={{ marginTop: 12, fontWeight: 600, color: 'var(--ink-1)' }}>Accès non autorisé</div>
        <p style={{ fontSize: 12.5, color: 'var(--ink-3)', lineHeight: 1.5, marginTop: 8 }}>
          {erreur || "Ce compte n'a pas accès à ce passeport."}
        </p>
        <div style={{ marginTop: 16 }}>
          <Button variant="secondary" onClick={seDeconnecter}>Changer de compte</Button>
        </div>
      </div>
    );
  }

  // ── État : NON connecté → portail de connexion intégré ───────────────────────
  if (!patient) {
    return shell(
      <div style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius)', background: 'var(--surface)', padding: 24 }}>
        <h1 className="serif" style={{ fontSize: 24, fontWeight: 500, margin: '0 0 6px', letterSpacing: '-0.01em' }}>Accéder au passeport</h1>
        <p style={{ color: 'var(--ink-3)', fontSize: 13, lineHeight: 1.5, margin: '0 0 20px' }}>
          Connectez-vous pour consulter ce passeport implantaire sécurisé.
        </p>

        <div style={{ display: 'flex', gap: 4, padding: 3, background: 'var(--surface-3)', borderRadius: 8, marginBottom: 20 }}>
          <button type="button" onClick={() => { setTab('patient'); setLoginErr(''); }} style={ongletStyle(tab === 'patient')}>Patient</button>
          <button type="button" onClick={() => { setTab('praticien'); setLoginErr(''); }} style={ongletStyle(tab === 'praticien')}>Praticien</button>
          <button type="button" onClick={() => { setTab('labo'); setLoginErr(''); }} style={ongletStyle(tab === 'labo')}>Laboratoire</button>
        </div>

        {!modeOtp && (
          <form onSubmit={seConnecter}>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 }}>Email professionnel</label>
            <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="contact@clinique.com" leading={<Icon name="mail" size={15} />} style={{ height: 42, marginBottom: 16 }} />
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 }}>Mot de passe</label>
            <Input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" leading={<Icon name="lock" size={15} />} style={{ height: 42, marginBottom: 18 }} />
            {loginErr && <div style={{ padding: '10px 12px', marginBottom: 16, background: 'var(--danger-bg)', color: 'var(--danger)', border: '1px solid var(--border-2)', borderRadius: 8, fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 8 }}><Icon name="alert" size={14} />{loginErr}</div>}
            <Button type="submit" size="lg" disabled={busy} style={{ width: '100%', height: 44 }}>{busy ? 'Connexion…' : 'Se connecter →'}</Button>
          </form>
        )}

        {modeOtp && (
          <form onSubmit={otpStep === 'email' ? demanderCode : verifierCode}>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 }}>Votre adresse email</label>
            <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="vous@email.com" leading={<Icon name="mail" size={15} />} disabled={otpStep === 'code'} style={{ height: 42, marginBottom: 16 }} />
            {otpStep === 'code' && (
              <>
                <label style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 }}>Code reçu par email</label>
                <Input required inputMode="numeric" value={otpCode} onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="123456" leading={<Icon name="lock" size={15} />} style={{ height: 42, marginBottom: 16, letterSpacing: '0.3em' }} />
              </>
            )}
            {otpInfo && <div style={{ padding: '10px 12px', marginBottom: 16, background: 'var(--accent-bg)', color: 'var(--accent)', border: '1px solid var(--accent-border)', borderRadius: 8, fontSize: 12.5 }}>{otpInfo}</div>}
            {loginErr && <div style={{ padding: '10px 12px', marginBottom: 16, background: 'var(--danger-bg)', color: 'var(--danger)', border: '1px solid var(--border-2)', borderRadius: 8, fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 8 }}><Icon name="alert" size={14} />{loginErr}</div>}
            <Button type="submit" size="lg" disabled={busy} style={{ width: '100%', height: 44 }}>{busy ? 'Veuillez patienter…' : otpStep === 'email' ? 'Recevoir un code →' : 'Se connecter →'}</Button>
            {otpStep === 'code' && (
              <button type="button" onClick={() => { setOtpStep('email'); setOtpCode(''); setOtpInfo(''); setLoginErr(''); }} style={{ marginTop: 14, background: 'none', border: 'none', color: 'var(--accent)', fontSize: 12.5, cursor: 'pointer', fontWeight: 500 }}>← Changer d'email / renvoyer un code</button>
            )}
          </form>
        )}
      </div>
    );
  }

  // ── État : authentifié → passeport révélé ────────────────────────────────────
  const fullName = `${patient.first_name || patient.prenom || ''} ${patient.last_name || patient.nom || ''}`.trim();
  const implants = patient.implants || [];
  const estPatient = !!user?.f_syspatient;
  const actesTooth = toothSel ? implants.filter((im) => String(im.tooth_palmer_number) === String(toothSel)) : [];

  return shell(
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Identité */}
      <div style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius)', background: 'var(--surface)', padding: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Avatar name={fullName} size={44} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 15, fontWeight: 600 }}>{fullName || 'Patient'}</div>
            <div style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>
              {patient.date_birth ? `Né(e) le ${new Date(patient.date_birth).toLocaleDateString('fr-FR')}` : 'Passeport implantaire'}
            </div>
          </div>
          <button type="button" onClick={seDeconnecter} title="Se déconnecter" style={{ background: 'none', border: '1px solid var(--border)', borderRadius: 8, padding: '6px 10px', fontSize: 12, color: 'var(--ink-2)', cursor: 'pointer' }}>
            Quitter
          </button>
        </div>
        {/* Badge de périmètre */}
        <div style={{ marginTop: 12, fontSize: 11.5, display: 'inline-flex', alignItems: 'center', gap: 6, padding: '3px 9px', borderRadius: 999,
          color: estPatient ? '#0d9488' : 'var(--ink-2)',
          background: estPatient ? 'rgba(20,184,166,0.12)' : 'var(--surface-2)',
          border: `1px solid ${estPatient ? 'rgba(20,184,166,0.35)' : 'var(--border)'}` }}>
          <Icon name="shield" size={12} />
          {estPatient ? 'Vue complète — votre historique implantaire' : 'Accès par acte — vos interventions sur ce patient'}
        </div>
      </div>

      {/* Schéma dentaire interactif */}
      <div style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius)', background: 'var(--surface)', padding: 18 }}>
        <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500, marginBottom: 10 }}>Schéma dentaire</div>
        <DentalChart
          value={toothSel}
          onToothClick={(fdi) => setToothSel(String(fdi) === toothSel ? '' : String(fdi))}
          highlight={implants.map((im) => im.tooth_palmer_number).filter(Boolean)}
        />
        {toothSel && (
          <div style={{ marginTop: 12, padding: 12, border: '1px solid var(--border)', borderRadius: 8, background: 'var(--surface-2)' }}>
            <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 6 }}>Dent {toothSel}</div>
            {actesTooth.length === 0
              ? <div style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>Aucune procédure enregistrée sur cette dent.</div>
              : actesTooth.map((im, i) => (
                <div key={i} style={{ fontSize: 12.5, color: 'var(--ink-2)', display: 'flex', gap: 10, flexWrap: 'wrap', padding: '4px 0' }}>
                  <span className="mono">Lot {im.batch_number || '—'}</span>
                  <span>Pose {im.date_treatment ? new Date(im.date_treatment).toLocaleDateString('fr-FR') : '—'}</span>
                  <span>Pérem. {im.expiry_date ? new Date(im.expiry_date).toLocaleDateString('fr-FR') : '—'}</span>
                </div>
              ))}
          </div>
        )}
      </div>

      {/* Actes / documents */}
      <div style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius)', background: 'var(--surface)', padding: 18 }}>
        <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500, marginBottom: 12 }}>
          {implants.length} implant{implants.length > 1 ? 's' : ''} tracé{implants.length > 1 ? 's' : ''}
        </div>
        {implants.length === 0 ? (
          <div style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>Aucun acte visible dans votre périmètre.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {implants.map((im, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', border: '1px solid var(--border)', borderRadius: 8 }}>
                <div style={{ fontSize: 15, fontWeight: 700, fontVariantNumeric: 'tabular-nums', minWidth: 28, color: 'var(--accent)' }}>{im.tooth_palmer_number || '—'}</div>
                <div style={{ flex: 1, minWidth: 0, fontSize: 12 }}>
                  <div className="mono" style={{ color: 'var(--ink-1)' }}>Lot {im.batch_number || '—'}</div>
                  <div style={{ color: 'var(--ink-3)', marginTop: 2 }}>
                    Pose {im.date_treatment ? new Date(im.date_treatment).toLocaleDateString('fr-FR') : '—'} · Pérem. {im.expiry_date ? new Date(im.expiry_date).toLocaleDateString('fr-FR') : '—'}
                  </div>
                </div>
                {im.attached_doc_url && (
                  <a href={`${API_URL}${im.attached_doc_url}`} target="_blank" rel="noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, color: 'var(--accent)', fontWeight: 500, textDecoration: 'none' }}>
                    <Icon name="file" size={13} /> Doc
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
