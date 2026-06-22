/**
 * Comparaison N vs N-1 — logique alignée sur js/exercices/exercise-comparison.js
 */

export function formatCmpNumber(num) {
  if (num === null || num === undefined || num === '') return '—';
  const n = typeof num === 'number' ? num : parseFloat(String(num).replace(/\s/g, '').replace(',', '.'));
  if (Number.isNaN(n)) return '—';
  return new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(n);
}

export function formatCmpCurrency(num) {
  if (num === null || num === undefined || num === '') return '—';
  const n = typeof num === 'number' ? num : parseFloat(String(num).replace(/\s/g, '').replace(',', '.'));
  if (Number.isNaN(n)) return '—';
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n);
}

export function calculateVariation(oldValue, newValue) {
  if (oldValue === null || oldValue === undefined || oldValue === '' || oldValue === 0) {
    return newValue ? { value: 100, label: 'Nouveau', isNew: true } : null;
  }
  if (newValue === null || newValue === undefined || newValue === '') {
    return { value: -100, label: 'Supprimé', isDeleted: true };
  }

  const old = parseFloat(oldValue) || 0;
  const newVal = parseFloat(newValue) || 0;

  if (old === 0) {
    return {
      value: newVal > 0 ? 100 : 0,
      label: newVal > 0 ? 'Nouveau' : 'Identique',
      isNew: newVal > 0,
    };
  }

  const variation = ((newVal - old) / old) * 100;
  return {
    value: variation,
    label: variation > 0 ? `+${variation.toFixed(1)}%` : `${variation.toFixed(1)}%`,
    isIncrease: variation > 0,
    isDecrease: variation < 0,
    isStable: variation === 0,
  };
}

export function compareJuridique(juridique1, juridique2) {
  const fields = [
    { key: 'capitalSocial', label: 'Capital social', type: 'currency' },
    { key: 'nombreAssocies', label: "Nombre d'associés", type: 'number' },
    { key: 'dateCreation', label: 'Date de création', type: 'date' },
    { key: 'dureeSociete', label: 'Durée société (années)', type: 'number' },
  ];
  const differences = [];
  fields.forEach((field) => {
    const val1 = juridique1[field.key];
    const val2 = juridique2[field.key];
    if (val1 !== val2) {
      differences.push({
        field: field.label,
        key: field.key,
        type: field.type,
        exercice1: val1,
        exercice2: val2,
        variation: calculateVariation(val1, val2),
      });
    }
  });
  return { differences, total: differences.length };
}

export function compareSocial(social1, social2) {
  const fields = [
    { key: 'nombreSalaries', label: 'Nombre de salariés', type: 'number' },
    { key: 'masseSalarialeAnnuelle', label: 'Masse salariale annuelle', type: 'currency' },
    { key: 'nombreCDI', label: 'Nombre de CDI', type: 'number' },
    { key: 'nombreCDD', label: 'Nombre de CDD', type: 'number' },
    { key: 'nombreTempsPlein', label: 'Temps plein', type: 'number' },
    { key: 'nombreTempsPartiel', label: 'Temps partiel', type: 'number' },
    { key: 'salaireMoyen', label: 'Salaire moyen', type: 'currency' },
    { key: 'totalCotisationsPatronales', label: 'Cotisations patronales', type: 'currency' },
    { key: 'totalCotisationsSalariales', label: 'Cotisations salariales', type: 'currency' },
  ];
  const differences = [];
  fields.forEach((field) => {
    const val1 = social1[field.key];
    const val2 = social2[field.key];
    if (val1 !== val2) {
      differences.push({
        field: field.label,
        key: field.key,
        type: field.type,
        exercice1: val1,
        exercice2: val2,
        variation: calculateVariation(val1, val2),
      });
    }
  });
  return { differences, total: differences.length };
}

export function compareFiscal(fiscal1, fiscal2) {
  const fields = [
    { key: 'regimeFiscal', label: 'Régime fiscal', type: 'text' },
    { key: 'typeImpot', label: "Type d'impôt", type: 'text' },
    { key: 'categorieRevenu', label: 'Catégorie de revenu', type: 'text' },
    { key: 'regimeTVA', label: 'Régime TVA', type: 'text' },
    { key: 'assietteTVA', label: 'Assiette TVA', type: 'text' },
  ];
  const differences = [];
  fields.forEach((field) => {
    const val1 = fiscal1[field.key];
    const val2 = fiscal2[field.key];
    if (val1 !== val2) {
      differences.push({
        field: field.label,
        key: field.key,
        type: field.type,
        exercice1: val1 || '—',
        exercice2: val2 || '—',
        variation: null,
      });
    }
  });
  return { differences, total: differences.length };
}

export function compareAssocies(associes1, associes2) {
  const a1 = Array.isArray(associes1) ? associes1 : [];
  const a2 = Array.isArray(associes2) ? associes2 : [];
  const count1 = a1.length;
  const count2 = a2.length;
  const variation = calculateVariation(count1, count2);

  const map1 = new Map();
  a1.forEach((a) => {
    const key = `${a?.nom || ''}_${a?.prenom || ''}`.toLowerCase();
    if (key !== '_') map1.set(key, a);
  });
  const map2 = new Map();
  a2.forEach((a) => {
    const key = `${a?.nom || ''}_${a?.prenom || ''}`.toLowerCase();
    if (key !== '_') map2.set(key, a);
  });

  const added = [];
  const removed = [];
  const modified = [];

  map2.forEach((associe2, key) => {
    if (!map1.has(key)) added.push(associe2);
    else {
      const associe1 = map1.get(key);
      if (associe1.nombreParts !== associe2.nombreParts || associe1.montantParts !== associe2.montantParts) {
        modified.push({
          associe: associe2,
          oldParts: associe1.nombreParts,
          newParts: associe2.nombreParts,
          oldMontant: associe1.montantParts,
          newMontant: associe2.montantParts,
        });
      }
    }
  });

  map1.forEach((associe1, key) => {
    if (!map2.has(key)) removed.push(associe1);
  });

  return {
    count1,
    count2,
    variation,
    added,
    removed,
    modified,
    total: added.length + removed.length + modified.length,
  };
}

export function compareExercices(exercice1, exercice2) {
  if (!exercice1 || !exercice2) return null;

  const juridique1 = exercice1.juridique || {};
  const juridique2 = exercice2.juridique || {};
  const social1 = exercice1.social || {};
  const social2 = exercice2.social || {};
  const fiscal1 = exercice1.fiscal || {};
  const fiscal2 = exercice2.fiscal || {};

  return {
    exercice1: {
      id: exercice1.id,
      code: exercice1.codeExercice || 'N/A',
      dateDebut: exercice1.dateDebut,
      dateFin: exercice1.dateFin,
      statut: exercice1.statut,
    },
    exercice2: {
      id: exercice2.id,
      code: exercice2.codeExercice || 'N/A',
      dateDebut: exercice2.dateDebut,
      dateFin: exercice2.dateFin,
      statut: exercice2.statut,
    },
    juridique: compareJuridique(juridique1, juridique2),
    social: compareSocial(social1, social2),
    fiscal: compareFiscal(fiscal1, fiscal2),
    associes: compareAssocies(juridique1.associes || [], juridique2.associes || []),
  };
}

export function sortExercicesByDateFinDesc(list) {
  return [...(list || [])].sort((a, b) => {
    const da = new Date(a?.dateFin || 0).getTime();
    const db = new Date(b?.dateFin || 0).getTime();
    return db - da;
  });
}

/** Exercice avec dateFin strictement antérieure à `exerciceId`, le plus proche dans le temps. */
export function findPreviousExercice(exerciceId, exercicesSortedDesc) {
  const exercice = exercicesSortedDesc.find((e) => e.id === exerciceId);
  if (!exercice) return null;
  const exerciceDate = new Date(exercice.dateFin).getTime();
  const previous = exercicesSortedDesc
    .filter((e) => e.id !== exerciceId)
    .filter((e) => new Date(e.dateFin).getTime() < exerciceDate)
    .sort((a, b) => new Date(b.dateFin) - new Date(a.dateFin))[0];
  return previous || null;
}

export function diffDisplayValue(diff, side /* '1' | '2' */) {
  const raw = side === '1' ? diff.exercice1 : diff.exercice2;
  if (diff.type === 'currency') return formatCmpCurrency(raw);
  if (diff.type === 'number') return formatCmpNumber(raw);
  return raw || '—';
}
