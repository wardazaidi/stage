/**
 * ============================================
 * 🚗 TRAJETS & REMBOURSEMENTS (Indemnités kilométriques)
 * Barème fiscal officiel + calcul trajets Société/Domicile → SIRET destination
 * ============================================
 */

// Barème officiel indemnités kilométriques 2024/2025 (voitures) - non revalorisé en 2025
// Tranches annuelles : 0-5000 km | 5001-20000 km (formule: d*rate + fixed) | 20001+
const BAREME_ANNEE_MIN = 2024;
const BAREME_ANNEE_MAX = 2025;

const BAREME_IK_VOITURE = {
    '3':   { t1: 0.529, t2: { rate: 0.316, fixed: 1065 }, t3: 0.370 },
    '4':   { t1: 0.606, t2: { rate: 0.340, fixed: 1330 }, t3: 0.407 },
    '5':   { t1: 0.636, t2: { rate: 0.357, fixed: 1395 }, t3: 0.427 },
    '6':   { t1: 0.665, t2: { rate: 0.374, fixed: 1457 }, t3: 0.447 },
    '7plus': { t1: 0.697, t2: { rate: 0.394, fixed: 1515 }, t3: 0.470 }
};

const TRANCHE_1_MAX_KM = 5000;
const TRANCHE_2_MAX_KM = 20000;

const BAREME_STORAGE_PREFIX = 'fraisKmBareme_';

function toYyyyMm(dateStrOrDate) {
    if (!dateStrOrDate) return null;
    const d = typeof dateStrOrDate === 'string' ? new Date(dateStrOrDate + 'T12:00:00') : dateStrOrDate;
    if (isNaN(d.getTime())) return null;
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}

function loadBaremePersonnalise(yyyyMm) {
    try {
        const key = yyyyMm ? BAREME_STORAGE_PREFIX + yyyyMm : null;
        if (!key) return null;
        const s = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
        if (!s) return null;
        const parsed = JSON.parse(s);
        if (parsed && typeof parsed === 'object') return parsed;
    } catch (e) {}
    return null;
}

function getBaremeEffectif(yyyyMm) {
    const perso = loadBaremePersonnalise(yyyyMm);
    if (perso) return { ...BAREME_IK_VOITURE, ...perso };
    return BAREME_IK_VOITURE;
}

function saveBaremePersonnalise(data, yyyyMm) {
    try {
        if (typeof localStorage !== 'undefined' && yyyyMm) {
            localStorage.setItem(BAREME_STORAGE_PREFIX + yyyyMm, JSON.stringify(data));
        }
    } catch (e) {}
}

/**
 * Obtenir la ligne du barème selon la puissance fiscale (CV) et le mois (YYYY-MM).
 * Utilise le barème personnalisé du mois si présent, sinon le barème officiel.
 */
function getLigneBareme(puissanceFiscaleCV, yyyyMm) {
    const b = getBaremeEffectif(yyyyMm);
    const cv = parseInt(puissanceFiscaleCV, 10) || 0;
    if (cv <= 3) return b['3'] || BAREME_IK_VOITURE['3'];
    if (cv === 4) return b['4'] || BAREME_IK_VOITURE['4'];
    if (cv === 5) return b['5'] || BAREME_IK_VOITURE['5'];
    if (cv === 6) return b['6'] || BAREME_IK_VOITURE['6'];
    return b['7plus'] || BAREME_IK_VOITURE['7plus'];
}

/**
 * Calculer le montant annuel selon le barème (km annuels)
 * @param {string} [yyyyMm] - Mois (YYYY-MM) pour barème personnalisé
 */
function calculerMontantAnnuelBarème(puissanceFiscaleCV, kmAnnuels, yyyyMm) {
    const ligne = getLigneBareme(puissanceFiscaleCV, yyyyMm);
    const d = Math.max(0, kmAnnuels);
    if (d <= TRANCHE_1_MAX_KM) {
        return d * ligne.t1;
    }
    if (d <= TRANCHE_2_MAX_KM) {
        return (d * ligne.t2.rate) + ligne.t2.fixed;
    }
    return d * ligne.t3;
}

/**
 * Taux effectif €/km pour un volume annuel donné (pour affichage ou calcul unitaire)
 */
function getTauxEffectifParKm(puissanceFiscaleCV, kmAnnuels, yyyyMm) {
    const d = Math.max(1, kmAnnuels);
    const montant = calculerMontantAnnuelBarème(puissanceFiscaleCV, d, yyyyMm);
    return montant / d;
}

/**
 * Calculer remboursement pour un trajet (rythme journalier : nb AR/semaine = nb AR/jour × 5)
 * @param {number} distanceKmAR - distance aller-retour en km (un aller-retour)
 * @param {number} nbAllerRetourParSemaine - nombre d'AR par semaine (ou dérivé de nb AR/jour × 5)
 * @param {number} puissanceFiscaleCV - CV du véhicule
 * @param {object} options - { nbJoursOuvertsParMois } pour mode mensuel alternatif
 * @returns { { montantHebdomadaire, montantMensuel, montantAnnuel, kmAnnuels } }
 */
function calculerRemboursementTrajet(distanceKmAR, nbAllerRetourParSemaine, puissanceFiscaleCV, options = {}) {
    const kmParAR = parseFloat(distanceKmAR) || 0;
    const nbARSemaine = parseFloat(nbAllerRetourParSemaine) || 0;
    const kmAnnuels = nbARSemaine * 52 * kmParAR;
    const yyyyMm = options.yyyyMm || toYyyyMm(new Date());
    const montantAnnuel = calculerMontantAnnuelBarème(puissanceFiscaleCV || 5, kmAnnuels, yyyyMm);
    const montantMensuel = kmAnnuels > 0 ? montantAnnuel / 12 : 0;
    const montantHebdomadaire = kmAnnuels > 0 ? montantAnnuel / 52 : 0;
    return {
        montantHebdomadaire: Math.round(montantHebdomadaire * 100) / 100,
        montantMensuel: Math.round(montantMensuel * 100) / 100,
        montantAnnuel: Math.round(montantAnnuel * 100) / 100,
        kmAnnuels: Math.round(kmAnnuels)
    };
}

/**
 * Récupérer la liste des utilisateurs concernés (véhicule) depuis l'exercice
 */
function getUtilisateursConcernesVehicules(admin, exercice) {
    if (!admin || !exercice || !exercice.juridique) return [];
    const juridique = exercice.juridique;
    const vehiculeUser = juridique.vehiculeUtilisateur || {};
    const nomUser = admin.dirigeant && typeof admin.dirigeant.getNomComplet === 'function'
        ? admin.dirigeant.getNomComplet()
        : (admin.dirigeant ? (admin.dirigeant.prenom || '') + ' ' + (admin.dirigeant.nom || '') : 'Utilisateur');
    const list = [];
    const hasVehUser = (vehiculeUser.typeVehicule || vehiculeUser.marqueVehicule || vehiculeUser.modeleVehicule);
    if (hasVehUser) {
        list.push({
            refType: 'dirigeant',
            refIndex: 0,
            nom: nomUser + ' (Utilisateur)',
            adresseDomicile: admin.dirigeant ? (admin.dirigeant.adresse || '') + ', ' + (admin.dirigeant.codePostal || '') + ' ' + (admin.dirigeant.ville || '') : '',
            puissanceFiscaleCV: vehiculeUser.puissanceFiscaleCV || 5,
            isDirigeant: true
        });
    }
    (juridique.associes || []).filter(a => a.utiliseVehicule === 'Oui').forEach((a, i) => {
        list.push({
            refType: 'associe',
            refIndex: i,
            nom: (a.prenom || '') + ' ' + (a.nom || '') + ' (Associé)',
            adresseDomicile: [a.adresse, a.codePostal, a.ville].filter(Boolean).join(', '),
            puissanceFiscaleCV: a.puissanceFiscaleCV || 5,
            isDirigeant: false
        });
    });
    return list;
}

/**
 * Adresse société depuis l'exercice
 */
function getAdresseSociete(exercice) {
    if (!exercice || !exercice.juridique) return '';
    const j = exercice.juridique;
    return [j.adresse, j.codePostal, j.ville].filter(Boolean).join(', ');
}

/**
 * Remboursement pour un jour donné (km du jour) — estimation via barème annuel / 260 jours ouvrés
 * @param {number} kmDuJour - km du jour (aller-retour compte double)
 * @param {number} puissanceFiscaleCV - CV du véhicule
 * @param {string} [yyyyMm] - Mois du trajet (YYYY-MM) pour barème du mois
 */
function calculerRemboursementJour(kmDuJour, puissanceFiscaleCV, yyyyMm) {
    const km = Math.max(0, parseFloat(kmDuJour) || 0);
    if (km <= 0) return { montantJour: 0, kmJour: 0 };
    const nbJoursOuvresAnnee = 260;
    const kmAnnuelsEquiv = km * nbJoursOuvresAnnee;
    const montantAnnuel = calculerMontantAnnuelBarème(puissanceFiscaleCV || 5, kmAnnuelsEquiv, yyyyMm);
    const montantJour = montantAnnuel / nbJoursOuvresAnnee;
    return {
        montantJour: Math.round(montantJour * 100) / 100,
        kmJour: Math.round(km * 10) / 10
    };
}

/**
 * Récupérer les trajets enregistrés pour l'exercice
 */
function getTrajets(exercice) {
    if (!exercice) return [];
    return exercice.juridique && Array.isArray(exercice.juridique.trajets) ? exercice.juridique.trajets : [];
}

/**
 * Enregistrer les trajets dans l'exercice
 */
function setTrajets(exercice, trajets) {
    if (!exercice || !exercice.juridique) return;
    exercice.juridique.trajets = Array.isArray(trajets) ? trajets : [];
}

/**
 * Trajets par date (calendrier) — structure: { "YYYY-MM-DD": [ { refType, refIndex, trajets: [{ heure, adresseDepart, adresseArrivee, distanceKm, type, peage, parking, note }] } ] }
 */
function getTrajetsParDate(exercice) {
    if (!exercice || !exercice.juridique) return {};
    return exercice.juridique.trajetsParDate || {};
}

function setTrajetsDuJour(exercice, dateStr, refType, refIndex, trajets) {
    if (!exercice || !exercice.juridique) return;
    if (!exercice.juridique.trajetsParDate) exercice.juridique.trajetsParDate = {};
    const parDate = exercice.juridique.trajetsParDate;
    if (!parDate[dateStr]) parDate[dateStr] = [];
    const entries = parDate[dateStr];
    const idx = entries.findIndex(e => e.refType === refType && String(e.refIndex) === String(refIndex));
    const entry = { refType, refIndex, trajets: Array.isArray(trajets) ? trajets : [] };
    if (idx >= 0) entries[idx] = entry;
    else entries.push(entry);
}

function getTrajetsDuJour(exercice, dateStr, refType, refIndex) {
    const parDate = getTrajetsParDate(exercice);
    const entries = parDate[dateStr] || [];
    const e = entries.find(x => x.refType === refType && String(x.refIndex) === String(refIndex));
    return e ? (e.trajets || []) : [];
}

/**
 * Vérifie si le barème est applicable pour l'année et le mois du trajet.
 * @param {number|string} year - Année du trajet
 * @param {number|string} [month] - Mois (optionnel)
 * @returns {boolean}
 */
function isBaremeAJourPourAnneeMois(year, month) {
    const y = parseInt(year, 10);
    if (isNaN(y)) return false;
    return y >= BAREME_ANNEE_MIN && y <= BAREME_ANNEE_MAX;
}

window.TrajetsRemboursements = {
    BAREME_IK_VOITURE,
    BAREME_ANNEE_MIN,
    BAREME_ANNEE_MAX,
    toYyyyMm,
    getBaremeEffectif,
    loadBaremePersonnalise,
    saveBaremePersonnalise,
    isBaremeAJourPourAnneeMois,
    getLigneBareme,
    calculerMontantAnnuelBarème,
    getTauxEffectifParKm,
    calculerRemboursementTrajet,
    calculerRemboursementJour,
    getUtilisateursConcernesVehicules,
    getAdresseSociete,
    getTrajets,
    setTrajets,
    getTrajetsParDate,
    setTrajetsDuJour,
    getTrajetsDuJour
};
