/**
 * Templates de génération — clé localStorage documentTemplates (legacy document-generator.js)
 */

export const DOCUMENT_TEMPLATES_KEY = 'documentTemplates';

function getNestedValue(obj, path) {
  if (!path) return '';
  const v = path.split('.').reduce((current, key) => {
    return current && current[key] !== undefined ? current[key] : null;
  }, obj);
  return v != null && v !== '' ? v : '';
}

export function replaceVariables(template, data) {
  let content = template;

  content = content.replace(/\{\{(\w+)\}\}/g, (match, key) => {
    const v = getNestedValue(data, key);
    return v !== '' && v != null ? String(v) : match;
  });

  content = content.replace(/\{\{([\w.]+)\}\}/g, (match, path) => {
    const v = getNestedValue(data, path);
    return v !== '' && v != null ? String(v) : match;
  });

  content = content.replace(/\{\{#(\w+)\}\}([\s\S]*?)\{\{\/\1\}\}/g, (match, key, loopContent) => {
    const array = getNestedValue(data, key);
    if (Array.isArray(array)) {
      return array
        .map((item) => {
          let itemContent = loopContent;
          itemContent = itemContent.replace(/\{\{(\w+)\}\}/g, (m, k) =>
            item && item[k] != null ? String(item[k]) : ''
          );
          return itemContent;
        })
        .join('\n');
    }
    return '';
  });

  content = content.replace(
    /\{\{date\}\}/g,
    new Date().toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    })
  );
  content = content.replace(/\{\{signatureDate\}\}/g, new Date().toLocaleString('fr-FR'));
  return content;
}

/** Jeux par défaut si aucune donnée en localStorage (aperçu minimal). */
export function getEmbeddedDefaultTemplates() {
  return {
    'pv-ag': {
      id: 'pv-ag',
      name: "Procès-Verbal d'Assemblée Générale",
      category: 'juridique',
      content: `PROCÈS-VERBAL D'ASSEMBLÉE GÉNÉRALE

{{societe.raisonSociale}}
{{societe.formeJuridique}}
SIRET : {{societe.siret}}

Date : {{date}}
Lieu : {{lieu}}

PRÉSENTS :
{{#associes}}
- {{titre}} {{nom}} {{prenom}}, {{nombreParts}} parts ({{pourcentageCapital}} %)
{{/associes}}

ORDRE DU JOUR :
1. Comptes exercice {{exercice.codeExercice}}
2. Affectation du résultat ({{resultatNet}} € — {{affectationResultat}})
3. Questions diverses : {{questionsDiverses}}

Clôture à {{heureFin}}.

Signatures.`,
    },
    'attestation-fiscale': {
      id: 'attestation-fiscale',
      name: 'Attestation fiscale',
      category: 'fiscal',
      content: `ATTESTATION FISCALE

{{societe.raisonSociale}} — {{societe.formeJuridique}}
SIRET : {{societe.siret}}
{{societe.adresse}}, {{societe.codePostal}} {{societe.ville}}

Je soussigné(e) {{dirigeant.titre}} {{dirigeant.nom}} {{dirigeant.prenom}}, dirigeant,

atteste que :
- N° TVA : {{fiscal.numeroTVA}}
- Régime fiscal : {{fiscal.regimeFiscal}}
- Régime TVA : {{fiscal.regimeTVA}}
- Assiette TVA : {{fiscal.assietteTVA}}
- Centre des impôts : {{fiscal.centreImpots}}

Fait à {{lieu}}, le {{date}}`,
    },
    'lettre-demission': {
      id: 'lettre-demission',
      name: "Lettre de démission d'associé",
      category: 'juridique',
      content: `LETTRE DE DÉMISSION

{{date}}

{{societe.raisonSociale}}
{{societe.adresse}}
{{societe.codePostal}} {{societe.ville}}

Objet : démission d'associé

Je soussigné(e) {{associe.titre}} {{associe.nom}} {{associe.prenom}},
détenteur(trice) de {{associe.nombreParts}} parts ({{associe.pourcentageCapital}} % du capital),
notifie ma démission avec effet au {{associe.dateSortie}}.

Cordialement,

{{associe.titre}} {{associe.nom}} {{associe.prenom}}`,
    },
  };
}

export function loadTemplatesMap() {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(DOCUMENT_TEMPLATES_KEY) : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && Object.keys(parsed).length > 0) {
        return parsed;
      }
    }
  } catch (_) {}
  return { ...getEmbeddedDefaultTemplates() };
}

export function saveTemplatesMap(map) {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(DOCUMENT_TEMPLATES_KEY, JSON.stringify(map));
}

export function mergeAssociesForTemplate(associes) {
  return (Array.isArray(associes) ? associes : []).map((a) => ({
    titre: a?.titre || '',
    nom: a?.nom || '',
    prenom: a?.prenom || '',
    nombreParts: a?.nombreParts ?? a?.nombreDeParts ?? '',
    pourcentageCapital: a?.pourcentageCapital ?? a?.pourcentageDuCapital ?? '',
    dateNaissance: a?.dateNaissance || '',
    lieuNaissance: a?.lieuNaissance || '',
    nationalite: a?.nationalite || '',
    adresse: a?.adresse || '',
    codePostal: a?.codePostal || '',
    ville: a?.ville || '',
    dateEntree: a?.dateEntree || '',
    dateSortie: a?.dateSortie || '',
    montantParts: a?.montantParts ?? '',
    nombreDeParts: a?.nombreDeParts ?? '',
  }));
}

export function formatDateLongFr(d) {
  if (!d) return '';
  try {
    const x = new Date(String(d).split('T')[0]);
    if (Number.isNaN(x.getTime())) return String(d);
    return x.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
  } catch (_) {
    return String(d);
  }
}

/**
 * Contexte de fusion pour les templates (données société / exercice / fiscal depuis le hub).
 */
export function buildDocumentMergeContext({
  jurCore,
  fiscalObj,
  exerciceSnap,
  user,
  associesRaw,
  extras,
}) {
  const associes = mergeAssociesForTemplate(associesRaw);
  const firstAssocie = associes[0] || {
    titre: '',
    nom: '',
    prenom: '',
    nombreParts: '',
    pourcentageCapital: '',
    dateSortie: '',
  };
  const rs = String(jurCore?.raisonSociale || '').trim();
  return {
    societe: {
      raisonSociale: rs ? rs.toUpperCase() : '',
      formeJuridique: String(jurCore?.formeJuridique || '').trim(),
      siret: String(jurCore?.siret || '').trim(),
      adresse: String(jurCore?.adresse || '').trim(),
      codePostal: String(jurCore?.codePostal || '').trim(),
      ville: String(jurCore?.ville || '').trim(),
      capitalSocial: jurCore?.capitalSocial ?? '',
      numeroRCS: String(jurCore?.numeroRCS || '').trim(),
    },
    dirigeant: {
      titre: String(user?.titre || '').trim(),
      nom: String(user?.nom || '').trim(),
      prenom: String(user?.prenom || '').trim(),
      fonction: 'Dirigeant',
    },
    exercice: exerciceSnap
      ? {
          codeExercice: String(exerciceSnap.codeExercice || '').trim(),
          dateDebut: formatDateLongFr(exerciceSnap.dateDebut),
          dateFin: formatDateLongFr(exerciceSnap.dateFin),
        }
      : {},
    fiscal: fiscalObj && typeof fiscalObj === 'object' ? fiscalObj : {},
    associes,
    associe: firstAssocie,
    lieu: extras?.lieu || '',
    heureFin: extras?.heureFin || '',
    questionsDiverses: extras?.questionsDiverses || '—',
    affectationResultat: extras?.affectationResultat || '—',
    resultatNet: extras?.resultatNet || '—',
    montantPart: extras?.montantPart || '—',
  };
}
