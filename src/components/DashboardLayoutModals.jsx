import HubModal, { HubModalBtn } from './HubModal';
import { S } from './dashboardLayoutStyles';
import { formatDenominationSociale } from '../lib/formatDenominationSociale.js';

export default function DashboardLayoutModals({
  modalState,
  session,
  exercices,
  actions,
  utils,
}) {
  const { changeSocieteConfirmOpen, exerciceModalOpen, logoutConfirmOpen } = modalState;
  const { currentSociete } = session;
  const { hubExSnap } = exercices;
  const {
    setChangeSocieteConfirmOpen,
    confirmChangeSociete,
    setExerciceModalOpen,
    applyHubExerciceId,
    navigate,
    setLogoutConfirmOpen,
    confirmLogout,
  } = actions;
  const { statutExerciceLabel, formatExerciceRange } = utils;

  const displayName =
    session?.user?.displayName ||
    session?.user?.email ||
    session?.user?.username ||
    session?.user?.raw?.email ||
    '';
  const societeLabel = formatDenominationSociale(
    currentSociete?.raisonSociale ?? currentSociete?.raison_sociale ?? ''
  );

  const logoutModalBody = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div
        style={{
          position: 'relative',
          borderRadius: 18,
          overflow: 'hidden',
          padding: '16px 18px',
          background:
            'linear-gradient(145deg, rgba(254,242,242,0.95) 0%, rgba(255,255,255,0.98) 55%, rgba(255,247,237,0.5) 100%)',
          border: '1px solid rgba(254, 202, 202, 0.85)',
          boxShadow: '0 8px 28px -12px rgba(185, 28, 28, 0.18)',
        }}
      >
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: 3,
            background: 'linear-gradient(90deg, #dc2626 0%, #f97316 50%, #ea580c 100%)',
          }}
        />
        <div style={{ fontSize: 10, fontWeight: 800, color: '#b91c1c', textTransform: 'uppercase', letterSpacing: '0.14em', marginBottom: 10 }}>
          Session en cours
        </div>
        {displayName ? (
          <div style={{ fontSize: 15, fontWeight: 800, color: '#0f172a', marginBottom: 6 }}>{displayName}</div>
        ) : null}
        {societeLabel ? (
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              marginTop: 4,
              padding: '6px 12px',
              borderRadius: 999,
              fontSize: 12,
              fontWeight: 700,
              color: '#334155',
              background: 'rgba(255,255,255,0.92)',
              border: '1px solid rgba(226, 232, 240, 0.95)',
              maxWidth: '100%',
            }}
          >
            <span aria-hidden style={{ fontSize: 14 }}>
              🏢
            </span>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{societeLabel}</span>
          </div>
        ) : (
          <p style={{ margin: 0, fontSize: 13, color: '#64748b', lineHeight: 1.55 }}>Aucune société active sélectionnée.</p>
        )}
      </div>
      <p style={{ margin: 0, fontSize: 14, color: '#475569', lineHeight: 1.65 }}>
        Vous allez être déconnecté et renvoyé à l’écran de connexion. Les brouillons non sauvegardés dans l’application peuvent être perdus.
      </p>
      <ul style={{ margin: 0, paddingLeft: 20, fontSize: 13, color: '#64748b', lineHeight: 1.65 }}>
        <li>Les données déjà enregistrées sur cet appareil restent stockées localement.</li>
        <li>Vous pourrez vous reconnecter avec vos identifiants habituels.</li>
      </ul>
    </div>
  );

  return (
    <>
      <HubModal
        open={changeSocieteConfirmOpen}
        icon="🔄"
        title="Changer de société ?"
        body={
          <>
            Vous allez quitter le HUB de{' '}
            {currentSociete?.raisonSociale ? (
              <strong>{currentSociete.raisonSociale}</strong>
            ) : (
              'cette société'
            )}
            . Vous pourrez ensuite en choisir une autre. Les données non enregistrées peuvent être perdues.
          </>
        }
        onEscape={() => setChangeSocieteConfirmOpen(false)}
        footer={
          <div style={{ display: 'flex', flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
            <HubModalBtn variant="ghost" onClick={() => setChangeSocieteConfirmOpen(false)} style={{ flex: '1 1 120px', width: 'auto' }}>
              Annuler
            </HubModalBtn>
            <HubModalBtn variant="primary" onClick={confirmChangeSociete} style={{ flex: '1 1 120px', width: 'auto' }}>
              Changer de société
            </HubModalBtn>
          </div>
        }
      />

      <HubModal
        open={exerciceModalOpen}
        icon="📅"
        title="Changer d’exercice"
        panelMaxWidth={480}
        bodyAlign="left"
        scrollBody={hubExSnap.exercices.length > 6}
        body={
          hubExSnap.exercices.length === 0 ? (
            <p style={{ margin: 0, fontSize: 14, color: '#64748b', lineHeight: 1.65 }}>
              Aucun exercice n’est défini pour cette société.
            </p>
          ) : (
            <>
              <p
                style={{
                  margin: '0 0 10px',
                  fontSize: 11,
                  fontWeight: 800,
                  letterSpacing: '0.12em',
                  color: '#0d9488',
                  textTransform: 'uppercase',
                }}
              >
                Période comptable
              </p>
              <p style={{ margin: '0 0 18px', fontSize: 14, color: '#64748b', lineHeight: 1.6 }}>
                Choisissez l’exercice affiché dans le tableau de bord et les modules métier.
              </p>
              <div style={S.exercicePickerList}>
                {hubExSnap.exercices.map((ex) => {
                  if (!ex?.id) return null;
                  const sel = ex.id === hubExSnap.activeId;
                  const st = statutExerciceLabel(ex);
                  return (
                    <button
                      key={ex.id}
                      type="button"
                      style={{
                        ...S.exercicePickerRow,
                        ...(sel ? S.exercicePickerRowSelected : {}),
                      }}
                      onClick={() => applyHubExerciceId(ex.id)}
                    >
                      <div style={S.exercicePickerRowInner}>
                        <span style={S.exercicePickerCode}>{ex.codeExercice || 'Sans code'}</span>
                        <span style={S.exercicePickerDates}>{formatExerciceRange(ex)}</span>
                      </div>
                      {st ? (
                        <span
                          style={{
                            ...S.exercicePickerStatutPill,
                            ...(sel ? S.exercicePickerStatutPillSelected : {}),
                          }}
                          title={st}
                        >
                          {st}
                        </span>
                      ) : null}
                      <div
                        style={{
                          width: 24,
                          flexShrink: 0,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        {sel ? (
                          <span style={S.exercicePickerActiveMark} aria-label="Exercice actif">
                            ✓
                          </span>
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )
        }
        onEscape={() => setExerciceModalOpen(false)}
        footerLayout="row"
        footer={
          <>
            <HubModalBtn
              variant="primary"
              block={false}
              onClick={() => {
                setExerciceModalOpen(false);
                navigate('/dashboard/exercices');
              }}
              style={{ flex: '1 1 0', minWidth: 0 }}
            >
              Vue Exercices
            </HubModalBtn>
            <HubModalBtn variant="ghost" block={false} onClick={() => setExerciceModalOpen(false)} style={{ flex: '1 1 0', minWidth: 0 }}>
              Fermer
            </HubModalBtn>
          </>
        }
      />

      <HubModal
        open={logoutConfirmOpen}
        danger
        icon="🚪"
        title="Fermer la session ?"
        bodyAlign="left"
        panelMaxWidth={500}
        scrollBody={false}
        footerLayout="row"
        body={logoutModalBody}
        onEscape={() => setLogoutConfirmOpen(false)}
        footer={
          <>
            <HubModalBtn variant="ghost" block={false} onClick={() => setLogoutConfirmOpen(false)}>
              Rester connecté
            </HubModalBtn>
            <HubModalBtn variant="danger" block={false} onClick={confirmLogout}>
              Se déconnecter
            </HubModalBtn>
          </>
        }
      />
    </>
  );
}
