/**
 * Gestion commerciale : snapshot JSON + synchronisation ref_etablissement / fiche_client / gc_devis|facture|avoir
 */
import { createHash } from 'crypto';

function normSiret14(s) {
  if (s == null || s === '') return '';
  const n = String(s).replace(/\D/g, '');
  return n.length === 14 ? n : '';
}

function slugId(part) {
  return String(part || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100);
}

export function refEtablissementId(societeId, siret14) {
  return `re_${slugId(societeId)}_${siret14}`;
}

export function ficheClientIdForEtab(reId) {
  return `fc_${reId}`;
}

export function gcDevisId(societeId, exerciceCode, numero) {
  const h = createHash('sha256').update(`${societeId}|${exerciceCode}|${numero}`).digest('hex').slice(0, 24);
  return `gd_${h}`;
}

export function gcFactureId(societeId, exerciceCode, numero) {
  const h = createHash('sha256').update(`f|${societeId}|${exerciceCode}|${numero}`).digest('hex').slice(0, 24);
  return `gf_${h}`;
}

export function gcAvoirId(societeId, exerciceCode, numero) {
  const h = createHash('sha256').update(`a|${societeId}|${exerciceCode}|${numero}`).digest('hex').slice(0, 24);
  return `ga_${h}`;
}

function nicFromSiret(s14) {
  return s14.length >= 14 ? s14.slice(9, 14) : null;
}

/** Collecte les SIRET clients depuis le payload UI */
function collectSiretsFromPayload(payload) {
  const set = new Set();
  const add = (s) => {
    const n = normSiret14(s);
    if (n) set.add(n);
  };
  (payload.devis || []).forEach((d) => add(d.clientSiret));
  (payload.factures || []).forEach((f) => add(f.clientSiret));
  (payload.avoirs || []).forEach((a) => add(a.clientSiret));
  return [...set];
}

/**
 * Upsert ref_etablissement + fiche_client pour un SIRET (client facturable)
 */
export async function upsertRefEtabAndFiche(pool, societeId, siret14, nomCommercial, extra = {}) {
  const reId = refEtablissementId(societeId, siret14);
  const fcId = ficheClientIdForEtab(reId);
  const nic = nicFromSiret(siret14);

  await pool.query(
    `INSERT INTO ref_etablissement (id, societe_id, siret, nic, nom_etablissement, actif)
     VALUES ($1, $2, $3, $4, $5, true)
     ON CONFLICT (id) DO UPDATE SET
       siret = COALESCE(EXCLUDED.siret, ref_etablissement.siret),
       nic = COALESCE(EXCLUDED.nic, ref_etablissement.nic),
       nom_etablissement = COALESCE(NULLIF(EXCLUDED.nom_etablissement, ''), ref_etablissement.nom_etablissement)`,
    [reId, societeId, siret14, nic, nomCommercial || `Client ${siret14}`]
  );

  await pool.query(
    `INSERT INTO fiche_client (id, etablissement_id, code_client, statut_client, mode_reglement, delai_reglement,
       plafond_credit, encours_autorise, email_facturation, telephone_facturation, actif)
     VALUES ($1, $2, $3, 'actif', $4, $5, $6, $7, $8, $9, true)
     ON CONFLICT (etablissement_id) DO UPDATE SET
       code_client = COALESCE(EXCLUDED.code_client, fiche_client.code_client),
       email_facturation = COALESCE(EXCLUDED.email_facturation, fiche_client.email_facturation),
       telephone_facturation = COALESCE(EXCLUDED.telephone_facturation, fiche_client.telephone_facturation)`,
    [
      fcId,
      reId,
      extra.code_client || siret14,
      extra.mode_reglement || null,
      extra.delai_reglement != null ? parseInt(extra.delai_reglement, 10) : null,
      extra.plafond_credit != null ? extra.plafond_credit : null,
      extra.encours_autorise != null ? extra.encours_autorise : null,
      extra.email_facturation || null,
      extra.telephone_facturation || null,
    ]
  );

  return { refEtabId: reId, ficheClientId: fcId };
}

async function deleteGcRowsForExercice(client, societeId, exerciceCode) {
  await client.query(
    `DELETE FROM gc_avoir WHERE facture_id IN (
       SELECT f.id FROM gc_facture f
       WHERE f.exercice_code = $2 AND f.client_id IN (
         SELECT fc.id FROM fiche_client fc
         INNER JOIN ref_etablissement re ON fc.etablissement_id = re.id
         WHERE re.societe_id = $1
       )
     )`,
    [societeId, exerciceCode]
  );
  await client.query(
    `DELETE FROM gc_facture WHERE exercice_code = $2 AND client_id IN (
       SELECT fc.id FROM fiche_client fc
       INNER JOIN ref_etablissement re ON fc.etablissement_id = re.id
       WHERE re.societe_id = $1
     )`,
    [societeId, exerciceCode]
  );
  await client.query(
    `DELETE FROM gc_devis WHERE exercice_code = $2 AND client_id IN (
       SELECT fc.id FROM fiche_client fc
       INNER JOIN ref_etablissement re ON fc.etablissement_id = re.id
       WHERE re.societe_id = $1
     )`,
    [societeId, exerciceCode]
  );
}

function parseDate(d) {
  if (!d) return null;
  const s = String(d).split('T')[0];
  return s || null;
}

async function buildFicheBySiretMap(pool, societeId, payload) {
  const sirets = collectSiretsFromPayload(payload);
  const ficheBySiret = new Map();
  for (const s14 of sirets) {
    let label = s14;
    const fromDevis = (payload.devis || []).find((d) => normSiret14(d.clientSiret) === s14);
    const fromFac = (payload.factures || []).find((f) => normSiret14(f.clientSiret) === s14);
    const fromAv = (payload.avoirs || []).find((a) => normSiret14(a.clientSiret) === s14);
    if (fromDevis && fromDevis.clientDenomination) label = fromDevis.clientDenomination;
    else if (fromFac && fromFac.clientDenomination) label = fromFac.clientDenomination;
    else if (fromAv && fromAv.clientDenomination) label = fromAv.clientDenomination;
    const r = await upsertRefEtabAndFiche(pool, societeId, s14, label, {});
    ficheBySiret.set(s14, r.ficheClientId);
  }
  return ficheBySiret;
}

/**
 * Remplace les lignes gc_* pour l’exercice (après delete), dans une transaction déjà ouverte sur `client`.
 */
async function replaceGcRelationalRows(client, societeId, exerciceCode, payload, ficheBySiret) {
  await deleteGcRowsForExercice(client, societeId, exerciceCode);

  const devisIdByNumero = new Map();

  for (const d of payload.devis || []) {
    const s14 = normSiret14(d.clientSiret);
    if (!s14) continue;
    const fcId = ficheBySiret.get(s14);
    if (!fcId) continue;
    const id = gcDevisId(societeId, exerciceCode, d.numero || '');
    devisIdByNumero.set(d.numero, id);
    await client.query(
      `INSERT INTO gc_devis (id, client_id, exercice_code, numero_devis, date_devis, date_validite, statut_devis,
         montant_ht, montant_tva, montant_ttc, commentaire, payload_json)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb)`,
      [
        id,
        fcId,
        exerciceCode,
        d.numero || null,
        parseDate(d.dateCreation || d.date_devis),
        parseDate(d.dateValidite),
        d.statut || d.statut_devis || null,
        d.montantHT != null ? d.montantHT : null,
        d.montantTVA != null ? d.montantTVA : null,
        d.montantTTC != null ? d.montantTTC : null,
        d.commentaire || null,
        JSON.stringify(d),
      ]
    );
  }

  for (const f of payload.factures || []) {
    const s14 = normSiret14(f.clientSiret);
    if (!s14) continue;
    const fcId = ficheBySiret.get(s14);
    if (!fcId) continue;
    let devisId = null;
    if (f.devisNumero && devisIdByNumero.has(f.devisNumero)) {
      devisId = devisIdByNumero.get(f.devisNumero);
    }
    const id = gcFactureId(societeId, exerciceCode, f.numero || '');
    await client.query(
      `INSERT INTO gc_facture (id, client_id, devis_id, exercice_code, numero_facture, date_facture, date_echeance,
         statut_facture, montant_ht, montant_tva, montant_ttc, solde_restant, payload_json)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb)`,
      [
        id,
        fcId,
        devisId,
        exerciceCode,
        f.numero || null,
        parseDate(f.dateFacture || f.date_facture),
        parseDate(f.dateEcheance || f.date_echeance),
        f.statut || f.statut_facture || 'Validée',
        f.montantHT != null ? f.montantHT : null,
        f.montantTVA != null ? f.montantTVA : null,
        f.montantTTC != null ? f.montantTTC : null,
        f.solde_restant != null ? f.solde_restant : f.montantTTC,
        JSON.stringify(f),
      ]
    );
  }

  const factureIdByNumero = new Map();
  const { rows: facRows } = await client.query(
    `SELECT id, numero_facture FROM gc_facture WHERE exercice_code = $1 AND client_id IN (
       SELECT fc.id FROM fiche_client fc INNER JOIN ref_etablissement re ON fc.etablissement_id = re.id WHERE re.societe_id = $2
     )`,
    [exerciceCode, societeId]
  );
  facRows.forEach((r) => {
    if (r.numero_facture) factureIdByNumero.set(r.numero_facture, r.id);
  });

  for (const a of payload.avoirs || []) {
    const fn = a.factureNumero || a.facture_numero;
    const factureId = fn ? factureIdByNumero.get(fn) : null;
    if (!factureId) continue;
    const id = gcAvoirId(societeId, exerciceCode, a.numero || '');
    await client.query(
      `INSERT INTO gc_avoir (id, facture_id, exercice_code, numero_avoir, date_avoir, motif_avoir,
         montant_ht, montant_tva, montant_ttc, type_avoir, payload_json)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb)`,
      [
        id,
        factureId,
        exerciceCode,
        a.numero || null,
        parseDate(a.dateAvoir || a.date_avoir),
        a.motif || a.motif_avoir || (a.type === 'partiel' ? 'Avoir partiel' : 'Avoir total'),
        a.montantHT != null ? a.montantHT : null,
        a.montantTVA != null ? a.montantTVA : null,
        a.montantTTC != null ? a.montantTTC : null,
        a.type || 'total',
        JSON.stringify(a),
      ]
    );
  }
}

/**
 * Synchronise les tables relationnelles à partir du payload UI (devis / factures / avoirs).
 */
export async function syncRelationalFromPayload(pool, societeId, exerciceCode, payload) {
  const ficheBySiret = await buildFicheBySiretMap(pool, societeId, payload);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await replaceGcRelationalRows(client, societeId, exerciceCode, payload, ficheBySiret);
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

export async function getGcSnapshot(pool, societeId, exerciceCode) {
  const { rows } = await pool.query(
    'SELECT payload, updated_at FROM gc_exercice_snapshot WHERE societe_id = $1 AND exercice_code = $2',
    [societeId, exerciceCode]
  );
  if (!rows.length) return { payload: null, updated_at: null };
  return { payload: rows[0].payload, updated_at: rows[0].updated_at };
}

export async function putGcSnapshot(pool, societeId, exerciceCode, payload) {
  const ficheBySiret = await buildFicheBySiretMap(pool, societeId, payload);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO gc_exercice_snapshot (societe_id, exercice_code, payload, updated_at)
       VALUES ($1, $2, $3::jsonb, NOW())
       ON CONFLICT (societe_id, exercice_code) DO UPDATE SET
         payload = EXCLUDED.payload, updated_at = NOW()`,
      [societeId, exerciceCode, JSON.stringify(payload)]
    );
    await replaceGcRelationalRows(client, societeId, exerciceCode, payload, ficheBySiret);
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/**
 * Migre les lignes table `client` (legacy) vers ref_etablissement + fiche_client
 */
export async function migrateSqlClientsToRef(pool, societeId) {
  const { rows } = await pool.query('SELECT * FROM client WHERE societe_id = $1', [societeId]);
  let n = 0;
  for (const c of rows) {
    const s14 = normSiret14(c.siret);
    if (!s14) continue;
    await upsertRefEtabAndFiche(pool, societeId, s14, c.denomination || c.nom || `Client ${s14}`, {
      code_client: c.code_interne || c.code_client,
      email_facturation: c.email,
      telephone_facturation: c.telephone,
      mode_reglement: null,
    });
    n++;
  }
  return { migrated: n };
}

/**
 * Liste fiches clients + SIRET pour l’UI
 */
export async function listFichesForSociete(pool, societeId) {
  const { rows } = await pool.query(
    `SELECT fc.id AS fiche_id, fc.code_client, fc.email_facturation, fc.telephone_facturation, fc.actif,
            re.siret, re.nom_etablissement
     FROM fiche_client fc
     INNER JOIN ref_etablissement re ON re.id = fc.etablissement_id
     WHERE re.societe_id = $1
     ORDER BY re.siret`,
    [societeId]
  );
  return rows;
}
