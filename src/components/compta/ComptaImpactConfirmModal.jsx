/**
 * Modale de confirmation comptabilité avec détail des éléments impactés.
 */
import HubModal, { HubModalBtn } from '../HubModal.jsx';

const S = {
  kpiGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
    gap: 10,
    marginBottom: 16,
  },
  kpi: {
    padding: '10px 12px',
    borderRadius: 10,
    background: '#f8fafc',
    border: '1px solid #e2e8f0',
  },
  kpiVal: { fontSize: 20, fontWeight: 800, color: '#0f172a', lineHeight: 1.2 },
  kpiLbl: { fontSize: 11, color: '#64748b', marginTop: 4, lineHeight: 1.35 },
  section: { marginBottom: 16 },
  sectionTitle: {
    fontSize: 12,
    fontWeight: 700,
    color: '#334155',
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
    marginBottom: 8,
  },
  list: {
    margin: 0,
    padding: '8px 12px',
    background: '#fff',
    border: '1px solid #e2e8f0',
    borderRadius: 10,
    fontSize: 13,
    lineHeight: 1.55,
    maxHeight: 160,
    overflowY: 'auto',
  },
  li: { marginBottom: 4, fontFamily: 'ui-monospace, monospace', fontSize: 12 },
  warn: {
    padding: '10px 12px',
    borderRadius: 10,
    background: '#fffbeb',
    border: '1px solid #fde68a',
    fontSize: 13,
    color: '#92400e',
    lineHeight: 1.5,
    marginBottom: 10,
  },
  danger: {
    background: '#fef2f2',
    borderColor: '#fecaca',
    color: '#991b1b',
  },
  muted: { fontSize: 12, color: '#64748b', marginTop: 6 },
  intro: { fontSize: 14, color: '#475569', lineHeight: 1.6, marginBottom: 14 },
  recap: {
    padding: '12px 14px',
    borderRadius: 10,
    background: '#f0fdfa',
    border: '1px solid #99f6e4',
    marginBottom: 16,
    fontSize: 13,
    color: '#0f766e',
    lineHeight: 1.55,
  },
  recapMuted: {
    background: '#f8fafc',
    borderColor: '#e2e8f0',
    color: '#64748b',
  },
  zones: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 14,
  },
  zoneTag: {
    fontSize: 11,
    fontWeight: 600,
    padding: '4px 8px',
    borderRadius: 6,
    background: '#e0f2fe',
    color: '#0369a1',
  },
};

function Kpi({ label, value }) {
  return (
    <div style={S.kpi}>
      <div style={S.kpiVal}>{value}</div>
      <div style={S.kpiLbl}>{label}</div>
    </div>
  );
}

function ImpactSection({ title, sample, renderItem, emptyLabel = 'Aucun' }) {
  const total = sample?.total ?? 0;
  return (
    <div style={S.section}>
      <div style={S.sectionTitle}>
        {title} ({total})
      </div>
      {total === 0 ? (
        <p style={{ ...S.muted, margin: 0, fontStyle: 'italic' }}>{emptyLabel}</p>
      ) : (
        <>
          <ul style={S.list}>
            {sample.items.map((item, i) => (
              <li key={i} style={S.li}>
                {renderItem(item)}
              </li>
            ))}
          </ul>
          {sample.truncated ? (
            <p style={S.muted}>… et {sample.total - sample.items.length} autre(s)</p>
          ) : null}
        </>
      )}
    </div>
  );
}

function ZonesImpactees({ zones }) {
  if (!zones?.length) return null;
  return (
    <div style={S.zones}>
      {zones.map((z) => (
        <span key={z} style={S.zoneTag}>
          {z}
        </span>
      ))}
    </div>
  );
}

function Warnings({ items, danger }) {
  if (!items?.length) return null;
  return (
    <div style={S.section}>
      {items.map((w, i) => (
        <div key={i} style={{ ...S.warn, ...(danger ? S.danger : {}) }}>
          {w}
        </div>
      ))}
    </div>
  );
}

function bodyMerge(impact) {
  const { stats, samples, ecritures } = impact;
  return (
    <>
      <p style={S.intro}>
        Fusion du catalogue PCG (<strong>{impact.categorie}</strong>) avec votre plan : comptes
        personnalisés conservés, comptes manquants ajoutés, numéros alignés sur{' '}
        {stats.formatCaracteres} caractères.
      </p>
      <div style={{ ...S.recap, ...(impact.hasChanges ? {} : S.recapMuted) }}>
        {impact.hasChanges
          ? 'Des modifications seront enregistrées dans les zones ci-dessous.'
          : 'Aucune modification détectée : le plan correspond déjà au catalogue fusionné.'}
      </div>
      <ZonesImpactees zones={impact.zonesImpactees} />
      <div style={S.kpiGrid}>
        <Kpi label="Plan actuel" value={stats.planActuel} />
        <Kpi label="Après fusion" value={stats.planApres} />
        <Kpi label="Comptes ajoutés" value={stats.comptesAjoutes} />
        <Kpi label="Libellés catalogue" value={stats.libellesCatalogue} />
        <Kpi label="Codes TVA ajoutés" value={stats.codesTvaAjoutes} />
        <Kpi label="Lignes écritures" value={stats.lignesEcritures} />
        <Kpi label="Perso. conservés" value={stats.comptesPersonnalises} />
        <Kpi label="N° normalisés" value={stats.numerosRealignes} />
      </div>
      <ImpactSection
        title="Comptes ajoutés au plan"
        sample={samples.ajouts}
        renderItem={(r) => `${r.numero} — ${r.libelle}`}
      />
      <ImpactSection
        title="Libellés mis à jour (catalogue)"
        sample={samples.misAJour}
        renderItem={(r) => `${r.numero} : « ${r.libelleAvant} » → « ${r.libelleApres} »`}
      />
      <ImpactSection
        title="Numéros complétés à 8 caractères (plan)"
        sample={samples.numerosRealignes}
        renderItem={(r) => `${r.avant} → ${r.apres} (${r.libelle})`}
      />
      <ImpactSection
        title="Lignes d’écriture mises à jour"
        sample={samples.ecrituresLignes}
        renderItem={(r) => `${r.piece} : ${r.avant} → ${r.apres}`}
        emptyLabel="Aucune ligne d’écriture à modifier"
      />
      <ImpactSection
        title="Comptes personnalisés conservés"
        sample={samples.personnalises}
        renderItem={(r) => `${r.numero} — ${r.libelle}`}
        emptyLabel="Aucun compte personnalisé"
      />
      {ecritures?.nbLignes > 0 && !samples.ecrituresLignes?.total ? (
        <p style={S.muted}>
          {ecritures.nbLignes} ligne(s) dans {ecritures.nbEcritures} écriture(s) concernée(s).
        </p>
      ) : null}
      <Warnings items={impact.warnings} />
    </>
  );
}

function bodyReload(impact) {
  const { stats, samples, ecritures } = impact;
  return (
    <>
      <p style={S.intro}>
        Remplacement intégral du plan par le catalogue développé (
        <strong>{impact.categorie}</strong>, {stats.catalogue}+ comptes de référence).
      </p>
      <div style={S.kpiGrid}>
        <Kpi label="Plan actuel" value={stats.planActuel} />
        <Kpi label="Nouveau plan" value={stats.planApres} />
        <Kpi label="Comptes retirés" value={stats.comptesRetires} />
        <Kpi label="Perso. retirés" value={stats.comptesPersonnalisesRetires} />
        <Kpi label="Mouvementés conservés" value={stats.comptesMouvementesConserves ?? 0} />
        <Kpi label="Utilisés en GL (perdus)" value={stats.comptesMouvementesRetires} />
        <Kpi label="Écritures" value={stats.ecritures} />
      </div>
      <ImpactSection
        title="Comptes mouvementés conservés (exercice courant ou passé)"
        sample={samples.conservesMouvementes}
        renderItem={(r) => `${r.numero} — ${r.libelle}${r.custom ? ' (personnalisé)' : ''}`}
      />
      <ImpactSection
        title="Comptes retirés du plan"
        sample={samples.disparus}
        renderItem={(r) =>
          `${r.numero} — ${r.libelle}${r.custom ? ' (personnalisé)' : ''}`
        }
      />
      <ImpactSection
        title="Comptes retirés mais encore dans des écritures"
        sample={samples.disparusMouvementes}
        renderItem={(r) => `${r.numero} — ${r.libelle}`}
      />
      {ecritures?.nbLignes > 0 ? (
        <p style={S.muted}>
          {ecritures.nbLignes} ligne(s) dans {ecritures.nbEcritures} écriture(s) pointent vers ces
          comptes.
        </p>
      ) : null}
      <Warnings items={impact.warnings} danger={!impact.safe} />
    </>
  );
}

function bodyAlign(impact) {
  if (!impact.changed) {
    return (
      <p style={S.intro}>
        Tous les numéros numériques sont déjà au format {impact.stats?.formatCaracteres || 8}{' '}
        caractères. Aucune modification nécessaire.
      </p>
    );
  }
  const { stats, samples } = impact;
  return (
    <>
      <p style={S.intro}>
        Complément des numéros à 8 caractères (zéros finaux) sur le plan, les paramètres, les codes
        TVA et les lignes d’écriture.
      </p>
      <div style={S.kpiGrid}>
        <Kpi label="Comptes plan" value={stats.planChanges} />
        <Kpi label="Lignes écritures" value={stats.lignesEcritures} />
        <Kpi label="Paramètres" value={stats.parametres} />
        <Kpi label="Codes TVA" value={stats.codesTva} />
      </div>
      <ImpactSection
        title="Plan comptable"
        sample={samples.planChanges}
        renderItem={(r) => `${r.avant} → ${r.apres} (${r.libelle})`}
      />
      <ImpactSection
        title="Écritures"
        sample={samples.ecritures}
        renderItem={(r) => `${r.piece || '—'} : ${r.avant} → ${r.apres}`}
      />
      <ImpactSection
        title="Paramètres par défaut"
        sample={samples.parametres}
        renderItem={(r) => `${r.cle} : ${r.avant} → ${r.apres}`}
      />
      <ImpactSection
        title="Codes TVA"
        sample={samples.tva}
        renderItem={(r) => `${r.code} (${r.champ}) : ${r.avant} → ${r.apres}`}
      />
      <Warnings items={impact.warnings} />
    </>
  );
}

function bodyVider(impact) {
  return (
    <>
      <p style={S.intro}>
        Exercice <strong>{impact.exercice || '—'}</strong> : suppression de toutes les écritures
        comptabilisées.
      </p>
      <div style={S.kpiGrid}>
        <Kpi label="Écritures supprimées" value={impact.stats.ecritures} />
        <Kpi label="Achats → brouillon" value={impact.stats.achatsReouverts} />
        <Kpi label="Journaux touchés" value={impact.stats.journaux} />
        {(impact.stats?.nbAnConservees || 0) > 0 ? (
          <Kpi label="AN conservées" value={impact.stats.nbAnConservees} />
        ) : null}
      </div>
      <Warnings items={impact.warnings} danger />
    </>
  );
}

function bodySupprimerEcritures(impact) {
  return (
    <>
      <p style={S.intro}>
        Exercice <strong>{impact.exercice || '—'}</strong> : suppression de{' '}
        <strong>{impact.stats.ecritures}</strong> écriture(s) sélectionnée(s).
      </p>
      <div style={S.kpiGrid}>
        <Kpi label="Écritures" value={impact.stats.ecritures} />
        <Kpi label="Achats → brouillon" value={impact.stats.achatsReouverts} />
        <Kpi label="Saisies → brouillon" value={impact.stats.saisiesReouvertes} />
        <Kpi label="Journaux touchés" value={impact.stats.journaux} />
        {(impact.stats?.nbAnExclues || 0) > 0 ? (
          <Kpi label="AN conservées" value={impact.stats.nbAnExclues} />
        ) : null}
      </div>
      <ImpactSection
        title="Écritures concernées"
        sample={impact.samples}
        renderItem={(line) => line}
        emptyLabel="Aucune écriture à supprimer"
      />
      <Warnings items={impact.warnings} danger />
    </>
  );
}

function bodyDeletePlan(impact) {
  return (
    <>
      <p style={S.intro}>
        Compte <strong style={{ fontFamily: 'monospace' }}>{impact.stats.numero}</strong>
        <br />
        {impact.stats.libelle}
      </p>
      <Warnings items={impact.warnings} danger={impact.blocked} />
    </>
  );
}

function bodyDeleteAux(impact) {
  return (
    <>
      <p style={S.intro}>
        Auxiliaire <strong style={{ fontFamily: 'monospace' }}>{impact.stats.numero}</strong>
      </p>
      <Warnings items={impact.warnings} danger={impact.blocked} />
    </>
  );
}

function bodyLettrageManuel(impact) {
  const { stats, samples } = impact;
  return (
    <>
      <p style={S.intro}>
        Exercice <strong>{impact.exercice || '—'}</strong>
        {stats.scopeCompte ? (
          <>
            {' '}
            · compte <strong style={{ fontFamily: 'monospace' }}>{stats.scopeCompte}</strong>
          </>
        ) : null}
        . Lettrage manuel sur les lignes sélectionnées.
      </p>
      <div style={S.recap}>
        <strong>{stats.modifications ?? 0}</strong> ligne(s) · code LET{' '}
        <strong style={{ fontFamily: 'monospace' }}>{stats.codeLet ?? '—'}</strong>
      </div>
      <ImpactSection
        title="Lignes modifiées (avant → après)"
        sample={samples?.lignes}
        renderItem={(line) => line}
        emptyLabel="Aucune modification"
      />
      <Warnings items={impact.warnings} />
    </>
  );
}

function bodyLettrageAuto(impact) {
  const { stats, samples } = impact;
  return (
    <>
      <p style={S.intro}>
        Exercice <strong>{impact.exercice || '—'}</strong>
        {stats.scopeCompte ? (
          <>
            {' '}
            · compte <strong style={{ fontFamily: 'monospace' }}>{stats.scopeCompte}</strong>
          </>
        ) : (
          ' · tous les comptes classes 1 à 4 mouvementés'
        )}
        . Confirmez pour enregistrer les codes LET du pré-lettrage.
      </p>
      <div style={{ ...S.recap, ...(stats.modifications ? {} : S.recapMuted) }}>
        <strong>Pré-lettrage</strong> : {stats.modifications ?? 0} modification(s) ·{' '}
        {stats.codesLet ?? 0} code(s) LET · {stats.ecrituresEcart ?? 0} écriture(s) d’écart ·{' '}
        {stats.nonLettrees ?? 0} ligne(s) encore non lettrées
      </div>
      <div style={S.kpiGrid}>
        <Kpi label="Comptes traités" value={stats.comptes ?? 0} />
        <Kpi label="Lignes à lettrer" value={stats.modifications ?? 0} />
        <Kpi label="Codes LET" value={stats.codesLet ?? 0} />
        <Kpi label="Écritures écart" value={stats.ecrituresEcart ?? 0} />
        <Kpi label="Non lettrées après" value={stats.nonLettrees ?? 0} />
      </div>
      <ImpactSection
        title="Codes LET proposés"
        sample={samples?.codes}
        renderItem={(line) => line}
        emptyLabel="Aucun code"
      />
      <ImpactSection
        title="Écritures d’écart proposées (OD 658/758)"
        sample={samples?.ecritures}
        renderItem={(line) => line}
        emptyLabel="Aucune écriture d’écart"
      />
      <ImpactSection
        title="Détail des lignes (avant → après)"
        sample={samples?.lignes}
        renderItem={(line) => line}
        emptyLabel="Aucune modification"
      />
      <Warnings items={impact.warnings} />
    </>
  );
}

function bodyPurgeAux(impact) {
  const { stats, samples } = impact;
  return (
    <>
      <p style={S.intro}>
        Suppression des comptes tiers non présents dans le journal / grand livre / balance.
      </p>
      <div style={S.kpiGrid}>
        <Kpi label="Fourn. supprimés" value={stats.fournisseursRetires} />
        <Kpi label="Clients supprimés" value={stats.clientsRetires} />
        <Kpi label="Fourn. conservés" value={stats.fournisseursConserves} />
        <Kpi label="Clients conservés" value={stats.clientsConserves} />
      </div>
      <ImpactSection
        title="Fournisseurs retirés"
        sample={samples.fournisseurs}
        renderItem={(r) => `${r.numero} — ${r.libelle}`}
      />
      <ImpactSection
        title="Clients retirés"
        sample={samples.clients}
        renderItem={(r) => `${r.numero} — ${r.libelle}`}
      />
      <Warnings items={impact.warnings} />
      {stats.fournisseursRetires + stats.clientsRetires === 0 ? (
        <p style={S.muted}>Aucun auxiliaire à purger.</p>
      ) : null}
    </>
  );
}

function bodySupprimerLigneSaisie(impact) {
  const { stats, comptabilisee } = impact;
  return (
    <>
      <p style={S.intro}>
        {comptabilisee
          ? 'Cette ligne et l’écriture comptabilisée associée seront définitivement retirées.'
          : 'Cette ligne sera retirée du brouillard de saisie.'}
      </p>
      <div style={S.kpiGrid}>
        <Kpi label="Date" value={stats.date} />
        <Kpi label={stats.tierLabel} value={stats.tier} />
        <Kpi label="N° facture" value={stats.facture} />
        <Kpi label="Montant TTC" value={stats.montant} />
        <Kpi label="Compte" value={stats.compte} />
      </div>
      {stats.libelle && stats.libelle !== '—' ? (
        <p style={S.muted}>
          Libellé : <strong>{stats.libelle}</strong>
        </p>
      ) : null}
      <Warnings items={impact.warnings} danger={comptabilisee} />
    </>
  );
}

function renderBody(impact) {
  if (!impact) return null;
  switch (impact.kind) {
    case 'supprimer-ligne-saisie':
      return bodySupprimerLigneSaisie(impact);
    case 'merge-pcg':
      return bodyMerge(impact);
    case 'reload-pcg':
      return bodyReload(impact);
    case 'align-numeros':
      return bodyAlign(impact);
    case 'vider-ecritures':
      return bodyVider(impact);
    case 'supprimer-ecritures':
      return bodySupprimerEcritures(impact);
    case 'delete-plan':
      return bodyDeletePlan(impact);
    case 'delete-aux':
      return bodyDeleteAux(impact);
    case 'purge-aux':
      return bodyPurgeAux(impact);
    case 'lettrage-auto':
      return bodyLettrageAuto(impact);
    case 'lettrage-manuel':
      return bodyLettrageManuel(impact);
    default:
      return <p style={S.intro}>Confirmer cette action ?</p>;
  }
}

function ChampConfirmationCase({ checked, onCheckedChange, disabled, label }) {
  return (
    <label
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: 10,
        marginTop: 16,
        padding: '12px 14px',
        borderRadius: 10,
        background: '#fff',
        border: '1px solid #e2e8f0',
        cursor: disabled ? 'not-allowed' : 'pointer',
        fontSize: 14,
        color: '#334155',
        lineHeight: 1.55,
      }}
    >
      <input
        type="checkbox"
        autoFocus
        disabled={disabled}
        checked={checked}
        onChange={(e) => onCheckedChange(e.target.checked)}
        style={{ marginTop: 3, width: 18, height: 18, flexShrink: 0 }}
        aria-label={label}
      />
      <span>{label}</span>
    </label>
  );
}

function labelConfirmationCase(impact, danger) {
  if (impact?.confirmCheckboxLabel) return impact.confirmCheckboxLabel;
  if (impact?.kind === 'supprimer-ligne-saisie') {
    return 'Je confirme vouloir supprimer cette ligne';
  }
  if (danger) return 'Je confirme cette action';
  return 'Je confirme';
}

export default function ComptaImpactConfirmModal({
  open,
  impact,
  busy = false,
  confirmChecked = false,
  onConfirmCheckedChange,
  onClose,
  onConfirm,
}) {
  if (!impact) return null;

  const blocked = impact.blocked === true;
  const danger =
    impact.danger ||
    impact.kind === 'supprimer-ligne-saisie' ||
    impact.kind === 'reload-pcg' ||
    impact.kind === 'vider-ecritures' ||
    impact.kind === 'supprimer-ecritures';
  const purgeEmpty = impact.kind === 'purge-aux' && impact.stats?.fournisseursRetires + impact.stats?.clientsRetires === 0;

  const showConfirm =
    !blocked &&
    !(impact.kind === 'align-numeros' && impact.changed === false) &&
    !(impact.kind === 'merge-pcg' && impact.hasChanges === false);

  const needConfirmCheck = Boolean(impact.requireOui) && showConfirm;
  const confirmOk = !needConfirmCheck || confirmChecked;
  const compact = impact.kind === 'supprimer-ligne-saisie';

  const confirmLabel =
    impact.kind === 'supprimer-ligne-saisie'
      ? 'Supprimer la ligne'
      : impact.kind === 'merge-pcg'
      ? 'Fusionner'
      : impact.kind === 'reload-pcg'
        ? 'Recharger le plan'
        : impact.kind === 'align-numeros'
          ? 'Normaliser'
          : impact.kind === 'vider-ecritures'
            ? 'Supprimer les écritures'
            : impact.kind === 'supprimer-ecritures'
              ? 'Supprimer'
              : impact.kind === 'purge-aux'
                ? 'Purger'
                : impact.kind === 'lettrage-auto'
                  ? 'Valider le lettrage'
                  : impact.kind === 'lettrage-manuel'
                    ? 'Appliquer le lettrage manuel'
                    : 'Confirmer';

  return (
    <HubModal
      open={open}
      icon={impact.icon}
      title={impact.title}
      danger={danger && showConfirm}
      bodyAlign="left"
      scrollBody={!compact}
      bodyScrollMaxHeight="min(58vh, 480px)"
      panelMaxWidth={compact ? 460 : 560}
      footerLayout="row"
      onEscape={busy ? undefined : onClose}
      body={
        <>
          {renderBody(impact)}
          {showConfirm && needConfirmCheck ? (
            <ChampConfirmationCase
              checked={confirmChecked}
              onCheckedChange={onConfirmCheckedChange}
              disabled={busy}
              label={labelConfirmationCase(impact, danger)}
            />
          ) : null}
        </>
      }
      footer={
        showConfirm ? (
          <>
            <HubModalBtn variant="ghost" onClick={onClose} disabled={busy} block={false}>
              Annuler
            </HubModalBtn>
            <HubModalBtn
              variant={danger ? 'danger' : 'primary'}
              disabled={busy || purgeEmpty || !confirmOk}
              onClick={onConfirm}
              block={false}
            >
              {busy ? 'Traitement…' : confirmLabel}
            </HubModalBtn>
          </>
        ) : (
          <HubModalBtn variant="ghost" onClick={onClose} disabled={busy}>
            Fermer
          </HubModalBtn>
        )
      }
    />
  );
}
