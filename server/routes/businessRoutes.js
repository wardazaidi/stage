import { randomBytes } from 'crypto';
import {
  getGcSnapshot,
  putGcSnapshot,
  migrateSqlClientsToRef,
  listFichesForSociete,
} from '../gcCommercialService.js';

export function registerBusinessRoutes(app, {
  pool,
  apiError,
  IS_PROD,
  getUserIdFromHeaders,
  assertAdminOwnsSociete,
}) {
app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true, db: 'postgres' });
  } catch (err) {
    res.status(503).json({ ok: false, error: IS_PROD ? 'DB unavailable' : err.message });
  }
});

// ============================================
// API RELATIONNELLE — tables normalisées
// ============================================

// ── ADMINISTRATEUR ──────────────────────────

/** GET /api/admin/:id — profil complet (admin + dirigeant + droits) */
app.get('/api/admin/:id', async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT a.*, d.titre AS dir_titre, d.nom AS dir_nom, d.prenom AS dir_prenom,
             d.email AS dir_email, d.telephone AS dir_telephone,
             d.adresse AS dir_adresse, d.code_postal AS dir_code_postal,
             d.ville AS dir_ville, d.est_associe AS dir_est_associe,
             d.date_debut_mandat, d.date_fin_mandat
      FROM administrateur a
      LEFT JOIN dirigeant d ON d.administrateur_id = a.id
      WHERE a.id = $1
    `, [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Admin not found' });
    res.json(rows[0]);
  } catch (err) { apiError(res, err); }
});

/** PATCH /api/admin/:id — mise à jour partielle */
app.patch('/api/admin/:id', async (req, res) => {
  try {
    const { derniere_connexion, societe_courante_id, custom_titles, permissions, active } = req.body;
    await pool.query(`
      UPDATE administrateur SET
        derniere_connexion = COALESCE($1, derniere_connexion),
        societe_courante_id= COALESCE($2, societe_courante_id),
        custom_titles      = COALESCE($3::jsonb, custom_titles),
        permissions        = COALESCE($4::jsonb, permissions),
        active             = COALESCE($5, active)
      WHERE id = $6
    `, [
      derniere_connexion || null,
      societe_courante_id || null,
      custom_titles ? JSON.stringify(custom_titles) : null,
      permissions  ? JSON.stringify(permissions)  : null,
      active != null ? active : null,
      req.params.id,
    ]);
    res.json({ success: true });
  } catch (err) { apiError(res, err); }
});

// ── SOCIÉTÉ ──────────────────────────────────

/** GET /api/societes — liste des sociétés de l'admin (via admin_societe) */
app.get('/api/societes', async (req, res) => {
  try {
    const adminId = getUserIdFromHeaders(req);
    if (!adminId) return res.status(401).json({ error: 'X-FINAXIS-User-Id requis' });
    const { rows } = await pool.query(`
      SELECT s.*, ase.type_acces
      FROM societe s
      JOIN admin_societe ase ON ase.societe_id = s.id
      WHERE ase.administrateur_id = $1
      ORDER BY s.raison_sociale
    `, [adminId]);
    res.json(rows);
  } catch (err) { apiError(res, err); }
});

/** GET /api/societes/:id — société + exercices */
app.get('/api/societes/:id', async (req, res) => {
  try {
    const { rows: socRows } = await pool.query('SELECT * FROM societe WHERE id = $1', [req.params.id]);
    if (!socRows.length) return res.status(404).json({ error: 'Société not found' });
    const { rows: exRows } = await pool.query(
      'SELECT id, code_exercice, date_debut, date_fin, statut, date_creation FROM exercice WHERE societe_id = $1 ORDER BY date_debut',
      [req.params.id]
    );
    res.json({ ...socRows[0], exercices: exRows });
  } catch (err) { apiError(res, err); }
});

/** PATCH /api/societes/:id */
app.patch('/api/societes/:id', async (req, res) => {
  try {
    const { raison_sociale, siret, statut_societe, date_radiation, exercice_actif_id, parametres } = req.body;
    await pool.query(`
      UPDATE societe SET
        raison_sociale    = COALESCE($1, raison_sociale),
        siret             = COALESCE($2, siret),
        statut_societe    = COALESCE($3, statut_societe),
        date_radiation    = COALESCE($4, date_radiation),
        exercice_actif_id = COALESCE($5, exercice_actif_id),
        parametres        = COALESCE($6::jsonb, parametres)
      WHERE id = $7
    `, [
      raison_sociale || null, siret || null, statut_societe || null,
      date_radiation || null, exercice_actif_id || null,
      parametres ? JSON.stringify(parametres) : null,
      req.params.id,
    ]);
    res.json({ success: true });
  } catch (err) { apiError(res, err); }
});

/* ── Whitelists de colonnes (protection SQL injection) ─────────────────── */
const JURIDIQUE_COLS = new Set([
  'raison_sociale','forme_juridique','capital_social','capital_social_variable',
  'capital_variable_min','capital_variable_max','siret','numero_rcs','code_ape_naf',
  'adresse','code_postal','ville','date_creation','date_immatriculation_rcs',
  'objet_social','duree_societe','nombre_associes','enable_associes',
  'gestion_salaries','nombre_salaries_juridique','regime_matrimonial_dirigeant',
  'date_debut_exercice','date_fin_exercice','date_cloture_exercice',
  'depot_actes_greffe','date_depot_actes','numero_depot',
  'commissaire_aux_comptes','nom_commissaire','email_commissaire',
  'expert_comptable','nom_expert','email_expert',
  'adresse_correspondance','code_postal_correspondance','ville_correspondance',
  'nom_gerant','prenom_gerant','email_gerant','telephone_gerant',
  'numero_tva_intra','taux_tva_reduit','taux_tva_normal','taux_tva_intermediaire',
  'holding','societe_mere_id','denomination_mere','siren_mere',
  'commentaire','notes','metadata',
]);
const SOCIAL_COLS = new Set([
  'numero_urssaf','code_urssaf','numero_siret_social','code_naf_social',
  'convention_collective','code_convention_collective','idcc',
  'nombre_salaries','effectif_moyen','masse_salariale',
  'taux_accident_travail','taux_prevoyance','taux_mutuelle',
  'date_premiere_embauche','date_derniere_rupture',
  'csf_activite','date_affiliation_urssaf','numero_affiliation_prevoyance',
  'regime_prevoyance','organisme_prevoyance','contrat_prevoyance',
  'regime_mutuelle','organisme_mutuelle','contrat_mutuelle',
  'participation_employeur_mutuelle','participation_employeur_prevoyance',
  'prelevement_a_la_source','taux_neutre',
  'commentaire_social','notes_social','metadata_social',
]);
const FISCAL_COLS = new Set([
  'numero_tva','regime_fiscal','type_impot','categorie_revenu',
  'regime_tva','periodicite_tva','jour_depot_tva','mois_depot_tva',
  'taux_is','taux_is_reduit','seuil_is_reduit',
  'cfe_base','cfe_taux','cvae_applicable',
  'date_debut_activite_fiscale','date_fin_activite_fiscale',
  'exercice_fiscal_debut','exercice_fiscal_fin',
  'regime_micro','seuil_micro_bic','seuil_micro_bnc',
  'liasse_fiscale_type','centre_impots','service_impots',
  'option_is','date_option_is','date_option_tva',
  'taux_credit_impot_recherche','plafond_cir',
  'commentaire_fiscal','notes_fiscal','metadata_fiscal',
]);

function buildSafeSetClause(fields, whitelist) {
  const safe = Object.keys(fields).filter(k => whitelist.has(k));
  if (safe.length === 0) return null;
  const sets = safe.map((k, i) => `${k} = $${i + 2}`).join(', ');
  const vals = safe.map(k => fields[k]);
  return { sets, vals };
}

// ── EXERCICE ─────────────────────────────────

/** GET /api/exercices/:id — exercice complet (juridique + social + fiscal) */
app.get('/api/exercices/:id', async (req, res) => {
  try {
    const [exR, jurR, socR, fisR] = await Promise.all([
      pool.query('SELECT * FROM exercice    WHERE id          = $1', [req.params.id]),
      pool.query('SELECT * FROM juridique   WHERE exercice_id = $1', [req.params.id]),
      pool.query('SELECT * FROM social      WHERE exercice_id = $1', [req.params.id]),
      pool.query('SELECT * FROM fiscal      WHERE exercice_id = $1', [req.params.id]),
    ]);
    if (!exR.rows.length) return res.status(404).json({ error: 'Exercice not found' });
    res.json({
      ...exR.rows[0],
      juridique: jurR.rows[0] || null,
      social:    socR.rows[0] || null,
      fiscal:    fisR.rows[0] || null,
    });
  } catch (err) { apiError(res, err); }
});

/** PATCH /api/exercices/:id/juridique */
app.patch('/api/exercices/:id/juridique', async (req, res) => {
  try {
    const clause = buildSafeSetClause(req.body, JURIDIQUE_COLS);
    if (!clause) return res.status(400).json({ error: 'Aucun champ valide fourni' });
    await pool.query(
      `UPDATE juridique SET ${clause.sets} WHERE exercice_id = $1`,
      [req.params.id, ...clause.vals]
    );
    res.json({ success: true });
  } catch (err) { apiError(res, err); }
});

/** PATCH /api/exercices/:id/social */
app.patch('/api/exercices/:id/social', async (req, res) => {
  try {
    const clause = buildSafeSetClause(req.body, SOCIAL_COLS);
    if (!clause) return res.status(400).json({ error: 'Aucun champ valide fourni' });
    await pool.query(
      `UPDATE social SET ${clause.sets} WHERE exercice_id = $1`,
      [req.params.id, ...clause.vals]
    );
    res.json({ success: true });
  } catch (err) { apiError(res, err); }
});

/** PATCH /api/exercices/:id/fiscal */
app.patch('/api/exercices/:id/fiscal', async (req, res) => {
  try {
    const clause = buildSafeSetClause(req.body, FISCAL_COLS);
    if (!clause) return res.status(400).json({ error: 'Aucun champ valide fourni' });
    await pool.query(
      `UPDATE fiscal SET ${clause.sets} WHERE exercice_id = $1`,
      [req.params.id, ...clause.vals]
    );
    res.json({ success: true });
  } catch (err) { apiError(res, err); }
});

// ── ASSOCIÉS ─────────────────────────────────

/** GET /api/exercices/:id/associes */
app.get('/api/exercices/:id/associes', async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT * FROM associe WHERE exercice_id = $1 ORDER BY nom, prenom',
      [req.params.id]
    );
    res.json(rows);
  } catch (err) { apiError(res, err); }
});

/** POST /api/exercices/:id/associes */
app.post('/api/exercices/:id/associes', async (req, res) => {
  try {
    const a = req.body;
    const id = a.associe_id || `asc_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    await pool.query(`
      INSERT INTO associe (associe_id, exercice_id, code_interne, titre, nom, prenom,
        email, telephone, date_naissance, lieu_naissance, nationalite,
        type_piece_identite, numero_piece_identite, expiration_piece_identite,
        regime_matrimonial, conjoint_nom, conjoint_prenom, adresse, code_postal, ville,
        date_entree, date_sortie, etat_civil, nombre_parts, montant_parts,
        pourcentage_capital, pourcentage_droits_vote, valeur_totale_parts,
        type_associe, societe_denomination, societe_forme, societe_siren, societe_siret,
        societe_adresse, societe_code_postal, societe_ville,
        representant_nom, representant_prenom, representant_fonction,
        associe_liens, associe_lie, renseigner_id_conjoint)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,
              $21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,$36,$37,$38,$39,$40,$41,$42)
      ON CONFLICT (associe_id) DO UPDATE SET
        nom = EXCLUDED.nom, prenom = EXCLUDED.prenom, email = EXCLUDED.email,
        nombre_parts = EXCLUDED.nombre_parts, pourcentage_capital = EXCLUDED.pourcentage_capital
    `, [
      id, req.params.id, a.code_interne || id,
      a.titre||null, a.nom||null, a.prenom||null, a.email||null, a.telephone||null,
      a.date_naissance||null, a.lieu_naissance||null, a.nationalite||null,
      a.type_piece_identite||null, a.numero_piece_identite||null, a.expiration_piece_identite||null,
      a.regime_matrimonial||null, a.conjoint_nom||null, a.conjoint_prenom||null,
      a.adresse||null, a.code_postal||null, a.ville||null,
      a.date_entree||null, a.date_sortie||null, a.etat_civil||null,
      a.nombre_parts||0, a.montant_parts||0, a.pourcentage_capital||0,
      a.pourcentage_droits_vote||0, a.valeur_totale_parts||0,
      a.type_associe||'physique',
      a.societe_denomination||null, a.societe_forme||null, a.societe_siren||null, a.societe_siret||null,
      a.societe_adresse||null, a.societe_code_postal||null, a.societe_ville||null,
      a.representant_nom||null, a.representant_prenom||null, a.representant_fonction||null,
      JSON.stringify(a.associe_liens||[]), a.associe_lie||false, a.renseigner_id_conjoint !== false,
    ]);
    res.json({ success: true, associe_id: id });
  } catch (err) { apiError(res, err); }
});

/** DELETE /api/associes/:id */
app.delete('/api/associes/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM associe WHERE associe_id = $1', [req.params.id]);
    res.json({ success: true });
  } catch (err) { apiError(res, err); }
});

// ── VÉHICULES ────────────────────────────────

/** GET /api/exercices/:id/vehicules */
app.get('/api/exercices/:id/vehicules', async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT v.*, a.nom AS associe_nom, a.prenom AS associe_prenom
      FROM vehicule v
      LEFT JOIN associe a ON a.associe_id = v.proprietaire_associe_id
      WHERE v.exercice_id = $1
      ORDER BY v.marque, v.modele
    `, [req.params.id]);
    res.json(rows);
  } catch (err) { apiError(res, err); }
});

/** POST /api/exercices/:id/vehicules */
app.post('/api/exercices/:id/vehicules', async (req, res) => {
  try {
    const v = req.body;
    const id = v.vehicule_id || `veh_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const estDirigeant = v.proprietaire_associe_id == null;
    await pool.query(`
      INSERT INTO vehicule
        (vehicule_id, exercice_id, code_interne, proprietaire_associe_id,
         est_proprietaire_dirigeant, immatriculation, marque, modele,
         type_vehicule, energie_vehicule, date_achat_vehicule, kilometrage_vehicule,
         proprietaire_vehicule, usage_pro_pourcent, puissance_fiscale_cv,
         date_debut_remboursement_frais_km)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
      ON CONFLICT (vehicule_id) DO UPDATE SET
        immatriculation            = EXCLUDED.immatriculation,
        marque                     = EXCLUDED.marque,
        modele                     = EXCLUDED.modele,
        est_proprietaire_dirigeant = EXCLUDED.est_proprietaire_dirigeant,
        proprietaire_associe_id    = EXCLUDED.proprietaire_associe_id
    `, [
      id, req.params.id, v.code_interne || id,
      v.proprietaire_associe_id || null, estDirigeant,
      v.immatriculation||null, v.marque||null, v.modele||null,
      v.type_vehicule||null, v.energie_vehicule||null,
      v.date_achat_vehicule||null, v.kilometrage_vehicule||0,
      v.proprietaire_vehicule||null, v.usage_pro_pourcent||0, v.puissance_fiscale_cv||0,
      v.date_debut_remboursement_frais_km||null,
    ]);
    res.json({ success: true, vehicule_id: id });
  } catch (err) { apiError(res, err); }
});

/** DELETE /api/vehicules/:id */
app.delete('/api/vehicules/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM vehicule WHERE vehicule_id = $1', [req.params.id]);
    res.json({ success: true });
  } catch (err) { apiError(res, err); }
});

// ── ÉTABLISSEMENTS ───────────────────────────

/** GET /api/exercices/:id/etablissements */
app.get('/api/exercices/:id/etablissements', async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT * FROM etablissement WHERE exercice_id = $1 ORDER BY denomination',
      [req.params.id]
    );
    res.json(rows);
  } catch (err) { apiError(res, err); }
});

/** POST /api/exercices/:id/etablissements */
app.post('/api/exercices/:id/etablissements', async (req, res) => {
  try {
    const e = req.body;
    const id = e.etablissement_id || `etb_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    await pool.query(`
      INSERT INTO etablissement
        (etablissement_id, code_interne, exercice_id, denomination, siret,
         adresse, code_postal, ville, activite, nombre_salaries)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
      ON CONFLICT (etablissement_id) DO UPDATE SET
        denomination    = EXCLUDED.denomination,
        siret           = EXCLUDED.siret,
        nombre_salaries = EXCLUDED.nombre_salaries
    `, [
      id, e.code_interne || id, req.params.id,
      e.denomination||null, e.siret||null, e.adresse||null,
      e.code_postal||null, e.ville||null, e.activite||null, e.nombre_salaries||0,
    ]);
    res.json({ success: true, etablissement_id: id });
  } catch (err) { apiError(res, err); }
});

// ── PARTICIPATIONS ───────────────────────────

/** GET /api/exercices/:id/participations */
app.get('/api/exercices/:id/participations', async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT * FROM participation WHERE exercice_id = $1 ORDER BY societe_fille',
      [req.params.id]
    );
    res.json(rows);
  } catch (err) { apiError(res, err); }
});

/** POST /api/exercices/:id/participations */
app.post('/api/exercices/:id/participations', async (req, res) => {
  try {
    const p = req.body;
    const id = p.participation_id || `part_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    await pool.query(`
      INSERT INTO participation
        (participation_id, exercice_id, societe_mere, societe_fille, date_debut,
         societe, forme, siren, siret, pourcentage_capital, pourcentage_vote, role)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
      ON CONFLICT (participation_id) DO UPDATE SET
        pourcentage_capital = EXCLUDED.pourcentage_capital,
        pourcentage_vote    = EXCLUDED.pourcentage_vote
    `, [
      id, req.params.id,
      p.societe_mere || 'MERE', p.societe_fille || 'FILLE',
      p.date_debut || new Date().toISOString().slice(0, 10),
      p.societe||null, p.forme||null, p.siren||null, p.siret||null,
      p.pourcentage_capital||0, p.pourcentage_vote||0, p.role||null,
    ]);
    res.json({ success: true, participation_id: id });
  } catch (err) { apiError(res, err); }
});

// ── TRAJETS ──────────────────────────────────

/** GET /api/exercices/:id/trajets */
app.get('/api/exercices/:id/trajets', async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT * FROM trajet WHERE exercice_id = $1 ORDER BY date, heure',
      [req.params.id]
    );
    res.json(rows);
  } catch (err) { apiError(res, err); }
});

/** POST /api/exercices/:id/trajets */
app.post('/api/exercices/:id/trajets', async (req, res) => {
  try {
    const t = req.body;
    const id = t.trajet_id || `traj_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    await pool.query(`
      INSERT INTO trajet
        (trajet_id, exercice_id, date, heure, adresse_depart, adresse_arrivee,
         distance_km, type_deplacement, peage, parking, note, ref_type, ref_index)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
      ON CONFLICT (trajet_id) DO UPDATE SET
        date        = EXCLUDED.date,
        distance_km = EXCLUDED.distance_km
    `, [
      id, req.params.id, t.date,
      t.heure||null, t.adresse_depart||null, t.adresse_arrivee||null,
      t.distance_km||0, t.type_deplacement||null,
      t.peage||0, t.parking||0, t.note||null, t.ref_type||null,
      t.ref_index != null ? t.ref_index : null,
    ]);
    res.json({ success: true, trajet_id: id });
  } catch (err) { apiError(res, err); }
});

/** DELETE /api/trajets/:id */
app.delete('/api/trajets/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM trajet WHERE trajet_id = $1', [req.params.id]);
    res.json({ success: true });
  } catch (err) { apiError(res, err); }
});

// ── DOCUMENTS ────────────────────────────────

/** GET /api/documents?entite_type=JURIDIQUE&entite_id=jur_xxx */
app.get('/api/documents', async (req, res) => {
  try {
    const { entite_type, entite_id } = req.query;
    if (!entite_type || !entite_id) return res.status(400).json({ error: 'entite_type et entite_id requis' });
    const { rows } = await pool.query(
      'SELECT * FROM document WHERE entite_type = $1 AND entite_id = $2 ORDER BY date DESC',
      [entite_type, entite_id]
    );
    res.json(rows);
  } catch (err) { apiError(res, err); }
});

// ── CLIENTS ──────────────────────────────────

/** GET /api/societes/:id/clients */
app.get('/api/societes/:id/clients', async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT * FROM client WHERE societe_id = $1 ORDER BY nom',
      [req.params.id]
    );
    res.json(rows);
  } catch (err) { apiError(res, err); }
});

/** POST /api/societes/:id/clients */
app.post('/api/societes/:id/clients', async (req, res) => {
  try {
    const c = req.body;
    const id = c.id || `cli_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    await pool.query(`
      INSERT INTO client
        (id, societe_id, code_interne, nom, type_client, denomination,
         forme, siren, siret, rcs, contact, email, telephone,
         adresse, code_postal, ville, tva, remise, notes)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
      ON CONFLICT (id) DO UPDATE SET
        nom   = EXCLUDED.nom,
        email = EXCLUDED.email,
        siret = EXCLUDED.siret
    `, [
      id, req.params.id, c.code_interne || id,
      c.nom||null, c.type_client||null, c.denomination||null, c.forme||null,
      c.siren||null, c.siret||null, c.rcs||null, c.contact||null,
      c.email||null, c.telephone||null, c.adresse||null, c.code_postal||null,
      c.ville||null, c.tva||null, c.remise||0, c.notes||null,
    ]);
    res.json({ success: true, id });
  } catch (err) { apiError(res, err); }
});

/** DELETE /api/clients/:id */
app.delete('/api/clients/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM client WHERE id = $1', [req.params.id]);
    res.json({ success: true });
  } catch (err) { apiError(res, err); }
});

// ── GESTION COMMERCIALE (snapshot JSON + gc_* + fiche_client) ─────────────

/** GET /api/societes/:societeId/gc/exercice/:exerciceCode */
app.get('/api/societes/:societeId/gc/exercice/:exerciceCode', async (req, res) => {
  try {
    const adminId = getUserIdFromHeaders(req);
    if (!adminId) return res.status(401).json({ error: 'X-FINAXIS-User-Id requis' });
    const { societeId, exerciceCode } = req.params;
    if (!(await assertAdminOwnsSociete(adminId, societeId))) {
      return res.status(403).json({ error: 'Accès société refusé' });
    }
    const code = decodeURIComponent(exerciceCode);
    const snap = await getGcSnapshot(pool, societeId, code);
    res.json(snap);
  } catch (err) { apiError(res, err); }
});

/** PUT /api/societes/:societeId/gc/exercice/:exerciceCode — corps = payload (articles, devis, factures, avoirs, _numeros…) */
app.put('/api/societes/:societeId/gc/exercice/:exerciceCode', async (req, res) => {
  try {
    const adminId = getUserIdFromHeaders(req);
    if (!adminId) return res.status(401).json({ error: 'X-FINAXIS-User-Id requis' });
    const { societeId, exerciceCode } = req.params;
    if (!(await assertAdminOwnsSociete(adminId, societeId))) {
      return res.status(403).json({ error: 'Accès société refusé' });
    }
    const code = decodeURIComponent(exerciceCode);
    const payload = req.body;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return res.status(400).json({ error: 'Corps JSON objet requis' });
    }
    await putGcSnapshot(pool, societeId, code, payload);
    res.json({ success: true });
  } catch (err) { apiError(res, err); }
});

/** POST /api/societes/:societeId/gc/migrate-legacy-clients — client SQL → ref_etablissement + fiche_client */
app.post('/api/societes/:societeId/gc/migrate-legacy-clients', async (req, res) => {
  try {
    const adminId = getUserIdFromHeaders(req);
    if (!adminId) return res.status(401).json({ error: 'X-FINAXIS-User-Id requis' });
    const { societeId } = req.params;
    if (!(await assertAdminOwnsSociete(adminId, societeId))) {
      return res.status(403).json({ error: 'Accès société refusé' });
    }
    const r = await migrateSqlClientsToRef(pool, societeId);
    res.json(r);
  } catch (err) { apiError(res, err); }
});

/** GET /api/societes/:societeId/gc/fiches-client */
app.get('/api/societes/:societeId/gc/fiches-client', async (req, res) => {
  try {
    const adminId = getUserIdFromHeaders(req);
    if (!adminId) return res.status(401).json({ error: 'X-FINAXIS-User-Id requis' });
    const { societeId } = req.params;
    if (!(await assertAdminOwnsSociete(adminId, societeId))) {
      return res.status(403).json({ error: 'Accès société refusé' });
    }
    const rows = await listFichesForSociete(pool, societeId);
    res.json(rows);
  } catch (err) { apiError(res, err); }
});

// ============================================
// NOTIFICATIONS — espace personnel + liens inter-espaces
// ============================================

/** Génère un ID notification stable (sans dépendance externe) */
function newNotifId() {
  return `notif_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;
}

/**
 * Résout le destinataire à partir des headers de session.
 * Retourne { col, val } pour les requêtes SQL, ou null si non authentifié.
 */
function resolveDestinataire(req) {
  const userId   = req.headers['x-finaxis-user-id']   || null;
  const userType = req.headers['x-finaxis-user-type']  || null;
  if (!userId) return null;
  if (userType === 'compteEtablissement') {
    return { col: 'destinataire_compte_id', val: userId };
  }
  return { col: 'destinataire_admin_id', val: userId };
}

/** Libellés affichage sans JOIN societe/exercice (schéma métier optionnel). */
function enrichNotificationRow(n) {
  const meta =
    n.metadata && typeof n.metadata === 'object' && !Array.isArray(n.metadata)
      ? n.metadata
      : {};
  return {
    ...n,
    societe_nom:
      n.societe_nom ||
      meta.societe_nom ||
      meta.societeLabel ||
      meta.societe_label ||
      null,
    exercice_code:
      n.exercice_code ||
      meta.exercice_code ||
      meta.codeExercice ||
      meta.code_exercice ||
      null,
  };
}

/**
 * GET /api/notifications
 * Query params : type, priority, read (true|false), includeDismissed, limit, offset, sortBy (date|priority)
 * Retourne uniquement les notifications de l'espace courant (filtrage strict par destinataire).
 */
app.get('/api/notifications', async (req, res) => {
  const dest = resolveDestinataire(req);
  if (!dest) return res.status(401).json({ error: 'Session requise (X-FINAXIS-User-Id)' });

  const {
    type, priority, read,
    includeDismissed = 'false',
    limit = '100', offset = '0',
    sortBy = 'date',
  } = req.query;

  try {
    const conds = [`n.${dest.col} = $1`];
    const vals  = [dest.val];
    let p = 2;

    if (includeDismissed !== 'true') { conds.push('n.dismissed = false'); }
    if (type)     { conds.push(`n.type = $${p++}`);     vals.push(type); }
    if (priority) { conds.push(`n.priority = $${p++}`); vals.push(priority); }
    if (read !== undefined) {
      conds.push(`n.read = $${p++}`);
      vals.push(read === 'true');
    }
    // Expiration : exclure les expirées
    conds.push('(n.expires_at IS NULL OR n.expires_at > NOW())');

    const orderSQL = sortBy === 'priority'
      ? `CASE n.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END ASC, n.created_at DESC`
      : `n.created_at DESC`;

    vals.push(Math.min(parseInt(limit, 10) || 100, 500));
    vals.push(Math.max(parseInt(offset, 10) || 0, 0));

    const { rows: rawRows } = await pool.query(
      `SELECT n.*
       FROM notification n
       WHERE ${conds.join(' AND ')}
       ORDER BY ${orderSQL}
       LIMIT $${p++} OFFSET $${p}`,
      vals
    );
    const rows = rawRows.map(enrichNotificationRow);

    // Compte non lus pour badge
    const { rows: countRows } = await pool.query(
      `SELECT COUNT(*)::int AS unread FROM notification
       WHERE ${dest.col} = $1 AND read = false AND dismissed = false
         AND (expires_at IS NULL OR expires_at > NOW())`,
      [dest.val]
    );

    res.json({ notifications: rows, unread: countRows[0].unread });
  } catch (err) { apiError(res, err); }
});

/**
 * POST /api/notifications
 * Crée une notification pour un espace donné.
 * Body : { type, category, priority, title, message, metadata,
 *          action_view, action_label, action_url, action_espace_code, action_admin_id,
 *          societe_id, exercice_id, entity_type, entity_id,
 *          expires_at, dedup_key,
 *          // Destinataire explicite (pour envoi inter-espace) :
 *          destinataire_admin_id | destinataire_compte_id,
 *          // Source :
 *          source_admin_id | source_compte_id }
 */
app.post('/api/notifications', async (req, res) => {
  const dest = resolveDestinataire(req);
  if (!dest) return res.status(401).json({ error: 'Session requise' });

  const b = req.body;
  if (!b.title) return res.status(400).json({ error: 'title requis' });

  // Destinataire : explicite (envoi inter-espace) ou self
  let destAdminId  = b.destinataire_admin_id  || null;
  let destCompteId = b.destinataire_compte_id || null;
  if (!destAdminId && !destCompteId) {
    if (dest.col === 'destinataire_admin_id')  destAdminId  = dest.val;
    else                                        destCompteId = dest.val;
  }

  // Source
  const srcAdminId  = b.source_admin_id  || (dest.col === 'destinataire_admin_id'  ? dest.val : null);
  const srcCompteId = b.source_compte_id || (dest.col === 'destinataire_compte_id' ? dest.val : null);

  const id = newNotifId();

  try {
    // Déduplication : si dedup_key fourni, on met à jour plutôt que d'insérer
    if (b.dedup_key) {
      const dedupCol = destAdminId ? 'destinataire_admin_id' : 'destinataire_compte_id';
      const dedupVal = destAdminId || destCompteId;
      await pool.query(
        `INSERT INTO notification
           (id, destinataire_admin_id, destinataire_compte_id,
            source_admin_id, source_compte_id,
            societe_id, exercice_id, entity_type, entity_id,
            type, category, priority, title, message, metadata,
            action_view, action_label, action_url, action_espace_code, action_admin_id,
            expires_at, dedup_key, read, dismissed)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16,$17,$18,$19,$20,$21,$22,false,false)
         ON CONFLICT (${dedupCol}, dedup_key) WHERE dedup_key IS NOT NULL AND dismissed = false
         DO UPDATE SET
           title    = EXCLUDED.title,
           message  = EXCLUDED.message,
           priority = EXCLUDED.priority,
           metadata = EXCLUDED.metadata,
           read     = false,
           updated_at = NOW()`,
        [
          id, destAdminId, destCompteId,
          srcAdminId, srcCompteId,
          b.societe_id||null, b.exercice_id||null, b.entity_type||null, b.entity_id||null,
          b.type||'info', b.category||'general', b.priority||'normal',
          b.title, b.message||'',
          JSON.stringify(b.metadata||{}),
          b.action_view||null, b.action_label||null, b.action_url||null,
          b.action_espace_code||null, b.action_admin_id||null,
          b.expires_at||null, b.dedup_key,
        ]
      );
    } else {
      await pool.query(
        `INSERT INTO notification
           (id, destinataire_admin_id, destinataire_compte_id,
            source_admin_id, source_compte_id,
            societe_id, exercice_id, entity_type, entity_id,
            type, category, priority, title, message, metadata,
            action_view, action_label, action_url, action_espace_code, action_admin_id,
            expires_at, dedup_key)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16,$17,$18,$19,$20,$21,$22)`,
        [
          id, destAdminId, destCompteId,
          srcAdminId, srcCompteId,
          b.societe_id||null, b.exercice_id||null, b.entity_type||null, b.entity_id||null,
          b.type||'info', b.category||'general', b.priority||'normal',
          b.title, b.message||'',
          JSON.stringify(b.metadata||{}),
          b.action_view||null, b.action_label||null, b.action_url||null,
          b.action_espace_code||null, b.action_admin_id||null,
          b.expires_at||null, b.dedup_key||null,
        ]
      );
    }
    res.status(201).json({ success: true, id });
  } catch (err) { apiError(res, err); }
});

/**
 * PATCH /api/notifications/:id — Marquer lu / non-lu / dismissed
 * Body : { read?, dismissed? }
 */
app.patch('/api/notifications/:id', async (req, res) => {
  const dest = resolveDestinataire(req);
  if (!dest) return res.status(401).json({ error: 'Session requise' });
  const { read, dismissed } = req.body;
  if (read === undefined && dismissed === undefined)
    return res.status(400).json({ error: 'read ou dismissed requis' });
  try {
    const sets = [];
    const vals = [req.params.id, dest.val];
    let p = 3;
    if (read       !== undefined) { sets.push(`read = $${p++}`);      vals.push(!!read); }
    if (dismissed  !== undefined) { sets.push(`dismissed = $${p++}`); vals.push(!!dismissed); }
    sets.push('updated_at = NOW()');
    const { rowCount } = await pool.query(
      `UPDATE notification SET ${sets.join(', ')}
       WHERE id = $1 AND ${dest.col} = $2`,
      vals
    );
    if (!rowCount) return res.status(404).json({ error: 'Notification non trouvée ou accès refusé' });
    res.json({ success: true });
  } catch (err) { apiError(res, err); }
});

/**
 * POST /api/notifications/mark-all-read — Marquer toutes comme lues
 */
app.post('/api/notifications/mark-all-read', async (req, res) => {
  const dest = resolveDestinataire(req);
  if (!dest) return res.status(401).json({ error: 'Session requise' });
  try {
    const { rowCount } = await pool.query(
      `UPDATE notification SET read = true, updated_at = NOW()
       WHERE ${dest.col} = $1 AND read = false AND dismissed = false`,
      [dest.val]
    );
    res.json({ success: true, updated: rowCount });
  } catch (err) { apiError(res, err); }
});

/**
 * DELETE /api/notifications/:id — Suppression définitive (admin seulement)
 */
app.delete('/api/notifications/:id', async (req, res) => {
  const dest = resolveDestinataire(req);
  if (!dest) return res.status(401).json({ error: 'Session requise' });
  try {
    const { rowCount } = await pool.query(
      'DELETE FROM notification WHERE id = $1 AND ' + dest.col + ' = $2',
      [req.params.id, dest.val]
    );
    if (!rowCount) return res.status(404).json({ error: 'Notification non trouvée ou accès refusé' });
    res.json({ success: true });
  } catch (err) { apiError(res, err); }
});

/**
 * DELETE /api/notifications — Suppression en lot (lues + dismissed)
 * Body : { mode: 'read' | 'dismissed' | 'all' }
 */
app.delete('/api/notifications', async (req, res) => {
  const dest = resolveDestinataire(req);
  if (!dest) return res.status(401).json({ error: 'Session requise' });
  const { mode = 'dismissed' } = req.body || {};
  const allowed = { read: 'read = true', dismissed: 'dismissed = true', all: 'true' };
  const cond = allowed[mode];
  if (!cond) return res.status(400).json({ error: 'mode invalide (read|dismissed|all)' });
  try {
    const { rowCount } = await pool.query(
      `DELETE FROM notification WHERE ${dest.col} = $1 AND ${cond}`,
      [dest.val]
    );
    res.json({ success: true, deleted: rowCount });
  } catch (err) { apiError(res, err); }
});

/**
 * GET /api/notifications/badge — Compte non-lus rapide (pour le header)
 */
app.get('/api/notifications/badge', async (req, res) => {
  const dest = resolveDestinataire(req);
  if (!dest) return res.json({ unread: 0 });
  try {
    const { rows } = await pool.query(
      `SELECT COUNT(*)::int AS unread FROM notification
       WHERE ${dest.col} = $1 AND read = false AND dismissed = false
         AND (expires_at IS NULL OR expires_at > NOW())`,
      [dest.val]
    );
    res.json({ unread: rows[0].unread });
  } catch (err) { apiError(res, err); }
});

// ── ACCÈS EXTERNES ─────────────────────────────────────────────────────────
// Partage d'espace société (consultation ou modification) via token sécurisé.
// Toutes les opérations CRUD sont isolées par grantor_admin_id.
// ─────────────────────────────────────────────────────────────────────────

/**
 * GET /api/acces-externes — Liste les accès pour une société (par le propriétaire)
 */
app.get('/api/acces-externes', async (req, res) => {
  const grantorId = getUserIdFromHeaders(req);
  if (!grantorId) return res.status(401).json({ error: 'Session requise' });
  const { societe_code } = req.query;
  if (!societe_code) return res.status(400).json({ error: 'societe_code requis' });
  try {
    const { rows } = await pool.query(
      `SELECT id, created_at, updated_at, societe_code, societe_siret, societe_nom,
              email, nom, prenom, niveau, statut, expires_at, derniere_connexion, note
       FROM acces_externe
       WHERE societe_code = $1 AND grantor_admin_id = $2
       ORDER BY created_at DESC`,
      [societe_code, grantorId]
    );
    res.json(rows);
  } catch (err) { apiError(res, err); }
});

/**
 * POST /api/acces-externes — Créer un accès
 */
app.post('/api/acces-externes', async (req, res) => {
  const grantorId = getUserIdFromHeaders(req);
  if (!grantorId) return res.status(401).json({ error: 'Session requise' });
  const { societe_code, societe_siret, societe_nom, email, nom, prenom, niveau, expires_at, note } = req.body || {};
  if (!societe_code || !email || !niveau) {
    return res.status(400).json({ error: 'societe_code, email et niveau sont requis' });
  }
  if (!['consultation', 'modification'].includes(niveau)) {
    return res.status(400).json({ error: 'niveau invalide (consultation|modification)' });
  }
  const cleanEmail = String(email).toLowerCase().trim();
  if (!cleanEmail.includes('@')) {
    return res.status(400).json({ error: 'Email invalide' });
  }
  try {
    const id    = `accext_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;
    const token = randomBytes(24).toString('hex');
    await pool.query(
      `INSERT INTO acces_externe
         (id, societe_code, societe_siret, societe_nom, grantor_admin_id,
          email, nom, prenom, niveau, token, expires_at, note)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [id, societe_code, societe_siret||null, societe_nom||null, grantorId,
       cleanEmail, nom||null, prenom||null, niveau, token,
       expires_at||null, note||null]
    );
    const { rows } = await pool.query(
      'SELECT * FROM acces_externe WHERE id = $1', [id]
    );
    res.status(201).json(rows[0]);
  } catch (err) { apiError(res, err); }
});

/**
 * PATCH /api/acces-externes/:id — Modifier (niveau, statut, expiration, contact, note)
 */
const ACCES_PATCH_COLS = new Set(['niveau', 'statut', 'expires_at', 'nom', 'prenom', 'note', 'email']);

app.patch('/api/acces-externes/:id', async (req, res) => {
  const grantorId = getUserIdFromHeaders(req);
  if (!grantorId) return res.status(401).json({ error: 'Session requise' });
  const fields = Object.fromEntries(
    Object.entries(req.body || {}).filter(([k]) => ACCES_PATCH_COLS.has(k))
  );
  if (Object.keys(fields).length === 0) {
    return res.status(400).json({ error: 'Aucun champ modifiable fourni' });
  }
  if (fields.niveau && !['consultation', 'modification'].includes(fields.niveau)) {
    return res.status(400).json({ error: 'niveau invalide' });
  }
  if (fields.statut && !['actif', 'suspendu', 'expire'].includes(fields.statut)) {
    return res.status(400).json({ error: 'statut invalide' });
  }
  try {
    const keys = Object.keys(fields);
    const sets = keys.map((k, i) => `${k} = $${i + 3}`).join(', ');
    const vals = keys.map(k => fields[k]);
    const { rowCount } = await pool.query(
      `UPDATE acces_externe SET ${sets}, updated_at = NOW()
       WHERE id = $1 AND grantor_admin_id = $2`,
      [req.params.id, grantorId, ...vals]
    );
    if (rowCount === 0) return res.status(404).json({ error: 'Accès non trouvé ou non autorisé' });
    res.json({ success: true });
  } catch (err) { apiError(res, err); }
});

/**
 * DELETE /api/acces-externes/:id — Révoquer un accès
 */
app.delete('/api/acces-externes/:id', async (req, res) => {
  const grantorId = getUserIdFromHeaders(req);
  if (!grantorId) return res.status(401).json({ error: 'Session requise' });
  try {
    await pool.query(
      'DELETE FROM acces_externe WHERE id = $1 AND grantor_admin_id = $2',
      [req.params.id, grantorId]
    );
    res.json({ success: true });
  } catch (err) { apiError(res, err); }
});

/**
 * GET /api/acces-externes/token/:token — Valide un token d'accès (endpoint public)
 * Retourne les infos de la société + niveau d'accès (sans exposer le token)
 */
app.get('/api/acces-externes/token/:token', async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, societe_code, societe_siret, societe_nom,
              email, nom, prenom, niveau, statut, expires_at, derniere_connexion
       FROM acces_externe
       WHERE token = $1
         AND statut = 'actif'
         AND (expires_at IS NULL OR expires_at > NOW())`,
      [req.params.token]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Lien d\'accès invalide, révoqué ou expiré' });
    }
    // Mise à jour de la dernière connexion (fire-and-forget)
    pool.query(
      'UPDATE acces_externe SET derniere_connexion = NOW() WHERE token = $1',
      [req.params.token]
    ).catch(() => {});
    res.json(rows[0]);
  } catch (err) { apiError(res, err); }
});
}
