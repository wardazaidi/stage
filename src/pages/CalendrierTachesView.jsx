/**
 * Tâches & échéances — vue React native (rail À venir / En retard), alignée sur calendar-manager.js (section tasks).
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import { getExercicesHubSnapshot, getFraisKmUserRules } from '../lib/storageKeys';
import {
  MONTH_NAMES_FR,
  fiscalCollectDeadlinesInRange,
  fiscalCategoryColor,
  fiscalCategoryIcon,
  calendarGetEcheanceStatut,
  calendarSetEcheanceStatut,
  CALENDAR_ECHEANCE_STATUTS_KEY,
} from '../lib/fiscalCalendarData';
import { NV, headerIconGradient } from '../theme/nativeViewStyles';
import { FINAXIS_EVENT } from '../lib/finaxisEvents.js';

function readSocCode(s) {
  if (!s || typeof s !== 'object') return '';
  return String(
    s.codeInterne ?? s.code_interne ?? s.societeCodeInterne ?? s.societe_code_interne ?? ''
  ).trim();
}

function startOfDay(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function toDeadlineIsoDate(d) {
  return new Date(d).toISOString();
}

function dateOnlyTs(d) {
  return startOfDay(new Date(d)).getTime();
}

export default function CalendrierTachesView() {
  const { user, currentSociete } = useAuth();
  const navigate = useNavigate();
  const socCode = readSocCode(currentSociete);
  const siretPrincipal = String(
    currentSociete?.siret ?? currentSociete?.societeSiret ?? ''
  ).trim();
  const raisonSociale = String(
    currentSociete?.raisonSociale ?? currentSociete?.raison_sociale ?? ''
  ).trim();

  const [cursor, setCursor] = useState(() => startOfDay(new Date()));
  const [tick, setTick] = useState(0);
  const [railTab, setRailTab] = useState('upcoming');
  const [detail, setDetail] = useState(null);
  const montantTimer = useRef(null);

  const refresh = useCallback(() => setTick((t) => t + 1), []);

  const snapshot = useMemo(() => {
    if (!user?.id || !socCode) return { exercices: [], activeId: null };
    return getExercicesHubSnapshot(user.id, socCode);
  }, [user?.id, socCode, tick]);

  const activeExercice = useMemo(() => {
    const { exercices, activeId } = snapshot;
    if (!exercices.length) return null;
    return exercices.find((e) => e.id === activeId) || exercices[0];
  }, [snapshot]);

  const codeExercice = activeExercice?.codeExercice || 'default';

  const ctx = useMemo(
    () => ({
      siretPrincipal,
      raisonSociale,
      exercices: snapshot.exercices,
    }),
    [siretPrincipal, raisonSociale, snapshot.exercices]
  );

  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const firstDayMonth = useMemo(() => new Date(year, month, 1), [year, month]);
  const lastDayMonth = useMemo(() => new Date(year, month + 1, 0), [year, month]);

  const calendrierWeekendOuvert = useMemo(() => {
    const mode = getFraisKmUserRules(user?.id)?.calendrierWeekendMode;
    return mode === 'weekend_ouvert';
  }, [user?.id, tick]);

  const { activeReminders, overdue, moisLabel } = useMemo(() => {
    const todayInner = startOfDay(new Date());
    const startM = startOfDay(firstDayMonth);
    const endM = startOfDay(lastDayMonth);
    endM.setHours(23, 59, 59, 999);

    const deadlinesForMonth = fiscalCollectDeadlinesInRange(startM, endM, ctx);
    const todayTs = todayInner.getTime();

    const inMonth = deadlinesForMonth.map((d) => ({
      ...d,
      daysUntil: Math.ceil((dateOnlyTs(d.date) - todayTs) / (1000 * 60 * 60 * 24)),
    }));

    const horizonEnd = new Date(todayInner);
    horizonEnd.setMonth(horizonEnd.getMonth() + 3);
    horizonEnd.setHours(23, 59, 59, 999);

    const upcomingRaw = fiscalCollectDeadlinesInRange(startOfDay(todayInner), horizonEnd, ctx).filter(
      (d) => dateOnlyTs(d.date) >= todayTs
    );

    const reminders = upcomingRaw
      .map((d) => ({
        ...d,
        daysUntil: Math.ceil((dateOnlyTs(d.date) - todayTs) / (1000 * 60 * 60 * 24)),
      }))
      .sort((a, b) => new Date(a.date) - new Date(b.date));

    const ov = inMonth
      .filter((r) => dateOnlyTs(r.date) < todayTs)
      .sort((a, b) => new Date(a.date) - new Date(b.date));

    return {
      activeReminders: reminders,
      overdue: ov,
      moisLabel: `${MONTH_NAMES_FR[month]} ${year}`,
    };
  }, [firstDayMonth, lastDayMonth, ctx, month, year, tick]);

  useEffect(() => {
    setRailTab(activeReminders.length === 0 && overdue.length > 0 ? 'overdue' : 'upcoming');
  }, [cursor, activeReminders.length, overdue.length]);

  useEffect(() => {
    const onStorage = (e) => {
      if (
        e.key === CALENDAR_ECHEANCE_STATUTS_KEY
        || e.key === 'taxesImpotsEcheances'
        || e.key === 'adminAccounts'
        || e.key === null
      ) {
        refresh();
      }
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener(FINAXIS_EVENT.DATA_SAVED, refresh);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, refresh);
    };
  }, [refresh]);

  const navigateMonth = (dir) => {
    if (dir === 0) {
      setCursor(startOfDay(new Date()));
      return;
    }
    setCursor(new Date(year, month + dir, 1));
  };

  const openDetail = (row) => {
    setDetail({
      label: row.label,
      dateStr: toDeadlineIsoDate(row.date),
      type: row.type || '',
      category: row.category || '',
    });
  };

  const closeDetail = () => setDetail(null);

  const persistMontant = useCallback(
    (montantStr) => {
      if (!detail) return;
      const cur = calendarGetEcheanceStatut(
        codeExercice,
        detail.label,
        detail.dateStr,
        detail.type,
        detail.category
      );
      const num = montantStr !== '' && !Number.isNaN(parseFloat(montantStr))
        ? parseFloat(montantStr)
        : null;
      calendarSetEcheanceStatut(
        codeExercice,
        detail.label,
        detail.dateStr,
        detail.type,
        detail.category,
        cur?.statut ?? null,
        num
      );
      refresh();
    },
    [detail, codeExercice, refresh]
  );

  const setStatutDetail = (statut) => {
    if (!detail) return;
    const cur = calendarGetEcheanceStatut(
      codeExercice,
      detail.label,
      detail.dateStr,
      detail.type,
      detail.category
    );
    calendarSetEcheanceStatut(
      codeExercice,
      detail.label,
      detail.dateStr,
      detail.type,
      detail.category,
      statut,
      cur?.montantPaye ?? null
    );
    refresh();
    closeDetail();
  };

  const upcomingHint = `Prochains 3 mois · mois de référence pour « En retard » : ${moisLabel}`;
  const overdueHint = `Retards sur les échéances du mois ${moisLabel}`;

  const renderRow = (reminder, idx, overdueRow) => {
    const dateStr = toDeadlineIsoDate(reminder.date);
    const dRow = reminder.date instanceof Date ? reminder.date : new Date(reminder.date);
    const weekendRow =
      !calendrierWeekendOuvert && !Number.isNaN(dRow.getTime()) && (dRow.getDay() === 0 || dRow.getDay() === 6);
    const stat = calendarGetEcheanceStatut(
      codeExercice,
      reminder.label,
      dateStr,
      reminder.type,
      reminder.category
    );
    const statutBadge = stat?.statut ? (
      <span className={`cal-fiscal__statut-badge cal-fiscal__statut--${stat.statut}`}>
        {stat.statut === 'fait' ? 'Fait' : 'En retard à traiter'}
      </span>
    ) : null;
    const montantBadge = stat?.montantPaye != null ? (
      <span className="cal-fiscal__montant-badge">
        {Number(stat.montantPaye).toLocaleString('fr-FR', { minimumFractionDigits: 2 })} €
      </span>
    ) : null;

    const du = reminder.daysUntil;
    const relLabel = overdueRow
      ? `Retard ${Math.abs(du)} jour${Math.abs(du) > 1 ? 's' : ''}`
      : du <= 0
        ? 'Aujourd\'hui'
        : du === 1
          ? 'Demain'
          : `Dans ${du} jours`;

    return (
      <div
        key={`${reminder.label}-${dateStr}-${idx}`}
        className="cal-fiscal__item cal-fiscal__item--clickable"
        style={{ borderLeftColor: overdueRow ? '#ef4444' : fiscalCategoryColor(reminder.category) }}
        title={`${reminder.label} — ${new Date(reminder.date).toLocaleDateString('fr-FR')}`}
        role="button"
        tabIndex={0}
        onClick={() => openDetail(reminder)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openDetail(reminder);
          }
        }}
      >
        <div className="cal-fiscal__item-main">
          <div className="cal-fiscal__item-label">
            <span className="cal-fiscal__item-num">{idx + 1}.</span>
            {' '}
            {reminder.label}
            {' '}
            {statutBadge}
            {' '}
            {montantBadge}
          </div>
          <div className={`cal-fiscal__item-meta${overdueRow ? ' cal-fiscal__item-meta--overdue' : ''}`}>
            {new Date(reminder.date).toLocaleDateString('fr-FR')}
            {weekendRow ? ' · week-end' : ''}
            {' · '}
            {relLabel}
          </div>
        </div>
        <span className="cal-fiscal__item-icon" aria-hidden="true">
          {fiscalCategoryIcon(reminder.category)}
        </span>
      </div>
    );
  };

  const detailStat = detail
    ? calendarGetEcheanceStatut(codeExercice, detail.label, detail.dateStr, detail.type, detail.category)
    : null;

  return (
    <div style={NV.page}>
      <header style={{ ...NV.header, marginBottom: 18 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
          <div style={headerIconGradient('#f59e0b', '#d97706')} aria-hidden>
            🔔
          </div>
          <div style={{ flex: '1 1 240px' }}>
            <h1 style={NV.headerTitle}>Tâches &amp; échéances</h1>
            <p style={NV.headerSub}>
              Listes opérationnelles partagées avec le calendrier fiscal : à venir sur trois mois, retards du mois
              sélectionné. Statuts enregistrés dans{' '}
              <code style={{ fontSize: 12 }}>calendarEcheanceStatuts</code>.
            </p>
            <p style={{ ...NV.headerSub, marginTop: 8, lineHeight: 1.45 }}>
              <strong>Week-end</strong> :{' '}
              {calendrierWeekendOuvert
                ? 'les échéances d’un samedi ou d’un dimanche sont affichées comme les autres jours (réglage « Agenda — calendrier fiscal » dans Frais kilométriques → Règles).'
                : 'les échéances tombant un samedi ou un dimanche sont signalées visuellement ; pour les afficher comme en semaine, modifiez la même option dans Frais kilométriques → Règles.'}{' '}
              <button
                type="button"
                onClick={() => navigate('/dashboard/fraisKilometriques')}
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  color: 'var(--nv-accent, #0d9488)',
                  fontWeight: 700,
                  cursor: 'pointer',
                  textDecoration: 'underline',
                  fontSize: 13,
                }}
              >
                Ouvrir les règles IK
              </button>
            </p>
            <p style={{ ...NV.headerSub, marginTop: 6 }}>
              <button
                type="button"
                onClick={() => navigate('/dashboard/calendrier')}
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  color: 'var(--nv-accent, #0d9488)',
                  fontWeight: 700,
                  cursor: 'pointer',
                  textDecoration: 'underline',
                  fontSize: 13,
                }}
              >
                Calendrier fiscal
              </button>
              {' · '}
              <button
                type="button"
                onClick={() => navigate('/dashboard/taxesImpots')}
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  color: 'var(--nv-accent, #0d9488)',
                  fontWeight: 700,
                  cursor: 'pointer',
                  textDecoration: 'underline',
                  fontSize: 13,
                }}
              >
                Taxes &amp; impôts
              </button>
            </p>
          </div>
        </div>
      </header>

      <div className="cal-fiscal cal-fiscal--section-tasks">
        <header className="cal-fiscal__header">
          <div className="cal-fiscal__header-inner">
            <div className="cal-fiscal__header-text">
              <p className="cal-fiscal__eyebrow">Tâches</p>
              <h2 className="cal-fiscal__title">
                <span className="cal-fiscal__title-icon" aria-hidden="true">
                  🔔
                </span>
                À venir &amp; en retard
              </h2>
              <p className="cal-fiscal__tagline">
                Échéances sur trois mois et retards du mois affiché · changez le mois pour actualiser la liste « En retard »
              </p>
            </div>
            <div className="cal-fiscal__nav cal-fiscal__nav--hero">
              <button type="button" className="cal-fiscal__nav-btn" onClick={() => navigateMonth(-1)}>
                ← Mois précédent
              </button>
              <button type="button" className="cal-fiscal__nav-btn cal-fiscal__nav-btn--today" onClick={() => navigateMonth(0)}>
                Aujourd&apos;hui
              </button>
              <button type="button" className="cal-fiscal__nav-btn" onClick={() => navigateMonth(1)}>
                Mois suivant →
              </button>
            </div>
          </div>
        </header>

        <div className="cal-fiscal__body">
          <div className="cal-fiscal__main-col">
            <section className="cal-fiscal__rail cal-fiscal__rail--top" aria-label="Échéances à venir et en retard">
              <div className="cal-fiscal__rail-shell cal-fiscal__rail-shell--match-calendar">
                <div className="cal-fiscal__rail-head">
                  <span className="cal-fiscal__rail-head-eyebrow">Listes</span>
                  <h3 className="cal-fiscal__rail-head-title">À venir &amp; en retard</h3>
                </div>
                <div className="cal-fiscal__rail-tab-row">
                  <div className="cal-fiscal__rail-tabs" role="tablist" aria-label="Filtrer les échéances">
                    <button
                      type="button"
                      className={`cal-fiscal__rail-tab${railTab === 'upcoming' ? ' cal-fiscal__rail-tab--active' : ''}`}
                      role="tab"
                      aria-selected={railTab === 'upcoming'}
                      tabIndex={railTab === 'upcoming' ? 0 : -1}
                      data-cal-rail-tab="upcoming"
                      onClick={() => setRailTab('upcoming')}
                    >
                      <span className="cal-fiscal__rail-tab-icon" aria-hidden="true">
                        🔔
                      </span>
                      À venir
                      <span className="cal-fiscal__rail-tab-count">{activeReminders.length}</span>
                    </button>
                    <button
                      type="button"
                      className={`cal-fiscal__rail-tab${railTab === 'overdue' ? ' cal-fiscal__rail-tab--active' : ''}`}
                      role="tab"
                      aria-selected={railTab === 'overdue'}
                      tabIndex={railTab === 'overdue' ? 0 : -1}
                      data-cal-rail-tab="overdue"
                      onClick={() => setRailTab('overdue')}
                    >
                      <span className="cal-fiscal__rail-tab-icon" aria-hidden="true">
                        ⚠️
                      </span>
                      En retard
                      <span className="cal-fiscal__rail-tab-count cal-fiscal__rail-tab-count--danger">{overdue.length}</span>
                    </button>
                  </div>
                </div>
                <div className="cal-fiscal__rail-panels">
                  <div
                    className={`cal-fiscal__rail-panel${railTab === 'upcoming' ? ' cal-fiscal__rail-panel--active' : ''}`}
                    role="tabpanel"
                    data-cal-rail-panel="upcoming"
                    hidden={railTab !== 'upcoming'}
                  >
                    <p className="cal-fiscal__rail-hint">{upcomingHint}</p>
                    {activeReminders.length > 0 ? (
                      <div className="cal-fiscal__section-list cal-fiscal__section-list--rail-below">
                        {activeReminders.map((r, i) => renderRow(r, i, false))}
                      </div>
                    ) : (
                      <p className="cal-fiscal__rail-empty">Aucune échéance à venir sur cette fenêtre.</p>
                    )}
                  </div>
                  <div
                    className={`cal-fiscal__rail-panel${railTab === 'overdue' ? ' cal-fiscal__rail-panel--active' : ''}`}
                    role="tabpanel"
                    data-cal-rail-panel="overdue"
                    hidden={railTab !== 'overdue'}
                  >
                    <p className="cal-fiscal__rail-hint cal-fiscal__rail-hint--overdue">{overdueHint}</p>
                    {overdue.length > 0 ? (
                      <div className="cal-fiscal__section-list cal-fiscal__section-list--rail-below">
                        {overdue.map((r, i) => renderRow(r, i, true))}
                      </div>
                    ) : (
                      <p className="cal-fiscal__rail-empty">Aucune échéance en retard pour ce mois.</p>
                    )}
                  </div>
                </div>
              </div>
            </section>
          </div>
        </div>
      </div>

      {detail && (
        <div
          className="cal-fiscal__detail-overlay"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget || e.target.closest('.cal-fiscal__detail-close')) {
              closeDetail();
            }
          }}
        >
          <div className="cal-fiscal__detail-card" role="dialog" aria-label="Détail de l'échéance">
            <div className="cal-fiscal__detail-header">
              <span className="cal-fiscal__detail-icon">{fiscalCategoryIcon(detail.category)}</span>
              <h4 className="cal-fiscal__detail-title">Détail de l&apos;échéance</h4>
              <button type="button" className="cal-fiscal__detail-close" aria-label="Fermer">
                ×
              </button>
            </div>
            <div className="cal-fiscal__detail-body">
              <p className="cal-fiscal__detail-label">{detail.label}</p>
              <p className="cal-fiscal__detail-meta">
                <strong>Date :</strong>{' '}
                {new Date(detail.dateStr).toLocaleDateString('fr-FR')}
              </p>
              {detail.type ? (
                <p className="cal-fiscal__detail-meta">
                  <strong>Type :</strong> {detail.type}
                </p>
              ) : null}
              <p className="cal-fiscal__detail-meta">
                <strong>Catégorie :</strong>{' '}
                {detail.category === 'fiscal'
                  ? 'Fiscal'
                  : detail.category === 'social'
                    ? 'Social'
                    : detail.category === 'exercice'
                      ? 'Exercice'
                      : detail.category === 'juridique'
                        ? 'Juridique'
                        : detail.category || '—'}
              </p>
              {detailStat?.statut ? (
                <p className="cal-fiscal__detail-meta">
                  <strong>Statut :</strong>{' '}
                  <span className={`cal-fiscal__statut-badge cal-fiscal__statut--${detailStat.statut}`}>
                    {detailStat.statut === 'fait' ? 'Fait' : 'En retard à traiter'}
                  </span>
                </p>
              ) : null}
              {detailStat?.montantPaye != null ? (
                <p className="cal-fiscal__detail-meta">
                  <strong>Montant payé :</strong>{' '}
                  {Number(detailStat.montantPaye).toLocaleString('fr-FR', { minimumFractionDigits: 2 })} €
                </p>
              ) : null}
              <div className="cal-fiscal__detail-actions" style={{ marginTop: '1rem', display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                <button type="button" className="cal-fiscal__btn-statut cal-fiscal__btn--fait" onClick={() => setStatutDetail('fait')}>
                  Marquer comme fait
                </button>
                <button type="button" className="cal-fiscal__btn-statut cal-fiscal__btn--retard" onClick={() => setStatutDetail('en_retard')}>
                  En retard à traiter
                </button>
              </div>
              <div className="cal-fiscal__detail-montant" style={{ marginTop: '0.75rem' }}>
                <label htmlFor="cal-taches-montant">
                  <strong>Montant payé :</strong>
                </label>
                <input
                  id="cal-taches-montant"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  defaultValue={detailStat?.montantPaye ?? ''}
                  key={`${detail.label}-${detail.dateStr}-amt`}
                  style={{ marginLeft: '0.5rem', width: 120 }}
                  onChange={(e) => {
                    if (montantTimer.current) window.clearTimeout(montantTimer.current);
                    const v = e.target.value;
                    montantTimer.current = window.setTimeout(() => persistMontant(v), 400);
                  }}
                  onBlur={(e) => {
                    if (montantTimer.current) window.clearTimeout(montantTimer.current);
                    persistMontant(e.target.value);
                  }}
                />
                <small style={{ marginLeft: '0.5rem', color: 'var(--text-secondary)' }}>Sauvegarde automatique</small>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
