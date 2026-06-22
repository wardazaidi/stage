/**
 * Jeu de données de démonstration — gestion commerciale (articles, devis, factures, avoirs).
 */
import {
  addDaysToIsoDate,
  buildClientFromEtablissement,
  defaultMetaCommercial,
  enrichirDocumentCommercial,
  recalcDocMontants,
} from './gestionCommercialeDoc.js';

/** Nombre de pièces démo WARDA par type (articles, devis, factures, avoirs). */
export const GC_DEMO_PIECES_COUNT = 30;

const DEMO_IBAN = 'FR7630006000011234567890189';
const DEMO_BIC = 'BNPAFRPP';

const ARTICLE_TEMPLATES = [
  { suffix: 'CONS', label: 'Journée conseil gestion', ht: 800, tva: 20, unite: 'j' },
  { suffix: 'LIC', label: 'Licence logiciel', ht: 1200, tva: 20, unite: 'u' },
  { suffix: 'FORM', label: 'Formation', ht: 450, tva: 10, unite: 'forfait' },
  { suffix: 'MNT', label: 'Maintenance', ht: 150, tva: 20, unite: 'u' },
  { suffix: 'FRAIS', label: 'Frais de déplacement', ht: 80, tva: 20, unite: 'u' },
  { suffix: 'AUDIT', label: 'Audit ponctuel', ht: 950, tva: 20, unite: 'forfait' },
  { suffix: 'SUP', label: 'Support technique', ht: 120, tva: 20, unite: 'h' },
];

function pad2(n) {
  return String(n).padStart(2, '0');
}

function articleDemo(ref, designation, prixHT, tauxTVA, unite, description) {
  const ht = prixHT;
  const tva = Math.round(ht * (tauxTVA / 100) * 100) / 100;
  const ttc = Math.round((ht + tva) * 100) / 100;
  return {
    reference: ref,
    designation,
    description: description || '',
    unite: unite || 'u',
    prixHT: ht,
    tauxTVA,
    montantTVA: tva,
    montantTTC: ttc,
  };
}

function buildDemoArticles(count) {
  const articles = [];
  for (let i = 1; i <= count; i += 1) {
    const t = ARTICLE_TEMPLATES[(i - 1) % ARTICLE_TEMPLATES.length];
    const ht = Math.round((t.ht + (i % 11) * 23.7) * 100) / 100;
    articles.push(
      articleDemo(
        `DEMO-${t.suffix}-${pad2(i)}`,
        `${t.label} — lot ${i}`,
        ht,
        t.tva,
        t.unite,
        `Référence article démo ${i}`,
      ),
    );
  }
  return articles;
}

function ligneFromArticle(art, quantite = 1) {
  return {
    designation: art.designation,
    quantite,
    prixUnitaireHT: art.prixHT,
    tauxTVA: art.tauxTVA,
    articleRef: art.reference,
    unite: art.unite,
  };
}

function lignesPourIndex(articles, index) {
  const a1 = articles[(index - 1) % articles.length];
  const a2 = articles[(index + 2) % articles.length];
  const qty1 = 1 + (index % 5);
  const qty2 = 1 + ((index + 1) % 3);
  return [ligneFromArticle(a1, qty1), ligneFromArticle(a2, qty2)];
}

function nextNumero(prefix, n) {
  return `${prefix}-${String(n).padStart(4, '0')}`;
}

function maxNumero(list, prefix) {
  let max = 0;
  for (const item of list || []) {
    const m = String(item?.numero || '').match(new RegExp(`^${prefix}-(\\d+)$`, 'i'));
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return max;
}

function defaultCycleCommercial(envoyeLe, avecAcompte = false) {
  return {
    envoyeLe: envoyeLe || '',
    canalEnvoi: 'email',
    montantAcompte: avecAcompte ? '500' : '',
    dateAcompte: avecAcompte ? addDaysToIsoDate(envoyeLe, 5) : '',
    acompteCloture: avecAcompte,
    montantSolde: '',
    dateSolde: '',
    soldeCloture: false,
  };
}

/** Indique si le bloc exercice contient déjà le jeu WARDA (~30 pièces). */
export function exerciceHasGcWardaDemo(block, count = GC_DEMO_PIECES_COUNT) {
  const n = parseInt(count, 10) || GC_DEMO_PIECES_COUNT;
  const devisWarda = (block?.devis || []).filter((d) => /^DEV-\d{4}$/i.test(String(d.numero || ''))).length;
  return devisWarda >= Math.min(n, Math.max(10, n - 2));
}

/** @deprecated Utiliser exerciceHasGcWardaDemo */
export const exerciceHasGcTamaDemo = exerciceHasGcWardaDemo;

/**
 * Construit un lot démo complet (sans fusion).
 */
export function buildGcDemoBundle({
  codeExercice,
  emetteur,
  client,
  parametres,
  count = GC_DEMO_PIECES_COUNT,
}) {
  const pieceCount = Math.max(1, parseInt(count, 10) || GC_DEMO_PIECES_COUNT);
  const today = new Date().toISOString().split('T')[0];
  const clientSnap =
    client && client.siret
      ? buildClientFromEtablissement(client.row || client, client.denomination)
      : buildClientFromEtablissement({
          denomination: 'Client démo établissement',
          siret: '98765432109876',
          adresse: '12 avenue des Tests',
          codePostal: '69001',
          ville: 'Lyon',
          email: 'client.demo@example.com',
          telephone: '04 00 00 00 00',
        });

  const metaBase = {
    ...defaultMetaCommercial(parametres),
    conditionsPaiement: 'Paiement à 30 jours date de facture par virement.',
    mentionsLegales: 'Escompte pour paiement anticipé : néant. Pénalités de retard : taux légal.',
    modeReglement: parametres?.modeReglement || 'virement',
    iban: parametres?.iban || DEMO_IBAN,
    bic: parametres?.bic || DEMO_BIC,
    bonCommandeObligatoire: Boolean(parametres?.bonCommandeObligatoire),
  };

  const articles = buildDemoArticles(pieceCount);
  const devisStatuts = ['Brouillon', 'Transmis', 'Validé'];
  const factureStatuts = ['Brouillon', 'Validée', 'Envoyée'];
  const avoirStatuts = ['Émis', 'Comptabilisé'];

  const mkDevis = (i, statut, extra = {}) =>
    recalcDocMontants(
      enrichirDocumentCommercial({
        doc: {
          numero: nextNumero('DEV', i),
          emetteurSource: 'Société',
          statut,
          lignes: lignesPourIndex(articles, i),
          dateCreation: extra.dateCreation || addDaysToIsoDate(today, -(pieceCount - i)),
          transmisLe: extra.transmisLe,
          gedArchiveAt: extra.gedArchiveAt,
          gedDocumentId: extra.gedDocumentId,
          ...extra,
        },
        type: 'devis',
        codeExercice,
        emetteur,
        client: clientSnap,
        meta: {
          ...metaBase,
          objet: extra.objet || `Devis démo n°${i} — ${statut.toLowerCase()}`,
          referenceCommande: extra.referenceCommande || `BC-DEMO-${pad2(i)}`,
        },
      }),
    );

  const devis = [];
  for (let i = 1; i <= pieceCount; i += 1) {
    const statut = devisStatuts[(i - 1) % devisStatuts.length];
    const extra = {
      objet: `Mission commerciale démo ${i}`,
      referenceCommande: `BC-DEMO-2025-${pad2(i)}`,
    };
    if (statut === 'Transmis') {
      extra.transmisLe = addDaysToIsoDate(today, -(i % 20));
    }
    devis.push(mkDevis(i, statut, extra));
  }

  const mkFacture = (i, statut, lignes, extra = {}) =>
    recalcDocMontants(
      enrichirDocumentCommercial({
        doc: {
          numero: nextNumero('FAC', i),
          emetteurSource: 'Société',
          statut,
          lignes,
          dateFacture: extra.dateFacture || addDaysToIsoDate(today, -(pieceCount - i + 1)),
          devisNumero: extra.devisNumero || '',
          cycleCommercial: extra.cycleCommercial,
          gedArchiveAt: extra.gedArchiveAt,
          gedDocumentId: extra.gedDocumentId,
          ...extra,
        },
        type: 'facture',
        codeExercice,
        emetteur,
        client: clientSnap,
        meta: {
          ...metaBase,
          objet: extra.objet || `Facture démo n°${i}`,
          referenceCommande: extra.referenceCommande || `BC-DEMO-2025-${pad2(i)}`,
        },
      }),
    );

  const factures = [];
  for (let i = 1; i <= pieceCount; i += 1) {
    const statut = factureStatuts[(i - 1) % factureStatuts.length];
    const lignes = lignesPourIndex(articles, i);
    const linkedDevis = devis.find((d) => d.numero === nextNumero('DEV', i) && d.statut === 'Validé');
    const extra = {
      devisNumero: linkedDevis?.numero || (i % 3 === 0 ? devis[(i - 1) % devis.length]?.numero : ''),
      objet: `Facture commerciale démo ${i}`,
    };
    if (statut === 'Envoyée') {
      const envoyeLe = addDaysToIsoDate(today, -(10 + (i % 15)));
      extra.dateFacture = addDaysToIsoDate(envoyeLe, -1);
      extra.cycleCommercial = defaultCycleCommercial(envoyeLe, i % 5 === 0);
    }
    factures.push(mkFacture(i, statut, lignes, extra));
  }

  const avoirs = [];
  for (let i = 1; i <= pieceCount; i += 1) {
    const fac = factures[(i - 1) % factures.length];
    if (!fac || (fac.statut !== 'Validée' && fac.statut !== 'Envoyée')) continue;
    const type = i % 4 === 0 ? 'total' : 'partiel';
    const mt =
      type === 'total'
        ? parseFloat(fac.montantTTC) || 0
        : Math.round((parseFloat(fac.montantTTC) || 0) * (0.1 + (i % 5) * 0.05) * 100) / 100;
    const statutAvoir = avoirStatuts[(i - 1) % avoirStatuts.length];
    const doc = {
      numero: nextNumero('AVO', i),
      emetteurSource: 'Société',
      statut: statutAvoir,
      factureNumero: fac.numero,
      factureId: (i - 1) % factures.length,
      type,
      montantTTC: mt,
      dateAvoir: addDaysToIsoDate(today, -(i % 12)),
    };
    avoirs.push(
      enrichirDocumentCommercial({
        doc,
        type: 'avoir',
        codeExercice,
        emetteur,
        client: clientSnap,
        meta: {
          ...metaBase,
          objet: `Avoir ${type} — facture ${fac.numero}`,
        },
      }),
    );
  }

  // Compléter jusqu'à pieceCount avoirs (factures réutilisées si besoin)
  let avoIdx = avoirs.length + 1;
  while (avoirs.length < pieceCount && avoIdx <= pieceCount * 2) {
    const fac = factures[(avoIdx - 1) % factures.length];
    const mt = Math.round((parseFloat(fac.montantTTC) || 100) * 0.15 * 100) / 100;
    avoirs.push(
      enrichirDocumentCommercial({
        doc: {
          numero: nextNumero('AVO', avoIdx),
          emetteurSource: 'Société',
          statut: 'Émis',
          factureNumero: fac.numero,
          factureId: (avoIdx - 1) % factures.length,
          type: 'partiel',
          montantTTC: mt,
          dateAvoir: addDaysToIsoDate(today, -(avoIdx % 10)),
        },
        type: 'avoir',
        codeExercice,
        emetteur,
        client: clientSnap,
        meta: { ...metaBase, objet: `Avoir partiel démo — ${fac.numero}` },
      }),
    );
    avoIdx += 1;
  }

  return {
    articles,
    devis,
    factures,
    avoirs: avoirs.slice(0, pieceCount),
    numeros: {
      devis: pieceCount + 1,
      facture: pieceCount + 1,
      avoir: pieceCount + 1,
    },
  };
}

/** Fusionne deux blocs exercice (articles par réf., pièces concaténées). */
export function mergeGcExerciseBlock(prev = {}, next = {}) {
  const refSet = new Set(
    (prev.articles || []).map((a) => String(a.reference || '').toUpperCase()),
  );
  const articles = [...(prev.articles || [])];
  for (const a of next.articles || []) {
    const r = String(a.reference || '').toUpperCase();
    if (r && !refSet.has(r)) {
      articles.push(a);
      refSet.add(r);
    }
  }
  return {
    articles,
    devis: [...(prev.devis || []), ...(next.devis || [])],
    factures: [...(prev.factures || []), ...(next.factures || [])],
    avoirs: [...(prev.avoirs || []), ...(next.avoirs || [])],
  };
}

/**
 * Fusionne le lot démo avec un bundle existant (évite doublons de références articles).
 */
export function mergeGcDemoIntoBundle(existing, demo) {
  const block = mergeGcExerciseBlock(existing, demo);
  const allDevis = block.devis || [];
  const allFactures = block.factures || [];
  const allAvoirs = block.avoirs || [];

  return {
    ...block,
    numeros: {
      devis: Math.max(maxNumero(allDevis, 'DEV'), demo.numeros?.devis || 1),
      facture: Math.max(maxNumero(allFactures, 'FAC'), demo.numeros?.facture || 1),
      avoir: Math.max(maxNumero(allAvoirs, 'AVO'), demo.numeros?.avoir || 1),
    },
  };
}
