/**
 * ============================================================
 * FINAXIS — Migration ETL : kv_store → tables relationnelles
 * ============================================================
 *
 * Ce script lit toutes les données stockées dans kv_store
 * (format JSON / localStorage sérialisé) et les insère dans
 * les tables relationnelles PostgreSQL définies dans schema.sql.
 *
 * Ordre d'insertion (respecte les FKs) :
 *   1. administrateur
 *   2. dirigeant
 *   3. societe  (exercice_actif_id défini en dernier)
 *   4. admin_societe
 *   5. exercice
 *   6. juridique | social | fiscal  (1:1 exercice)
 *   7. associe
 *   8. vehicule  (FK vers associe résolue via code_interne)
 *   9. etablissement
 *  10. participation
 *  11. document  (JURIDIQUE / ASSOCIE / CLIENT)
 *  12. trajet
 *  13. client
 *
 * Idempotent : ON CONFLICT DO NOTHING / DO UPDATE sur les PKs.
 *
 * Usage :
 *   node scripts/migrate-kv-to-relational.js
 *   ou : DATABASE_URL=postgres://... node scripts/migrate-kv-to-relational.js
 *
 * Variables d'environnement (.env ou shell) :
 *   DATABASE_URL  — connexion PostgreSQL
 *   DATABASE_SSL  — 'true' pour activer TLS
 *   DRY_RUN       — 'true' pour simuler sans écrire
 * ============================================================
 */

import 'dotenv/config';
import pg from 'pg';

const { Pool } = pg;

const DRY_RUN = process.env.DRY_RUN === 'true';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : false,
});

// ── helpers ──────────────────────────────────────────────────

function orNull(v) {
  if (v === undefined || v === null || v === '') return null;
  return v;
}

function orDate(v) {
  if (!v || v === '') return null;
  const d = String(v).trim();
  // Accepte YYYY-MM-DD, YYYY-MM-DDTHH:mm:ss…
  return d.match(/^\d{4}-\d{2}-\d{2}/) ? d.slice(0, 10) : null;
}

function orNumeric(v, def = 0) {
  const n = parseFloat(v);
  return isNaN(n) ? def : n;
}

function orInt(v, def = 0) {
  const n = parseInt(v);
  return isNaN(n) ? def : n;
}

function mapStatutExercice(s) {
  // JS: 'en_cours' | 'cloture' | 'ouvert'  →  SQL: 'ouvert' | 'cloture'
  if (s === 'cloture') return 'cloture';
  return 'ouvert';
}

let _queryCount = 0;
async function query(client, sql, params) {
  _queryCount++;
  if (DRY_RUN) {
    console.log(`[DRY] ${sql.trim().slice(0, 80)}…`);
    return { rows: [], rowCount: 0 };
  }
  return client.query(sql, params);
}

// ── lecture kv_store ─────────────────────────────────────────

async function loadKvStore(client) {
  const { rows } = await client.query('SELECT key, value FROM kv_store');
  const kv = {};
  for (const r of rows) {
    // Supprimer le préfixe "user:{id}:" pour exposer la clé nue
    const stripped = r.key.replace(/^user:[^:]+:/, '');
    // Si la même clé nue existe déjà, la version namespacée est prioritaire
    kv[stripped] = r.value;
  }
  return kv;
}

// ── migration ─────────────────────────────────────────────────

async function migrate() {
  const client = await pool.connect();
  try {
    console.log('=== FINAXIS : Migration kv_store → tables relationnelles ===');
    if (DRY_RUN) console.log('[DRY_RUN] Aucune écriture ne sera effectuée.');

    const kv = await loadKvStore(client);

    // adminAccounts : tableau d'objets Administrateur sérialisés
    const adminAccounts = Array.isArray(kv['adminAccounts']) ? kv['adminAccounts'] : [];
    console.log(`Administrateurs trouvés : ${adminAccounts.length}`);

    if (!DRY_RUN) await client.query('BEGIN');

    // ── MAP global : codeInterne societe → id societe (pour admin_societe)
    const societeIdByCode = new Map(); // code_interne → id (SQL PK)

    // ── Passe 1 : administrateurs + dirigeants + sociétés ────────────────
    for (const adminJson of adminAccounts) {
      if (!adminJson || !adminJson.id) continue;

      const adminId = adminJson.id;
      console.log(`  → Admin : ${adminJson.username} (${adminId})`);

      // 1. ADMINISTRATEUR
      await query(client, `
        INSERT INTO administrateur
          (id, username, password, role, societe_courante_id,
           created_by_id, date_creation, derniere_connexion,
           custom_titles, permissions, active)
        VALUES ($1,$2,$3,$4,NULL,$5,$6,$7,$8,$9,$10)
        ON CONFLICT (id) DO UPDATE SET
          username          = EXCLUDED.username,
          password          = EXCLUDED.password,
          role              = EXCLUDED.role,
          created_by_id     = EXCLUDED.created_by_id,
          date_creation     = EXCLUDED.date_creation,
          derniere_connexion= EXCLUDED.derniere_connexion,
          custom_titles     = EXCLUDED.custom_titles,
          permissions       = EXCLUDED.permissions,
          active            = EXCLUDED.active
      `, [
        adminId,
        adminJson.username,
        adminJson.password || '',
        adminJson.role || 'user',
        orNull(adminJson.createdBy),
        orNull(adminJson.dateCreation) || new Date().toISOString(),
        orNull(adminJson.derniereConnexion),
        JSON.stringify(adminJson.customTitles || {}),
        JSON.stringify(adminJson.permissions || []),
        adminJson.active !== false,
      ]);

      // 2. DIRIGEANT
      const dir = adminJson.dirigeant || {};
      const dirigeantId = `dir_${adminId}`;
      await query(client, `
        INSERT INTO dirigeant
          (id, administrateur_id, titre, nom, prenom, email, telephone,
           adresse, code_postal, ville, est_associe,
           date_debut_mandat, date_fin_mandat)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
        ON CONFLICT (administrateur_id) DO UPDATE SET
          titre             = EXCLUDED.titre,
          nom               = EXCLUDED.nom,
          prenom            = EXCLUDED.prenom,
          email             = EXCLUDED.email,
          telephone         = EXCLUDED.telephone,
          adresse           = EXCLUDED.adresse,
          code_postal       = EXCLUDED.code_postal,
          ville             = EXCLUDED.ville,
          est_associe       = EXCLUDED.est_associe,
          date_debut_mandat = EXCLUDED.date_debut_mandat,
          date_fin_mandat   = EXCLUDED.date_fin_mandat
      `, [
        dirigeantId,
        adminId,
        orNull(dir.titre),
        orNull(dir.nom),
        orNull(dir.prenom),
        orNull(dir.email),
        orNull(dir.telephone),
        orNull(dir.adresse),
        orNull(dir.codePostal),
        orNull(dir.ville),
        dir.estAssocie === true,
        orDate(dir.dateDebutMandat),
        orDate(dir.dateFinMandat),
      ]);

      // 3. SOCIÉTÉS
      const societes = Array.isArray(adminJson.societes) ? adminJson.societes : [];
      for (const socJson of societes) {
        if (!socJson || !socJson.codeInterne) continue;

        const societeId = socJson.id || socJson.codeInterne;
        societeIdByCode.set(socJson.codeInterne, societeId);

        const parametres = socJson.parametres || {};
        console.log(`      Société : ${socJson.raisonSociale} (${socJson.codeInterne})`);

        await query(client, `
          INSERT INTO societe
            (id, raison_sociale, siret, code_interne, statut_societe,
             date_radiation, exercice_actif_id, parametres)
          VALUES ($1,$2,$3,$4,'active',NULL,NULL,$5)
          ON CONFLICT (id) DO UPDATE SET
            raison_sociale    = EXCLUDED.raison_sociale,
            siret             = EXCLUDED.siret,
            parametres        = EXCLUDED.parametres
        `, [
          societeId,
          orNull(socJson.raisonSociale),
          orNull(socJson.siret),
          socJson.codeInterne,
          JSON.stringify(parametres),
        ]);

        // ── EXERCICES ────────────────────────────────────────
        const exercices = Array.isArray(socJson.exercices) ? socJson.exercices : [];
        // Map code_interne_associe → associe_id (PK) pour résoudre FK vehicule
        const associeIdByCode = new Map(); // exerciceId + '::' + codeInterne → associe_id

        for (const exJson of exercices) {
          if (!exJson || !exJson.id) continue;
          const exId = exJson.id;
          console.log(`        Exercice : ${exJson.codeExercice} (${exId})`);

          // 5. EXERCICE
          await query(client, `
            INSERT INTO exercice
              (id, societe_id, date_debut, date_fin, code_exercice, statut, date_creation)
            VALUES ($1,$2,$3,$4,$5,$6,$7)
            ON CONFLICT (id) DO UPDATE SET
              date_debut    = EXCLUDED.date_debut,
              date_fin      = EXCLUDED.date_fin,
              code_exercice = EXCLUDED.code_exercice,
              statut        = EXCLUDED.statut,
              date_creation = EXCLUDED.date_creation
          `, [
            exId,
            societeId,
            orDate(exJson.dateDebut) || '1900-01-01',
            orDate(exJson.dateFin)   || '1900-12-31',
            exJson.codeExercice || exId,
            mapStatutExercice(exJson.statut),
            orNull(exJson.dateCreation) || new Date().toISOString(),
          ]);

          const jur = exJson.juridique || {};
          const soc = exJson.social    || {};
          const fis = exJson.fiscal    || {};

          // 6a. JURIDIQUE
          const juridiquePK = `jur_${exId}`;
          await query(client, `
            INSERT INTO juridique
              (id, exercice_id, raison_sociale, forme_juridique, capital_social,
               siret, adresse, code_postal, ville, date_creation, numero_rcs,
               objet_social, duree_societe, date_cloture, date_fin_societe,
               gestion_salaries, nombre_associes, enable_associes,
               nombre_etablissements, enable_etablissements,
               nombre_participations, enable_participations,
               vehicule_utilisateur_id, champs_personnalises)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,NULL,$23)
            ON CONFLICT (exercice_id) DO UPDATE SET
              raison_sociale        = EXCLUDED.raison_sociale,
              forme_juridique       = EXCLUDED.forme_juridique,
              capital_social        = EXCLUDED.capital_social,
              siret                 = EXCLUDED.siret,
              adresse               = EXCLUDED.adresse,
              code_postal           = EXCLUDED.code_postal,
              ville                 = EXCLUDED.ville,
              date_creation         = EXCLUDED.date_creation,
              numero_rcs            = EXCLUDED.numero_rcs,
              objet_social          = EXCLUDED.objet_social,
              duree_societe         = EXCLUDED.duree_societe,
              date_cloture          = EXCLUDED.date_cloture,
              date_fin_societe      = EXCLUDED.date_fin_societe,
              gestion_salaries      = EXCLUDED.gestion_salaries,
              nombre_associes       = EXCLUDED.nombre_associes,
              enable_associes       = EXCLUDED.enable_associes,
              nombre_etablissements = EXCLUDED.nombre_etablissements,
              enable_etablissements = EXCLUDED.enable_etablissements,
              nombre_participations = EXCLUDED.nombre_participations,
              enable_participations = EXCLUDED.enable_participations,
              champs_personnalises  = EXCLUDED.champs_personnalises
          `, [
            juridiquePK,
            exId,
            orNull(jur.raisonSociale),
            orNull(jur.formeJuridique),
            orNumeric(jur.capitalSocial),
            orNull(jur.siret),
            orNull(jur.adresse),
            orNull(jur.codePostal),
            orNull(jur.ville),
            orDate(jur.dateCreation),
            orNull(jur.numeroRCS),
            orNull(jur.objetSocial),
            orInt(jur.dureeSociete, 99),
            orDate(jur.dateCloture),
            orDate(jur.dateFinSociete),
            orNull(jur.gestionSalaries),
            orInt(jur.nombreAssocies),
            jur.enableAssocies === true,
            orInt(jur.nombreEtablissements),
            jur.enableEtablissements === true,
            orInt(jur.nombreParticipations),
            jur.enableParticipations === true,
            JSON.stringify({}), // champs_personnalises (dynamiques non capturés ici)
          ]);

          // 6b. SOCIAL
          await query(client, `
            INSERT INTO social
              (id, exercice_id, numero_urssaf, numero_siret, code_naf, libelle_naf,
               convention_collective, code_idcc, date_application_convention,
               nombre_salaries, nombre_cdi, nombre_cdd, nombre_temps_plein,
               nombre_temps_partiel, nombre_apprentis, nombre_stagiaires, effectif_moyen,
               masse_salariale_annuelle, salaire_moyen_brut, charges_sociales, taux_charges,
               caisse_retraite, numero_caisse_retraite, caisse_prevoyance, numero_prevoyance,
               mutuelle_sante, numero_mutuelle, medecine_du_travail, numero_medecine_travail,
               comite_entreprise, delegues_syndicaux, comite_societe_economique, nombre_representants,
               budget_formation, nombre_heures_formation, opco, numero_opco,
               document_unique_evaluation, date_derniere_duer, taux_accident_travail, nombre_accidents_travail,
               numero_risque_professionnel, contrats_aides, type_contrats_aides, aides_emploi,
               credit_impot_apprentissage, duree_travail_hebdo, heures_supplementaires,
               jours_feries, jours_conges_payes, jours_rtt,
               inspection_travail, adresse_inspection, date_dernier_controle, observations_controle,
               total_cotisations_patronales, total_cotisations_salariales,
               date_declaration_dsn, periodicite_declaration,
               commentaires_social, observations_social, particularites, champs_personnalises)
            VALUES (
              $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,
              $11,$12,$13,$14,$15,$16,$17,$18,$19,$20,
              $21,$22,$23,$24,$25,$26,$27,$28,$29,$30,
              $31,$32,$33,$34,$35,$36,$37,$38,$39,$40,
              $41,$42,$43,$44,$45,$46,$47,$48,$49,$50,
              $51,$52,$53,$54,$55,$56,$57,$58,$59,$60,
              $61,$62
            )
            ON CONFLICT (exercice_id) DO UPDATE SET
              numero_urssaf              = EXCLUDED.numero_urssaf,
              numero_siret               = EXCLUDED.numero_siret,
              code_naf                   = EXCLUDED.code_naf,
              libelle_naf                = EXCLUDED.libelle_naf,
              convention_collective      = EXCLUDED.convention_collective,
              code_idcc                  = EXCLUDED.code_idcc,
              nombre_salaries            = EXCLUDED.nombre_salaries,
              masse_salariale_annuelle   = EXCLUDED.masse_salariale_annuelle,
              champs_personnalises       = EXCLUDED.champs_personnalises
          `, [
            `soc_${exId}`, exId,
            orNull(soc.numeroURSSAF), orNull(soc.numeroSIRET), orNull(soc.codeNAF), orNull(soc.libelleNAF),
            orNull(soc.conventionCollective), orNull(soc.codeIDCC), orDate(soc.dateApplicationConvention),
            orInt(soc.nombreSalaries), orInt(soc.nombreCDI), orInt(soc.nombreCDD),
            orInt(soc.nombreTempsPlein), orInt(soc.nombreTempsPartiel), orInt(soc.nombreApprentis),
            orInt(soc.nombreStagiaires), orInt(soc.effectifMoyen),
            orNumeric(soc.masseSalarialeAnnuelle), orNumeric(soc.salaireMoyenBrut),
            orNumeric(soc.chargesSociales), orNumeric(soc.tauxCharges),
            orNull(soc.caisseRetraite), orNull(soc.numeroCaisseRetraite),
            orNull(soc.caissePrevoyance), orNull(soc.numeroPrevoyance),
            orNull(soc.mutuelleSante), orNull(soc.numeroMutuelle),
            orNull(soc.medecineduTravail), orNull(soc.numeroMedecineTravail),
            orNull(soc.comiteEntreprise), orNull(soc.deleguesSyndicaux),
            orNull(soc.comiteSocieteEconomique), orInt(soc.nombreRepresentants),
            orNumeric(soc.budgetFormation), orInt(soc.nombreHeuresFormation),
            orNull(soc.OPCO), orNull(soc.numeroOPCO),
            orNull(soc.documentUniqueEvaluation), orDate(soc.dateDerniereDUER),
            orNumeric(soc.tauxAccidentTravail), orInt(soc.nombreAccidentsTravail),
            orNull(soc.numeroRisqueProfessionnel), orNull(soc.contratsAides),
            orNull(soc.typeContratsAides), orNull(soc.aidesEmploi),
            orNumeric(soc.creditImpotApprentissage),
            orInt(soc.dureeTravailHebdo, 35), orInt(soc.heuresSupplementaires),
            orInt(soc.joursFeries), orInt(soc.joursCongesPayes, 25), orInt(soc.joursRTT),
            orNull(soc.inspectionTravail), orNull(soc.adresseInspection),
            orDate(soc.dateDernierControle), orNull(soc.observationsControle),
            orNumeric(soc.totalCotisationsPatronales), orNumeric(soc.totalCotisationsSalariales),
            orDate(soc.dateDeclarationDSN), orNull(soc.periodiciteDeclaration),
            orNull(soc.commentairesSocial), orNull(soc.observationsSocial), orNull(soc.particularites),
            JSON.stringify({}),
          ]);

          // 6c. FISCAL
          await query(client, `
            INSERT INTO fiscal
              (id, exercice_id, numero_tva, regime_fiscal, type_impot,
               categorie_revenu, regime_tva, jour_depot_tva, centre_impots,
               commentaire_fiscal, observations_fiscal, champs_personnalises)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
            ON CONFLICT (exercice_id) DO UPDATE SET
              numero_tva          = EXCLUDED.numero_tva,
              regime_fiscal       = EXCLUDED.regime_fiscal,
              type_impot          = EXCLUDED.type_impot,
              categorie_revenu    = EXCLUDED.categorie_revenu,
              regime_tva          = EXCLUDED.regime_tva,
              jour_depot_tva      = EXCLUDED.jour_depot_tva,
              centre_impots       = EXCLUDED.centre_impots,
              commentaire_fiscal  = EXCLUDED.commentaire_fiscal,
              observations_fiscal = EXCLUDED.observations_fiscal,
              champs_personnalises= EXCLUDED.champs_personnalises
          `, [
            `fis_${exId}`, exId,
            orNull(fis.numeroTVA), orNull(fis.regimeFiscal), orNull(fis.typeImpot),
            orNull(fis.categorieRevenu), orNull(fis.regimeTVA), orNull(fis.jourDepotTVA),
            orNull(fis.centreImpots), orNull(fis.commentaireFiscal), orNull(fis.observationsFiscal),
            JSON.stringify({}),
          ]);

          // 7. ASSOCIÉS (depuis associesTable ou associes inline)
          const associesRaw =
            (socJson.associesTable && socJson.associesTable[exId])
            || (jur.associes)
            || [];

          for (const aJson of associesRaw) {
            if (!aJson || !aJson.codeInterne) continue;
            const associeId = aJson.associeId || `asc_${exId}_${aJson.codeInterne.slice(0, 16)}`;
            associeIdByCode.set(`${exId}::${aJson.codeInterne}`, associeId);

            await query(client, `
              INSERT INTO associe
                (associe_id, exercice_id, code_interne, titre, nom, prenom, email, telephone,
                 date_naissance, lieu_naissance, nationalite,
                 type_piece_identite, numero_piece_identite, expiration_piece_identite,
                 regime_matrimonial, conjoint_nom, conjoint_prenom,
                 adresse, code_postal, ville,
                 date_entree, date_sortie, etat_civil,
                 nombre_parts, montant_parts, pourcentage_capital,
                 pourcentage_droits_vote, valeur_totale_parts,
                 type_associe, societe_denomination, societe_forme, societe_siren, societe_siret,
                 societe_adresse, societe_code_postal, societe_ville,
                 representant_nom, representant_prenom, representant_fonction,
                 associe_liens, associe_lie, renseigner_id_conjoint)
              VALUES (
                $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,
                $11,$12,$13,$14,$15,$16,$17,$18,$19,$20,
                $21,$22,$23,$24,$25,$26,$27,$28,$29,$30,
                $31,$32,$33,$34,$35,$36,$37,$38,$39,$40,
                $41,$42
              )
              ON CONFLICT (associe_id) DO UPDATE SET
                nom                 = EXCLUDED.nom,
                prenom              = EXCLUDED.prenom,
                email               = EXCLUDED.email,
                nombre_parts        = EXCLUDED.nombre_parts,
                pourcentage_capital = EXCLUDED.pourcentage_capital
            `, [
              associeId, exId, aJson.codeInterne,
              orNull(aJson.titre), orNull(aJson.nom), orNull(aJson.prenom),
              orNull(aJson.email), orNull(aJson.telephone),
              orDate(aJson.dateNaissance), orNull(aJson.lieuNaissance), orNull(aJson.nationalite),
              orNull(aJson.typePieceIdentite), orNull(aJson.numeroPieceIdentite), orDate(aJson.expirationPieceIdentite),
              orNull(aJson.regimeMatrimonial), orNull(aJson.conjointNom), orNull(aJson.conjointPrenom),
              orNull(aJson.adresse), orNull(aJson.codePostal), orNull(aJson.ville),
              orDate(aJson.dateEntree), orDate(aJson.dateSortie), orNull(aJson.etatCivil),
              orInt(aJson.nombreParts), orNumeric(aJson.montantParts),
              orNumeric(aJson.pourcentageCapital), orNumeric(aJson.pourcentageDroitsVote), orNumeric(aJson.valeurTotaleParts),
              orNull(aJson.typeAssocie) || 'physique',
              orNull(aJson.societeDenomination), orNull(aJson.societeForme),
              orNull(aJson.societeSIREN), orNull(aJson.societeSIRET),
              orNull(aJson.societeAdresse), orNull(aJson.societeCodePostal), orNull(aJson.societeVille),
              orNull(aJson.representantNom), orNull(aJson.representantPrenom), orNull(aJson.representantFonction),
              JSON.stringify(Array.isArray(aJson.associeLiens) ? aJson.associeLiens : []),
              aJson.associeLie === true,
              aJson.renseignerIdConjoint !== false,
            ]);
          }

          // 8. VÉHICULES
          const vehiculesRaw =
            (socJson.vehiculesTable && socJson.vehiculesTable[exId])
            || (jur.vehicules)
            || [];

          for (const vJson of vehiculesRaw) {
            if (!vJson || !vJson.codeInterne) continue;
            const vehiculeId = vJson.vehiculeId || `veh_${exId}_${vJson.codeInterne.slice(0, 16)}`;
            const estDirigeant = vJson.proprietaireAssocieCodeInterne == null;
            const proprietaireAssocieId = estDirigeant
              ? null
              : (associeIdByCode.get(`${exId}::${vJson.proprietaireAssocieCodeInterne}`) || null);

            await query(client, `
              INSERT INTO vehicule
                (vehicule_id, exercice_id, code_interne, proprietaire_associe_id,
                 est_proprietaire_dirigeant, immatriculation, marque, modele,
                 type_vehicule, energie_vehicule, date_achat_vehicule, kilometrage_vehicule,
                 proprietaire_vehicule, usage_pro_pourcent, puissance_fiscale_cv,
                 date_debut_remboursement_frais_km)
              VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
              ON CONFLICT (vehicule_id) DO UPDATE SET
                immatriculation              = EXCLUDED.immatriculation,
                marque                       = EXCLUDED.marque,
                modele                       = EXCLUDED.modele,
                est_proprietaire_dirigeant   = EXCLUDED.est_proprietaire_dirigeant,
                proprietaire_associe_id      = EXCLUDED.proprietaire_associe_id
            `, [
              vehiculeId, exId, vJson.codeInterne,
              proprietaireAssocieId,
              estDirigeant,
              orNull(vJson.immatriculation), orNull(vJson.marque), orNull(vJson.modele),
              orNull(vJson.typeVehicule), orNull(vJson.energieVehicule),
              orDate(vJson.dateAchatVehicule), orInt(vJson.kilometrageVehicule),
              orNull(vJson.proprietaireVehicule), orInt(vJson.usageProPourcent),
              orInt(vJson.puissanceFiscaleCV),
              orDate(vJson.dateDebutRemboursementFraisKm),
            ]);
          }

          // 9. ÉTABLISSEMENTS
          const etablissementsRaw =
            (socJson.etablissementsTable && socJson.etablissementsTable[exId])
            || (jur.etablissementsSecondaires)
            || [];

          for (const etJson of etablissementsRaw) {
            if (!etJson) continue;
            const etId = etJson.etablissementId || `etb_${exId}_${(etJson.codeInterne || etJson.denomination || '').slice(0, 16)}`;
            const etCode = etJson.codeInterne || etId;

            await query(client, `
              INSERT INTO etablissement
                (etablissement_id, code_interne, exercice_id,
                 denomination, siret, adresse, code_postal, ville, activite, nombre_salaries)
              VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
              ON CONFLICT (etablissement_id) DO UPDATE SET
                denomination   = EXCLUDED.denomination,
                siret          = EXCLUDED.siret,
                adresse        = EXCLUDED.adresse,
                nombre_salaries= EXCLUDED.nombre_salaries
            `, [
              etId, etCode, exId,
              orNull(etJson.denomination), orNull(etJson.siret),
              orNull(etJson.adresse), orNull(etJson.codePostal), orNull(etJson.ville),
              orNull(etJson.activite), orInt(etJson.nombreSalaries),
            ]);
          }

          // 10. PARTICIPATIONS
          const participationsRaw =
            (socJson.participationsTable && socJson.participationsTable[exId])
            || (jur.participations)
            || [];

          for (const pJson of participationsRaw) {
            if (!pJson) continue;
            const partId = pJson.participationId || `part_${exId}_${Math.random().toString(36).slice(2, 10)}`;
            const societeMere = orNull(pJson.societeMere) || socJson.raisonSociale || 'MERE';
            const societeFille = orNull(pJson.societeFille) || orNull(pJson.societe) || 'FILLE';
            const dateDebut = orDate(pJson.dateDebut) || '1900-01-01';

            await query(client, `
              INSERT INTO participation
                (participation_id, exercice_id, societe_mere, societe_fille, date_debut,
                 societe, forme, siren, siret, pourcentage_capital, pourcentage_vote, role)
              VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
              ON CONFLICT (participation_id) DO UPDATE SET
                pourcentage_capital = EXCLUDED.pourcentage_capital,
                pourcentage_vote    = EXCLUDED.pourcentage_vote
            `, [
              partId, exId, societeMere, societeFille, dateDebut,
              orNull(pJson.societe), orNull(pJson.forme),
              orNull(pJson.siren), orNull(pJson.siret),
              orNumeric(pJson.pourcentageCapital), orNumeric(pJson.pourcentageVote || pJson.pourcentageDroitsVote),
              orNull(pJson.role),
            ]);
          }

          // 11. DOCUMENTS (liés à JURIDIQUE)
          const documentsRaw =
            (socJson.documentsTable && socJson.documentsTable[exId])
            || (jur.documents)
            || [];

          for (const dJson of documentsRaw) {
            if (!dJson || !dJson.codeInterne) continue;
            const docId = dJson.documentId || `doc_${exId}_${dJson.codeInterne.slice(0, 16)}`;

            await query(client, `
              INSERT INTO document
                (document_id, code_interne, entite_type, entite_id,
                 juridique_id, associe_id, client_id,
                 nom, type_doc, date, file_name, file_size, url)
              VALUES ($1,$2,'JURIDIQUE',$3,$3,NULL,NULL,$4,$5,$6,$7,$8,$9)
              ON CONFLICT (document_id) DO UPDATE SET
                nom      = EXCLUDED.nom,
                type_doc = EXCLUDED.type_doc,
                date     = EXCLUDED.date
            `, [
              docId, dJson.codeInterne,
              juridiquePK,
              orNull(dJson.nom), orNull(dJson.type),
              orDate(dJson.date),
              orNull(dJson.fileName), orInt(dJson.fileSize), orNull(dJson.url),
            ]);
          }

          // Documents liés aux ASSOCIÉS
          for (const aJson of associesRaw) {
            if (!aJson || !aJson.codeInterne) continue;
            const associeId = associeIdByCode.get(`${exId}::${aJson.codeInterne}`);
            if (!associeId) continue;
            for (const dJson of (aJson.documents || [])) {
              if (!dJson || !dJson.codeInterne) continue;
              const docId = dJson.documentId || `doc_asc_${associeId}_${dJson.codeInterne.slice(0, 12)}`;
              await query(client, `
                INSERT INTO document
                  (document_id, code_interne, entite_type, entite_id,
                   juridique_id, associe_id, client_id,
                   nom, type_doc, date, file_name, file_size, url)
                VALUES ($1,$2,'ASSOCIE',$3,NULL,$3,NULL,$4,$5,$6,$7,$8,$9)
                ON CONFLICT (document_id) DO UPDATE SET
                  nom      = EXCLUDED.nom,
                  type_doc = EXCLUDED.type_doc
              `, [
                docId, dJson.codeInterne, associeId,
                orNull(dJson.nom), orNull(dJson.type), orDate(dJson.date),
                orNull(dJson.fileName), orInt(dJson.fileSize), orNull(dJson.url),
              ]);
            }
          }

          // 12. TRAJETS
          const trajetsBrut = socJson.trajetsTable && socJson.trajetsTable[exId];
          const trajetsRaw = trajetsBrut
            ? (Array.isArray(trajetsBrut.trajets) ? trajetsBrut.trajets : [])
            : (Array.isArray(jur.trajets) ? jur.trajets : []);

          for (const tJson of trajetsRaw) {
            if (!tJson) continue;
            const trajetId = tJson.trajetId || `traj_${exId}_${Math.random().toString(36).slice(2, 10)}`;
            const trajetDate = orDate(tJson.date);
            if (!trajetDate) continue; // date NOT NULL en SQL

            await query(client, `
              INSERT INTO trajet
                (trajet_id, exercice_id, date, heure, adresse_depart, adresse_arrivee,
                 distance_km, type_deplacement, peage, parking, note, ref_type, ref_index)
              VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
              ON CONFLICT (trajet_id) DO UPDATE SET
                date         = EXCLUDED.date,
                distance_km  = EXCLUDED.distance_km
            `, [
              trajetId, exId, trajetDate,
              orNull(tJson.heure), orNull(tJson.adresseDepart), orNull(tJson.adresseArrivee),
              orNumeric(tJson.distanceKm), orNull(tJson.type || tJson.typeDeplacement),
              orNumeric(tJson.peage), orNumeric(tJson.parking), orNull(tJson.note),
              orNull(tJson.refType), tJson.refIndex != null ? orInt(tJson.refIndex) : null,
            ]);
          }
        } // fin boucle exercices

        // 13. CLIENTS (au niveau société)
        const clientsRaw = Array.isArray(socJson.clients) ? socJson.clients : [];
        for (const cJson of clientsRaw) {
          if (!cJson || !cJson.codeInterne) continue;
          const clientId = cJson.id || `cli_${societeId}_${cJson.codeInterne.slice(0, 16)}`;

          await query(client, `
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
            clientId, societeId, cJson.codeInterne,
            orNull(cJson.nom), orNull(cJson.type),
            orNull(cJson.denomination), orNull(cJson.forme),
            orNull(cJson.siren), orNull(cJson.siret), orNull(cJson.rcs),
            orNull(cJson.contact), orNull(cJson.email), orNull(cJson.telephone),
            orNull(cJson.adresse), orNull(cJson.codePostal), orNull(cJson.ville),
            orNull(cJson.tva), orNumeric(cJson.remise), orNull(cJson.notes),
          ]);

          // Documents liés aux clients
          for (const dJson of (cJson.documents || [])) {
            if (!dJson || !dJson.codeInterne) continue;
            const docId = dJson.documentId || `doc_cli_${clientId}_${dJson.codeInterne.slice(0, 12)}`;
            await query(client, `
              INSERT INTO document
                (document_id, code_interne, entite_type, entite_id,
                 juridique_id, associe_id, client_id,
                 nom, type_doc, date, file_name, file_size, url)
              VALUES ($1,$2,'CLIENT',$3,NULL,NULL,$3,$4,$5,$6,$7,$8,$9)
              ON CONFLICT (document_id) DO UPDATE SET
                nom = EXCLUDED.nom
            `, [
              docId, dJson.codeInterne, clientId,
              orNull(dJson.nom), orNull(dJson.type), orDate(dJson.date),
              orNull(dJson.fileName), orInt(dJson.fileSize), orNull(dJson.url),
            ]);
          }
        }

        // Mise à jour exercice_actif_id (FK déférée)
        if (socJson.exerciceActifId) {
          await query(client, `
            UPDATE societe SET exercice_actif_id = $1 WHERE id = $2
          `, [socJson.exerciceActifId, societeId]);
        }
      } // fin boucle societes

      // 4. ADMIN_SOCIETE
      const droits = Array.isArray(adminJson.droitsAccesSociete) ? adminJson.droitsAccesSociete : [];
      for (const droit of droits) {
        if (!droit || !droit.societeCodeInterne) continue;
        const sidFromCode = societeIdByCode.get(droit.societeCodeInterne);
        if (!sidFromCode) continue;
        const asId = `as_${adminId}_${droit.societeCodeInterne.slice(0, 20)}`;
        await query(client, `
          INSERT INTO admin_societe
            (id, administrateur_id, societe_id, type_acces, date_attribution, attribue_par_id)
          VALUES ($1,$2,$3,$4,$5,$6)
          ON CONFLICT (administrateur_id, societe_id) DO UPDATE SET
            type_acces = EXCLUDED.type_acces
        `, [
          asId, adminId, sidFromCode,
          orNull(droit.typeAcces) || 'proprietaire',
          orNull(droit.dateAttribution) || new Date().toISOString(),
          orNull(droit.attribuePar),
        ]);
      }

      // Mise à jour societe_courante_id sur administrateur
      if (adminJson.societeCouranteCodeInterne) {
        const socIdCourant = societeIdByCode.get(adminJson.societeCouranteCodeInterne);
        if (socIdCourant) {
          await query(client, `
            UPDATE administrateur SET societe_courante_id = $1 WHERE id = $2
          `, [socIdCourant, adminId]);
        }
      }
    } // fin boucle admins

    if (!DRY_RUN) {
      await client.query('COMMIT');
      console.log(`\n✅ Migration terminée. ${_queryCount} requêtes exécutées.`);
    } else {
      console.log(`\n[DRY_RUN] Simulation terminée. ${_queryCount} requêtes auraient été exécutées.`);
    }

  } catch (err) {
    if (!DRY_RUN) {
      try { await client.query('ROLLBACK'); } catch (_) {}
    }
    console.error('\n❌ Erreur migration :', err.message);
    console.error(err.stack);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

migrate();
