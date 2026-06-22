/**
 * Calendrier fiscal — vue React native (grille mensuelle + légende), alignée sur calendar-manager.js (section calendar).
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
import {
  getExercicesHubSnapshot,
  readExerciceFraisKmHub,
  getFraisKmUserRules,
} from '../lib/storageKeys';
import {
  MONTH_NAMES_FR,
  fiscalCollectDeadlinesInRange,
  fiscalCategoryColor,
  fiscalCategoryIcon,
  fiscalTrajetsDaysForMonth,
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
  const x = new Date(d);
  return x.toISOString();
}

export default function CalendrierFiscalView() {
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
  const [detail, setDetail] = useState(null);
  const montantTimer = useRef(null);

  const snapshot = useMemo(() => {
    if (!user?.id || !socCode) return { exercices: [], activeId: null };
    return getExercicesHubSnapshot(user.id, socCode);
  }, [user?.id, socCode, tick]);

  const activeExercice = useMemo(() => {
    const { exercices, activeId } = snapshot;
    if (!exercices.length) return null;
    const ex = exercices.find((e) => e.id === activeId) || exercices[0];
    return ex;
  }, [snapshot]);

  const codeExercice = activeExercice?.codeExercice || 'default';

  const trajetsParDate = useMemo(() => {
    if (!user?.id || !socCode || !snapshot.activeId) return {};
    const km = readExerciceFraisKmHub(user.id, socCode, snapshot.activeId);
    return km?.trajetsParDate && typeof km.trajetsParDate === 'object' ? km.trajetsParDate : {};
  }, [user?.id, socCode, snapshot.activeId, tick]);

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

  const deadlinesMonth = useMemo(() => {
    const start = startOfDay(firstDayMonth);
    const end = startOfDay(lastDayMonth);
    end.setHours(23, 59, 59, 999);
    return fiscalCollectDeadlinesInRange(start, end, ctx);
  }, [firstDayMonth, lastDayMonth, ctx, tick]);

  const deadlinesByDay = useMemo(() => {
    const map = {};
    deadlinesMonth.forEach((d) => {
      const dayNum = new Date(d.date).getDate();
      if (!map[dayNum]) map[dayNum] = [];
      map[dayNum].push(d);
    });
    return map;
  }, [deadlinesMonth]);

  const trajetsDays = useMemo(
    () => fiscalTrajetsDaysForMonth(year, month, trajetsParDate),
    [year, month, trajetsParDate]
  );

  const calendrierWeekendOuvert = useMemo(() => {
    const mode = getFraisKmUserRules(user?.id)?.calendrierWeekendMode;
    return mode === 'weekend_ouvert';
  }, [user?.id, tick]);

  const refresh = useCallback(() => setTick((t) => t + 1), []);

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

  const today = startOfDay(new Date());

  const navigateMonth = (dir) => {
    if (dir === 0) {
      setCursor(startOfDay(new Date()));
      return;
    }
    setCursor(new Date(year, month + dir, 1));
  };

  const openDetail = (deadline) => {
    setDetail({
      label: deadline.label,
      dateStr: toDeadlineIsoDate(deadline.date),
      type: deadline.type || '',
      category: deadline.category || '',
    });
  };

  const closeDetail = () => setDetail(null);

  const persistMontant = useCallback(
    (montantStr) => {
      if (!detail) return;
      const num = montantStr !== '' ? parseFloat(montantStr) : null;
      calendarSetEcheanceStatut(
        codeExercice,
        detail.label,
        detail.dateStr,
        detail.type,
        detail.category,
        calendarGetEcheanceStatut(codeExercice, detail.label, detail.dateStr, detail.type, detail.category)?.statut ?? null,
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

  const daysInMonth = lastDayMonth.getDate();
  const startingDayOfWeek = firstDayMonth.getDay();
  const daysOfWeek = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];

  let currentDay = 1;
  const rows = [];
  for (let week = 0; week < 6; week += 1) {
    const cells = [];
    for (let dow = 0; dow < 7; dow += 1) {
      if (week === 0 && dow < startingDayOfWeek) {
        cells.push(<td key={`e-${week}-${dow}`} className="cal-fiscal__day cal-fiscal__day--empty" />);
      } else if (currentDay > daysInMonth) {
        cells.push(<td key={`e-${week}-${dow}`} className="cal-fiscal__day cal-fiscal__day--empty" />);
      } else {
        const cd = currentDay;
        const dayDeadlines = deadlinesByDay[cd] || [];
        const isToday = cd === today.getDate()
          && month === today.getMonth()
          && year === today.getFullYear();
        const hasTrajets = trajetsDays.has(cd);
        const weekendClass =
          !calendrierWeekendOuvert && (dow === 0 || dow === 6) ? ' cal-fiscal__day--weekend' : '';

        cells.push(
          <td key={`d-${cd}`} className={`cal-fiscal__day${isToday ? ' cal-fiscal__day--today' : ''}${weekendClass}`}>
            <div className="cal-fiscal__day-num">{cd}</div>
            {hasTrajets && (
              <button
                type="button"
                className="cal-fiscal__badge cal-fiscal__badge--trajets"
                style={{ background: 'rgba(13, 148, 136, 0.25)', color: '#0f766e', border: 'none', cursor: 'pointer' }}
                title="Ouvrir les frais kilométriques"
                onClick={() => navigate('/dashboard/fraisKilometriques')}
              >
                🛣️ Trajets
              </button>
            )}
            {dayDeadlines.map((d, i) => (
              <button
                key={`${d.label}-${i}`}
                type="button"
                className="cal-fiscal__badge cal-fiscal__badge--clickable"
                style={{
                  background: fiscalCategoryColor(d.category),
                  border: 'none',
                  cursor: 'pointer',
                  color: '#fff',
                  display: 'block',
                  width: '100%',
                  marginTop: 4,
                  fontSize: 10,
                  padding: '2px 4px',
                  borderRadius: 4,
                }}
                title={`${d.label} — ${new Date(d.date).toLocaleDateString('fr-FR')}`}
                onClick={() => openDetail(d)}
              >
                {d.type}
              </button>
            ))}
          </td>
        );
        currentDay += 1;
      }
    }
    rows.push(<tr key={`w-${week}`}>{cells}</tr>);
    if (currentDay > daysInMonth) break;
  }

  const detailStat = detail
    ? calendarGetEcheanceStatut(codeExercice, detail.label, detail.dateStr, detail.type, detail.category)
    : null;

  return (
    <div style={NV.page}>
      <header style={{ ...NV.header, marginBottom: 18 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
          <div style={headerIconGradient('#0ea5e9', '#0369a1')} aria-hidden>
            📅
          </div>
          <div style={{ flex: '1 1 240px' }}>
            <h1 style={NV.headerTitle}>Calendrier fiscal</h1>
            <p style={NV.headerSub}>
              Grille mensuelle des échéances (Taxes & impôts, URSSAF, clôtures d’exercice). Les statuts et montants
              sont partagés avec le tableau legacy (
              <code style={{ fontSize: 12 }}>calendarEcheanceStatuts</code>
              ).
            </p>
            <p style={{ ...NV.headerSub, marginTop: 6 }}>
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
                Paramétrer Taxes & impôts
              </button>
              {' · '}
              <button
                type="button"
                onClick={() => navigate('/dashboard/calendrierTaches')}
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
                Tâches & échéances
              </button>
            </p>
          </div>
        </div>
      </header>

      <div className="cal-fiscal cal-fiscal--section-calendar">
        <header className="cal-fiscal__header">
          <div className="cal-fiscal__header-inner">
            <div className="cal-fiscal__header-text">
              <p className="cal-fiscal__eyebrow">Planification</p>
              <h2 className="cal-fiscal__title">
                <span className="cal-fiscal__title-icon" aria-hidden="true">
                  📅
                </span>
                Calendrier fiscal &amp; échéances
              </h2>
              <p className="cal-fiscal__tagline">
                Échéances paramétrées, URSSAF (jour 5), jalons d’exercice — complétez le détail via une case du calendrier.
              </p>
              <p className="cal-fiscal__tagline" style={{ marginTop: 10 }}>
                <strong>Week-end</strong> :{' '}
                {calendrierWeekendOuvert
                  ? 'affichage identique aux jours ouvrés (réglage « Agenda — calendrier fiscal » dans Frais kilométriques → Règles).'
                  : 'mise en évidence des samedis et dimanches — pour les afficher comme les autres jours, modifiez la même option dans Frais kilométriques → Règles.'}{' '}
                <button
                  type="button"
                  className="cal-fiscal__nav-btn cal-fiscal__nav-btn--today"
                  style={{ marginLeft: 8, fontSize: 11, padding: '4px 10px' }}
                  onClick={() => navigate('/dashboard/fraisKilometriques')}
                >
                  Ouvrir les règles IK
                </button>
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
            <div className="cal-fiscal__grid-wrap">
              <div className="cal-fiscal__grid-header">
                <div className="cal-fiscal__month-block">
                  <span className="cal-fiscal__month-eyebrow">Grille mensuelle</span>
                  <h3 className="cal-fiscal__month-label">
                    {MONTH_NAMES_FR[month]} {year}
                  </h3>
                </div>
                <div className="cal-fiscal__nav cal-fiscal__nav--surface">
                  <button type="button" className="cal-fiscal__nav-btn cal-fiscal__nav-btn--surface" onClick={() => navigateMonth(-1)}>
                    ←
                  </button>
                  <button
                    type="button"
                    className="cal-fiscal__nav-btn cal-fiscal__nav-btn--surface cal-fiscal__nav-btn--today-surface"
                    onClick={() => navigateMonth(0)}
                  >
                    Ce mois-ci
                  </button>
                  <button type="button" className="cal-fiscal__nav-btn cal-fiscal__nav-btn--surface" onClick={() => navigateMonth(1)}>
                    →
                  </button>
                </div>
              </div>

              <div className="cal-fiscal__table-scroll">
                <table className="cal-fiscal__table">
                  <thead>
                    <tr>
                      {daysOfWeek.map((day, i) => (
                        <th
                          key={day}
                          scope="col"
                          className={
                            !calendrierWeekendOuvert && (i === 0 || i === 6) ? 'cal-fiscal__th--weekend' : undefined
                          }
                        >
                          {day}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>{rows}</tbody>
                </table>
              </div>
            </div>

            <div className="cal-fiscal__legend">
              <h4 className="cal-fiscal__legend-title">
                <span aria-hidden="true">📋</span>
                Légende des catégories
              </h4>
              <div className="cal-fiscal__legend-grid">
                <div className="cal-fiscal__legend-item">
                  <div className="cal-fiscal__legend-item-icon cal-fiscal__legend-item-icon--fiscal">💰</div>
                  <span className="cal-fiscal__legend-item-label">Fiscal</span>
                </div>
                <div className="cal-fiscal__legend-item">
                  <div className="cal-fiscal__legend-item-icon cal-fiscal__legend-item-icon--social">👷</div>
                  <span className="cal-fiscal__legend-item-label">Social</span>
                </div>
                <div className="cal-fiscal__legend-item">
                  <div className="cal-fiscal__legend-item-icon cal-fiscal__legend-item-icon--exercice">📊</div>
                  <span className="cal-fiscal__legend-item-label">Exercice</span>
                </div>
                <div className="cal-fiscal__legend-item">
                  <div className="cal-fiscal__legend-item-icon cal-fiscal__legend-item-icon--juridique">⚖️</div>
                  <span className="cal-fiscal__legend-item-label">Juridique</span>
                </div>
              </div>
            </div>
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
          onKeyDown={(e) => {
            if (e.key === 'Escape') closeDetail();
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
                <label htmlFor="cal-react-montant">
                  <strong>Montant payé :</strong>
                </label>
                <input
                  id="cal-react-montant"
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
