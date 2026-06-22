/**
 * Modèles Excel + import simplifié (sociétés → societesEnAttente, associés → associesEnAttente).
 * Aligné sur excel-import-manager.js (sans dataManager obligatoire).
 */
import { getAdministrateurRecord } from './adminAccountsHub.js';
import { mutateAdministrateurHub } from './importsEnAttenteHub.js';
import { mutateExerciceJuridiqueHub } from './storageKeys.js';
import {
  readExerciceComptabiliteHub,
  persistExerciceComptabiliteHub,
} from './storage/storageHubComptabilite.js';
import { newId, round2, JOURNAL_CODES_DEFAULT } from './comptabilite/comptabiliteTypes.js';
import { libelleComptePcg, numeroCompteCanonique } from './comptabilite/pcgDefaults.js';
import {
  ajouterSaisieEcritureBrouillard,
  regularizeComptaEcrituresLibelles,
  viderToutesLesEcritures,
} from './comptabilite/comptabiliteEngine.js';

const COMPLET_SHEET_NAMES = {
  associes: 'Associés',
  etablissements: 'Établissements',
  filiales: 'Filiales_Participations',
  utilisateurs: 'Utilisateurs',
};

export const IMPORT_SCHEMAS = {
  societes: {
    fields: ['raisonSociale', 'siret', 'dateDebut', 'dateFin'],
    defaultLabels: {
      raisonSociale: 'Raison sociale',
      siret: 'SIRET',
      dateDebut: 'Date début (exercice)',
      dateFin: 'Date fin (exercice)',
    },
    defaultValues: {
      raisonSociale: 'Société Exemple',
      siret: '12345678901234',
      dateDebut: '01/01/2026',
      dateFin: '31/12/2026',
    },
  },
  etablissements: {
    fields: ['denomination', 'siret', 'adresse', 'codePostal', 'ville', 'telephone', 'email', 'activite', 'nombreSalaries'],
    defaultLabels: {
      denomination: 'Denomination',
      siret: 'SIRET',
      adresse: 'Adresse',
      codePostal: 'Code postal',
      ville: 'Ville',
      telephone: 'Telephone',
      email: 'Email',
      activite: 'Activite Principale',
      nombreSalaries: 'Nombre de Salaries',
    },
    defaultValues: {
      denomination: 'Exemple SARL',
      siret: '12345678901234',
      adresse: '1 Rue Exemple',
      codePostal: '75001',
      ville: 'Paris',
      telephone: '0123456789',
      email: 'contact@exemple.fr',
      activite: 'Activité principale',
      nombreSalaries: 5,
    },
  },
  filiales: {
    fields: ['societe', 'forme', 'siren', 'siret', 'pourcentageCapital', 'pourcentageVote', 'role'],
    defaultLabels: {
      societe: 'Société/Dénomination',
      forme: 'Forme juridique',
      siren: 'SIREN',
      siret: 'SIRET',
      pourcentageCapital: '% Capital',
      pourcentageVote: '% Droits de vote',
      role: 'Rôle',
    },
    defaultValues: {
      societe: 'Société Exemple',
      forme: 'SARL',
      siren: '123456789',
      siret: '12345678901234',
      pourcentageCapital: 50,
      pourcentageVote: 50,
      role: 'Associé',
    },
  },
  utilisateurs: {
    fields: ['nom', 'prenom', 'email', 'telephone', 'role', 'actif', 'titre', 'adresse', 'codePostal', 'ville'],
    defaultLabels: {
      titre: 'Titre',
      nom: 'Nom',
      prenom: 'Prenom',
      email: 'Email',
      telephone: 'Telephone',
      role: 'Rôle',
      actif: 'Actif',
      adresse: 'Adresse',
      codePostal: 'Code postal',
      ville: 'Ville',
    },
    defaultValues: {
      titre: 'M.',
      nom: 'Dupont',
      prenom: 'Jean',
      email: 'jean.dupont@example.com',
      telephone: '0123456789',
      role: '',
      actif: true,
      adresse: '123 Rue Exemple',
      codePostal: '75001',
      ville: 'Paris',
    },
  },
  associes: {
    fields: [
      'titre',
      'nom',
      'prenom',
      'email',
      'telephone',
      'nombreParts',
      'montantParts',
      'adresse',
      'codePostal',
      'ville',
      'dateNaissance',
      'lieuNaissance',
    ],
    defaultLabels: {
      titre: 'Titre',
      nom: 'Nom',
      prenom: 'Prenom',
      email: 'Email',
      telephone: 'Telephone',
      nombreParts: 'Nombre de parts',
      montantParts: 'Montant des parts',
      adresse: 'Adresse',
      codePostal: 'Code postal',
      ville: 'Ville',
      dateNaissance: 'Date de naissance',
      lieuNaissance: 'Lieu de naissance',
    },
    defaultValues: {
      titre: 'M.',
      nom: 'Martin',
      prenom: 'Paul',
      email: 'paul.martin@example.com',
      telephone: '',
      nombreParts: 0,
      montantParts: 0,
      adresse: '',
      codePostal: '',
      ville: '',
      dateNaissance: '01/01/1980',
      lieuNaissance: 'Paris',
    },
  },
  journalCompta: {
    fields: [
      'date',
      'journalCode',
      'piece',
      'numeroFacture',
      'libelleEcriture',
      'compteNumero',
      'libelleLigne',
      'debit',
      'credit',
    ],
    defaultLabels: {
      date: 'Date',
      journalCode: 'Journal',
      piece: 'Pièce',
      numeroFacture: 'N° facture',
      libelleEcriture: 'Libellé écriture',
      compteNumero: 'Compte',
      libelleLigne: 'Libellé ligne',
      debit: 'Débit',
      credit: 'Crédit',
    },
    sampleRows: [
      ['15/03/2026', 'ACH', 'ACH-0001', 'FA-2026-001', 'Facture fournitures bureau', '606400', 'Fournitures de bureau', 100, 0],
      ['15/03/2026', 'ACH', 'ACH-0001', 'FA-2026-001', 'Facture fournitures bureau', '445660', 'TVA déductible 20 %', 20, 0],
      ['15/03/2026', 'ACH', 'ACH-0001', 'FA-2026-001', 'Facture fournitures bureau', '401000', 'Fournisseur ACME', 0, 120],
      ['20/03/2026', 'BQ', 'VIR-001', '', 'Règlement fournisseur', '401000', 'Fournisseur ACME', 120, 0],
      ['20/03/2026', 'BQ', 'VIR-001', '', 'Règlement fournisseur', '512000', 'Banque', 0, 120],
    ],
  },
};

function schemaAoA(type) {
  const sch = IMPORT_SCHEMAS[type];
  if (!sch) return null;
  const headers = sch.fields.map((f) => sch.defaultLabels[f] || f);
  if (Array.isArray(sch.sampleRows) && sch.sampleRows.length) {
    return [headers, ...sch.sampleRows];
  }
  const sample = sch.fields.map((f) => sch.defaultValues?.[f] ?? '');
  return [headers, sample];
}

export async function downloadExcelTemplate(type) {
  const XLSX = await import('xlsx');
  const workbook = XLSX.utils.book_new();
  if (type === 'complet') {
    const types = ['associes', 'etablissements', 'filiales', 'utilisateurs'];
    for (const t of types) {
      const aoa = schemaAoA(t);
      if (!aoa) continue;
      const ws = XLSX.utils.aoa_to_sheet([aoa[0], ...[aoa[1]]]);
      ws['!cols'] = aoa[0].map(() => ({ wch: 22 }));
      XLSX.utils.book_append_sheet(workbook, ws, COMPLET_SHEET_NAMES[t] || t);
    }
    XLSX.writeFile(workbook, `Modele_Complet_Tous_Champs_${new Date().toISOString().slice(0, 10)}.xlsx`);
    return;
  }
  const aoa = schemaAoA(type);
  if (!aoa) throw new Error('Type inconnu');
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = aoa[0].map(() => ({ wch: 22 }));
  const labels = {
    societes: 'Sociétés',
    etablissements: 'Établissements',
    filiales: 'Filiales_Participations',
    associes: 'Associés',
    utilisateurs: 'Utilisateurs',
    journalCompta: 'Journal_Comptabilite',
  };
  XLSX.utils.book_append_sheet(workbook, ws, labels[type] || 'Données');
  const filePrefix =
    type === 'journalCompta' ? 'Modele_Journal_Comptabilite' : `Modele_${type}`;
  XLSX.writeFile(workbook, `${filePrefix}_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export async function readExcelFirstSheetAoA(file) {
  const XLSX = await import('xlsx');
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const sheetName = wb.SheetNames[0];
  const ws = wb.Sheets[sheetName];
  const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
  return { sheetName, aoa };
}

export function parseExcelDateToYYYYMMDD(v) {
  if (v === undefined || v === null || v === '') return '';
  if (typeof v === 'number' && Number.isFinite(v)) {
    const ms = (v - 25569) * 86400 * 1000;
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return '';
    return d.toISOString().split('T')[0];
  }
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return '';
    return v.toISOString().split('T')[0];
  }
  if (typeof v === 'string') {
    const s = v.trim();
    const mISO = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (mISO) {
      const candidate = `${mISO[1]}-${mISO[2]}-${mISO[3]}`;
      const testDate = new Date(`${candidate}T00:00:00Z`);
      if (!Number.isNaN(testDate.getTime())) return candidate;
      return '';
    }
    const mStrict = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (!mStrict) return '';
    const dd = mStrict[1];
    const mm = mStrict[2];
    const yyyy = mStrict[3];
    const candidate = `${yyyy}-${mm}-${dd}`;
    const testDate = new Date(`${candidate}T00:00:00Z`);
    if (Number.isNaN(testDate.getTime())) return '';
    return candidate;
  }
  return '';
}

function isDateFieldName(fieldName) {
  const s = String(fieldName || '').toLowerCase();
  return s.includes('date') || s.includes('expiration');
}

function mapRowToObject(headers, row, type) {
  const sch = IMPORT_SCHEMAS[type];
  if (!sch) return null;
  const labelToField = {};
  sch.fields.forEach((f) => {
    const lbl = String(sch.defaultLabels[f] || '').trim();
    labelToField[lbl] = f;
    labelToField[lbl.toLowerCase()] = f;
  });
  const obj = {};
  headers.forEach((h, i) => {
    const key = String(h || '').trim();
    if (!key) return;
    const field = labelToField[key] || labelToField[key.toLowerCase()];
    if (!field) return;
    let val = row[i];
    if (val === undefined || val === null || val === '') return;
    if (isDateFieldName(field)) {
      obj[field] = parseExcelDateToYYYYMMDD(val);
      return;
    }
    if (field === 'actif') {
      const s = String(val).toLowerCase();
      obj[field] = s === 'true' || s === 'oui' || s === '1' || s === 'yes';
      return;
    }
    if (
      field.includes('Pourcent') ||
      field.includes('pourcentage') ||
      field === 'nombreSalaries' ||
      field.includes('Parts') ||
      field.includes('montant')
    ) {
      const n = parseFloat(String(val).replace(',', '.'), 10);
      obj[field] = Number.isFinite(n) ? n : 0;
      return;
    }
    obj[field] = typeof val === 'string' ? val.trim() : val;
  });
  return obj;
}

function normDigits14(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.length < 14) d = d.padStart(14, '0');
  if (d.length > 14) d = d.slice(-14);
  return d;
}

function normalizeForCompare(str) {
  try {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase();
  } catch {
    return String(str || '')
      .trim()
      .toLowerCase();
  }
}

function societeTodayYMD() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function societeEnAttenteEquals(a, b) {
  if (!a || !b) return false;
  const norm = (x) => String(x ?? '').trim().toLowerCase();
  return (
    normDigits14(a.siret) === normDigits14(b.siret) &&
    norm(a.raisonSociale) === norm(b.raisonSociale) &&
    norm(a.dateDebut) === norm(b.dateDebut) &&
    norm(a.dateFin) === norm(b.dateFin)
  );
}

/**
 * @returns {{ added: number, updated: number, duplicatesSkipped: number }}
 */
export function importSocietesExcelHub(userId, headers, rows) {
  const actor = getAdministrateurRecord(userId);
  if (!actor) throw new Error('Administrateur introuvable');
  if (actor.createdBy) throw new Error('Import sociétés indisponible pour ce compte');

  const EXAMPLE_NAME = 'societe exemple';
  const EXAMPLE_SIRET = '12345678901234';

  const dataRows = rows.filter((row) => row && row.length && row.some((c) => c !== undefined && c !== null && String(c).trim() !== ''));

  const confirmed = Array.isArray(actor.societes) ? actor.societes : [];
  const existingBySiret = new Map();
  confirmed.forEach((s) => {
    if (!s) return;
    const k = normDigits14(s.siret);
    if (k) existingBySiret.set(k, true);
  });

  let added = 0;
  let updated = 0;
  let duplicatesSkipped = 0;
  const fileSeen = new Set();

  const r = mutateAdministrateurHub(userId, (adm) => {
    const pendingBySiret = new Map();
    (Array.isArray(adm.societesEnAttente) ? adm.societesEnAttente : []).forEach((p) => {
      if (!p) return;
      const k = normDigits14(p.siret);
      if (k) {
        pendingBySiret.set(k, {
          raisonSociale: p.raisonSociale || '',
          siret: k,
          dateDebut: p.dateDebut || '',
          dateFin: p.dateFin || '',
          dateImport: p.dateImport || '',
        });
      }
    });

    dataRows.forEach((row) => {
      const socData = mapRowToObject(headers, row, 'societes');
      if (!socData) return;
      const raisonSociale = String(socData.raisonSociale || '').trim().toUpperCase();
      const siret14 = normDigits14(socData.siret);
      if (!raisonSociale || !siret14) return;
      const raisonNorm = normalizeForCompare(raisonSociale);
      if (raisonNorm === EXAMPLE_NAME || siret14 === EXAMPLE_SIRET) return;

      const pendingObj = {
        raisonSociale,
        siret: siret14,
        dateDebut: parseExcelDateToYYYYMMDD(socData.dateDebut) || String(socData.dateDebut || '').trim(),
        dateFin: parseExcelDateToYYYYMMDD(socData.dateFin) || String(socData.dateFin || '').trim(),
        dateImport: societeTodayYMD(),
      };

      if (fileSeen.has(siret14)) {
        duplicatesSkipped += 1;
        return;
      }
      if (existingBySiret.has(siret14)) {
        duplicatesSkipped += 1;
        return;
      }
      if (pendingBySiret.has(siret14)) {
        const prev = pendingBySiret.get(siret14);
        if (societeEnAttenteEquals(prev, pendingObj)) {
          duplicatesSkipped += 1;
          return;
        }
        pendingBySiret.set(siret14, {
          ...pendingObj,
          dateImport: prev.dateImport || pendingObj.dateImport,
        });
        updated += 1;
        fileSeen.add(siret14);
        return;
      }
      fileSeen.add(siret14);
      pendingBySiret.set(siret14, pendingObj);
      added += 1;
    });

    adm.societesEnAttente = Array.from(pendingBySiret.values());
  });

  if (!r.success) throw new Error(r.error || 'Sauvegarde impossible');
  return { added, updated, duplicatesSkipped };
}

function buildAssocieDuplicateKey(a) {
  const norm = (v) => String(v ?? '').toLowerCase().trim().replace(/\s+/g, ' ');
  const dateNorm = (v) => {
    if (v == null || v === '') return '';
    const s = String(v).trim();
    const n = Number(s);
    if (!Number.isNaN(n) && n > 0 && n < 1000000) {
      const d = new Date((n - 25569) * 86400 * 1000);
      if (!Number.isNaN(d.getTime())) {
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      }
    }
    const d = new Date(v);
    if (!Number.isNaN(d.getTime())) {
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
    return norm(s);
  };
  const nom = norm(a.nom);
  const prenom = norm(a.prenom);
  const dateNaissance = dateNorm(a.dateNaissance);
  const lieuNaissance = norm(a.lieuNaissance);
  const adresse = norm(a.adresse);
  const codePostal = norm(a.codePostal);
  const ville = norm(a.ville);
  const adresseComplete = [adresse, codePostal, ville].filter(Boolean).join(' ');
  return [nom, prenom, dateNaissance, lieuNaissance, adresseComplete].join('|');
}

export function importAssociesExcelHub(userId, societeCode, exerciceId, headers, rows) {
  const dataRows = rows.filter((row) => row && row.length && (row[0] || row[1] || row[2]));

  let added = 0;
  let updated = 0;
  let duplicatesSkipped = 0;

  const r = mutateExerciceJuridiqueHub(userId, societeCode, exerciceId, (jur) => {
    const existingAssocies = Array.isArray(jur.associes) ? jur.associes : [];
    const existingMap = new Map();
    existingAssocies.forEach((a) => {
      const raw = a && typeof a === 'object' ? { ...a } : {};
      const k = buildAssocieDuplicateKey(raw);
      if (k !== '||||') existingMap.set(k, true);
    });

    const enAttenteMap = new Map();
    (Array.isArray(jur.associesEnAttente) ? jur.associesEnAttente : []).forEach((a) => {
      const raw = a && typeof a === 'object' ? a : {};
      const k = buildAssocieDuplicateKey(raw);
      if (k !== '||||') enAttenteMap.set(k, raw);
    });

    dataRows.forEach((row, index) => {
      const associeData = mapRowToObject(headers, row, 'associes');
      if (!associeData) return;
      const nom = associeData.nom || '';
      const prenom = associeData.prenom || '';
      if (!nom && !prenom) return;

      const duplicateKey = buildAssocieDuplicateKey(associeData);
      if (duplicateKey === '||||') return;
      if (existingMap.has(duplicateKey)) {
        duplicatesSkipped += 1;
        return;
      }

      const associePlain = {
        titre: associeData.titre || '',
        nom,
        prenom,
        email: associeData.email || '',
        telephone: associeData.telephone || '',
        nombreParts: associeData.nombreParts || 0,
        montantParts: associeData.montantParts || 0,
        adresse: associeData.adresse || '',
        codePostal: associeData.codePostal || '',
        ville: associeData.ville || '',
        dateEntree: associeData.dateEntree || '',
        dateSortie: associeData.dateSortie || '',
        etatCivil: associeData.etatCivil || '',
        utiliseVehicule: associeData.utiliseVehicule || '',
        typeVehicule: associeData.typeVehicule || '',
        marqueVehicule: associeData.marqueVehicule || '',
        modeleVehicule: associeData.modeleVehicule || '',
        immatriculationVehicule: associeData.immatriculationVehicule || '',
        energieVehicule: associeData.energieVehicule || '',
        dateAchatVehicule: associeData.dateAchatVehicule || '',
        kilometrageVehicule: associeData.kilometrageVehicule || 0,
        proprietaireVehicule: associeData.proprietaireVehicule || '',
        usageProPourcent: associeData.usageProPourcent || 0,
        puissanceFiscaleCV: associeData.puissanceFiscaleCV || 0,
        dateNaissance: parseExcelDateToYYYYMMDD(associeData.dateNaissance) || String(associeData.dateNaissance || '').trim(),
        lieuNaissance: associeData.lieuNaissance || '',
        nationalite: associeData.nationalite || '',
        typePieceIdentite: associeData.typePieceIdentite || '',
        numeroPieceIdentite: associeData.numeroPieceIdentite || '',
        expirationPieceIdentite: associeData.expirationPieceIdentite || '',
        regimeMatrimonial: associeData.regimeMatrimonial || '',
        conjointNom: associeData.conjointNom || '',
        conjointPrenom: associeData.conjointPrenom || '',
        pourcentageCapital: associeData.pourcentageCapital || 0,
        pourcentageDroitsVote: associeData.pourcentageDroitsVote || 0,
        valeurTotaleParts: associeData.valeurTotaleParts || 0,
      };
      associePlain.id = associePlain.id || `associe_enattente_${Date.now()}_${index}`;

      const prev = enAttenteMap.get(duplicateKey);
      if (prev) {
        Object.assign(prev, associePlain);
        updated += 1;
        return;
      }
      enAttenteMap.set(duplicateKey, associePlain);
      added += 1;
    });

    jur.associesEnAttente = Array.from(enAttenteMap.values());
    jur.nombreAssociesEnAttente = jur.associesEnAttente.length;
  });

  if (!r.success) throw new Error(r.error || 'Sauvegarde impossible');
  return { added, updated, duplicatesSkipped };
}

function parseExcelAmount(v) {
  if (v === undefined || v === null || v === '') return 0;
  if (typeof v === 'number' && Number.isFinite(v)) return round2(v);
  const s = String(v).trim().replace(/\s/g, '').replace(',', '.');
  const n = parseFloat(s, 10);
  return Number.isFinite(n) ? round2(n) : 0;
}

/** Colonnes A→H (ancien modèle) ou A→I (pièce et N° facture distincts). */
const JOURNAL_COMPTA_COL_LEGACY = {
  DATE: 0,
  JOURNAL: 1,
  PIECE: 2,
  LIBELLE_ECRITURE: 3,
  COMPTE: 4,
  LIBELLE_LIGNE: 5,
  DEBIT: 6,
  CREDIT: 7,
};

const JOURNAL_COMPTA_COL_EXT = {
  DATE: 0,
  JOURNAL: 1,
  PIECE: 2,
  NUMERO_FACTURE: 3,
  LIBELLE_ECRITURE: 4,
  COMPTE: 5,
  LIBELLE_LIGNE: 6,
  DEBIT: 7,
  CREDIT: 8,
};

function journalComptaCell(row, idx) {
  if (!row || idx < 0) return '';
  const v = row[idx];
  return v === undefined || v === null ? '' : v;
}

function normHeaderToken(v) {
  return String(v ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/** Détecte une ligne d’en-têtes (modèle ou export) pour l’ignorer. */
function isJournalComptaHeaderRow(row, layout = 'legacy') {
  const COL = layout === 'extended' ? JOURNAL_COMPTA_COL_EXT : JOURNAL_COMPTA_COL_LEGACY;
  const c0 = normHeaderToken(journalComptaCell(row, COL.DATE));
  const c1 = normHeaderToken(journalComptaCell(row, COL.JOURNAL));
  const cCompte = normHeaderToken(journalComptaCell(row, COL.COMPTE));
  if (c0 === 'date' && (c1 === 'journal' || c1 === 'jnl')) return true;
  if (c0 === 'date' && cCompte === 'compte') return true;
  if (c0.includes('date') && c1.includes('journal') && !parseExcelDateToYYYYMMDD(journalComptaCell(row, 0))) {
    return true;
  }
  return false;
}

function detectJournalComptaColLayout(aoa) {
  const rows = Array.isArray(aoa) ? aoa : [];
  for (let i = 0; i < Math.min(10, rows.length); i += 1) {
    const row = rows[i];
    if (!row?.length) continue;
    if (!isJournalComptaHeaderRow(row, 'legacy') && !isJournalComptaHeaderRow(row, 'extended')) continue;
    const d = normHeaderToken(journalComptaCell(row, 3));
    const e = normHeaderToken(journalComptaCell(row, 4));
    if (
      (d.includes('facture') || d === 'n facture' || d === 'no facture') &&
      !d.includes('libelle') &&
      !d.includes('libell')
    ) {
      return 'extended';
    }
    if (d.includes('libelle') || d.includes('ecriture')) return 'legacy';
    if (e.includes('libelle') || e.includes('ecriture')) return 'extended';
  }
  let legacyScore = 0;
  let extScore = 0;
  for (const row of rows) {
    if (!row?.length) continue;
    if (isJournalComptaHeaderRow(row, 'legacy') || isJournalComptaHeaderRow(row, 'extended')) continue;
    if (mapJournalComptaRowByPosition(row, 'legacy')) legacyScore += 1;
    if (mapJournalComptaRowByPosition(row, 'extended')) extScore += 1;
    if (legacyScore + extScore >= 6) break;
  }
  return extScore > legacyScore ? 'extended' : 'legacy';
}

function mapJournalComptaRowByPosition(row, layout = 'legacy') {
  const COL = layout === 'extended' ? JOURNAL_COMPTA_COL_EXT : JOURNAL_COMPTA_COL_LEGACY;
  const dateRaw = journalComptaCell(row, COL.DATE);
  const date = parseExcelDateToYYYYMMDD(dateRaw) || String(dateRaw || '').trim();
  const journalCode = String(journalComptaCell(row, COL.JOURNAL) || '')
    .trim()
    .toUpperCase();
  const piece = String(journalComptaCell(row, COL.PIECE) || '').trim();
  const numeroFacture =
    layout === 'extended'
      ? String(journalComptaCell(row, COL.NUMERO_FACTURE) || '').trim()
      : '';
  const libelleEcriture = String(journalComptaCell(row, COL.LIBELLE_ECRITURE) || '').trim();
  const compteNumero = String(journalComptaCell(row, COL.COMPTE) || '').trim();
  const libelleLigne = String(journalComptaCell(row, COL.LIBELLE_LIGNE) || '').trim();
  const debit = parseExcelAmount(journalComptaCell(row, COL.DEBIT));
  const credit = parseExcelAmount(journalComptaCell(row, COL.CREDIT));
  if (!date || !journalCode || !compteNumero) return null;
  if (debit <= 0 && credit <= 0) return null;
  return {
    date,
    journalCode,
    piece,
    numeroFacture,
    libelleEcriture,
    libelleLigne,
    compteNumero,
    debit,
    credit,
  };
}

function buildJournalComptaGroupsFromAoa(aoa) {
  const rows = Array.isArray(aoa) ? aoa : [];
  const layout = detectJournalComptaColLayout(rows);
  const groups = new Map();
  rows.forEach((row) => {
    if (!row || !row.length) return;
    if (!row.some((c) => c !== undefined && c !== null && String(c).trim() !== '')) return;
    if (isJournalComptaHeaderRow(row, layout)) return;
    const line = mapJournalComptaRowByPosition(row, layout);
    if (!line) return;
    const key = journalGroupKey(line);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(line);
  });
  groups.layout = layout;
  return groups;
}

function journalGroupKey(line) {
  const piece = line.piece || line.libelleEcriture || 'SANS-PIECE';
  return `${line.date}|${line.journalCode}|${piece}`;
}

function ensureJournalInCompta(compta, journalCode) {
  const code = String(journalCode || '').trim().toUpperCase();
  if (!code) return null;
  let j = (compta.journaux || []).find((x) => x && String(x.code).toUpperCase() === code && x.actif !== false);
  if (j) return j;
  const def = JOURNAL_CODES_DEFAULT.find((x) => x.code === code);
  j = {
    id: newId('jnl'),
    code,
    libelle: def?.libelle || code,
    actif: true,
  };
  compta.journaux = [...(compta.journaux || []), j];
  return j;
}

function ecritureExists(compta, date, journalCode, piece) {
  const p = piece || '';
  return (compta.ecritures || []).some(
    (ec) =>
      String(ec.date || '') === date &&
      String(ec.journalCode || '').toUpperCase() === String(journalCode || '').toUpperCase() &&
      String(ec.piece || '') === p
  );
}

function ligneLibelleFromPlan(compta, ln) {
  return libelleComptePcg(compta?.planComptable, ln.compteNumero);
}

function analyzeJournalComptaGroup(lines, compta, { checkDuplicates = true } = {}) {
  const head = lines[0];
  const piece = head.piece || head.libelleEcriture || 'SANS-PIECE';
  const numeroFacture = String(head.numeroFacture || '').trim();
  const ecritureLignes = lines.map((ln) => {
    const compteNumero =
      numeroCompteCanonique(compta?.planComptable, ln.compteNumero) || String(ln.compteNumero || '').trim();
    return {
      compteNumero,
      libelle: ligneLibelleFromPlan(compta, { ...ln, compteNumero }),
      debit: ln.debit,
      credit: ln.credit,
    };
  });
  const totalDebit = round2(ecritureLignes.reduce((s, l) => s + (l.debit || 0), 0));
  const totalCredit = round2(ecritureLignes.reduce((s, l) => s + (l.credit || 0), 0));

  if (checkDuplicates && ecritureExists(compta, head.date, head.journalCode, head.piece || piece)) {
    return {
      status: 'duplicate',
      date: head.date,
      journalCode: head.journalCode,
      piece,
      numeroFacture,
      libelle: head.libelleEcriture || piece,
      lignes: ecritureLignes,
      totalDebit,
      totalCredit,
      errorMessage: 'Écriture déjà présente (même date, journal et pièce).',
    };
  }
  if (totalDebit !== totalCredit) {
    return {
      status: 'error',
      date: head.date,
      journalCode: head.journalCode,
      piece,
      numeroFacture,
      libelle: head.libelleEcriture || piece,
      lignes: ecritureLignes,
      totalDebit,
      totalCredit,
      errorMessage: `Déséquilibrée (${totalDebit} ≠ ${totalCredit}).`,
    };
  }
  return {
    status: 'ok',
    date: head.date,
    journalCode: head.journalCode,
    piece,
    numeroFacture,
    libelle: head.libelleEcriture || piece,
    lignes: ecritureLignes,
    totalDebit,
    totalCredit,
    errorMessage: null,
  };
}

/**
 * Prévisualise le journal Excel sans écrire en base.
 * @param {unknown[][]} aoa — feuille complète (1re ligne = en-têtes ignorée si détectée)
 */
export function previewJournalComptaExcelHub(userId, societeCode, exerciceId, aoa) {
  const read = readExerciceComptabiliteHub(userId, societeCode, exerciceId, { preservePlan: true });
  if (!read.success) {
    return { success: false, error: read.error || 'Lecture comptabilité impossible' };
  }
  if (read.exerciceSnapshot?.statut === 'cloture') {
    return { success: false, error: 'Exercice clôturé — import impossible.' };
  }

  const compta = read.comptabilite || { ecritures: [] };
  const groups = buildJournalComptaGroupsFromAoa(aoa);
  const ecritures = [];
  let okCount = 0;
  let duplicateCount = 0;
  let errorCount = 0;
  let lignesCount = 0;

  for (const [key, lines] of groups) {
    const item = analyzeJournalComptaGroup(lines, compta, { checkDuplicates: true });
    ecritures.push({ key, ...item });
    lignesCount += item.lignes.length;
    if (item.status === 'ok') okCount += 1;
    else if (item.status === 'duplicate') duplicateCount += 1;
    else errorCount += 1;
  }

  ecritures.sort((a, b) => {
    const d = String(a.date).localeCompare(String(b.date));
    if (d !== 0) return d;
    return String(a.piece).localeCompare(String(b.piece));
  });

  return {
    success: true,
    existingEcrituresCount: (compta.ecritures || []).length,
    ecritures,
    stats: {
      totalEcritures: ecritures.length,
      lignes: lignesCount,
      okCount,
      duplicateCount,
      errorCount,
    },
  };
}

/**
 * Importe un journal comptable (1 ligne Excel = 1 ligne d’écriture).
 * @param {unknown[][]} aoa — feuille complète, colonnes A→I (ou A→H legacy), en-têtes ignorés
 * @param {{ clearExistingEcritures?: boolean }} [options]
 */
export function importJournalComptaExcelHub(userId, societeCode, exerciceId, aoa, options = {}) {
  const read = readExerciceComptabiliteHub(userId, societeCode, exerciceId, { preservePlan: true });
  if (!read.success) throw new Error(read.error || 'Lecture comptabilité impossible');
  if (read.exerciceSnapshot?.statut === 'cloture') {
    throw new Error('Exercice clôturé — import impossible.');
  }

  const planFrozen = JSON.parse(JSON.stringify(read.comptabilite?.planComptable || []));

  let compta = JSON.parse(JSON.stringify(read.comptabilite));
  if (!Array.isArray(compta.ecritures)) compta.ecritures = [];

  const groups = buildJournalComptaGroupsFromAoa(aoa);
  let removedEcritures = 0;
  if (options.clearExistingEcritures) {
    const cleared = viderToutesLesEcritures(compta);
    compta = cleared.compta;
    removedEcritures = cleared.removedCount;
  }

  let added = 0;
  let lignes = 0;
  let duplicatesSkipped = 0;
  const errors = [];

  for (const [, lines] of groups) {
    const analyzed = analyzeJournalComptaGroup(lines, compta, {
      checkDuplicates: !options.clearExistingEcritures,
    });
    if (analyzed.status === 'duplicate') {
      duplicatesSkipped += 1;
      continue;
    }
    if (analyzed.status === 'error') {
      errors.push(`Écriture ${analyzed.date} ${analyzed.journalCode} ${analyzed.piece} ${analyzed.errorMessage}`);
      continue;
    }
    const journal = ensureJournalInCompta(compta, analyzed.journalCode);
    if (!journal) {
      errors.push(`Journal invalide (${analyzed.journalCode})`);
      continue;
    }
    const ecriture = {
      id: newId('ecr'),
      journalId: journal.id,
      journalCode: journal.code,
      journalLibelle: journal.libelle,
      date: analyzed.date,
      numeroFacture: analyzed.numeroFacture || '',
      piece: analyzed.piece,
      libelle: analyzed.libelle,
      source: 'import-excel',
      sourceId: null,
      lignes: analyzed.lignes,
      totalDebit: analyzed.totalDebit,
      totalCredit: analyzed.totalCredit,
      createdAt: new Date().toISOString(),
    };
    const inserted = ajouterSaisieEcritureBrouillard(compta, ecriture, {
      origin: 'import-excel',
      libelleResume: analyzed.libelle || analyzed.piece || 'Import journal',
    });
    if (!inserted.ok) {
      errors.push(
        `Écriture ${analyzed.date} ${analyzed.journalCode} ${analyzed.piece} : ${inserted.message || 'brouillard impossible'}`,
      );
      continue;
    }
    compta = inserted.compta;
    added += 1;
    lignes += analyzed.lignes.length;
  }

  if (added > 0 || removedEcritures > 0) {
    const { compta: regularized } = regularizeComptaEcrituresLibelles(compta);
    regularized.planComptable = planFrozen;
    const persist = persistExerciceComptabiliteHub(userId, societeCode, exerciceId, regularized);
    if (!persist.success) throw new Error(persist.error || 'Sauvegarde comptabilité impossible');
  }

  return { added, lignes, duplicatesSkipped, removedEcritures, errors };
}
