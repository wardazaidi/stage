/**
 * Ventilation multi-taux et rapprochement CA3 / CA12 depuis le grand livre.
 */
import { round2 } from './comptabiliteTypes.js';
import { mapProduitsTvaEcriture, resolveTvaPourCompteProduit } from './compteProduitTva.js';
import {
  compteMatchesEnsembleNumeros,
  normalizeNumeroCompte,
  numerosCompteEgaux,
} from './pcgDefaults.js';
import { FORMULAIRE_TVA } from './fiscalTvaPeriodes.js';
import { collectComptesTvaFromCodes, findCodeTva } from './tvaDefaults.js';

function digits(num) {
  return String(num ?? '').replace(/\D/g, '');
}

function matchesPrefix(num, prefixes) {
  const n = digits(num);
  return prefixes.some((p) => n.startsWith(p));
}

function isCompteInSet(num, set) {
  return compteMatchesEnsembleNumeros(num, set);
}

/** Infère code / taux TVA depuis le libellé de ligne (achats comptabilisés). */
export function inferTvaMetaFromLibelle(libelle, codesTva) {
  const s = String(libelle ?? '');
  const mTaux = /TVA\s+(\d+(?:[.,]\d+)?)\s*%\s*[—–-]\s*(\w+)/i.exec(s);
  if (mTaux) {
    const taux = parseFloat(mTaux[1].replace(',', '.'));
    const codeStr = mTaux[2].trim();
    const row = findCodeTva(codesTva, codeStr);
    return {
      code: row?.code || codeStr,
      taux: row?.taux ?? taux,
      codeTvaId: row?.id || null,
    };
  }
  const mIntra = /intracom\s*[—–-]\s*(\w+)/i.exec(s);
  if (mIntra) {
    const row = findCodeTva(codesTva, mIntra[1]) || findCodeTva(codesTva, 'INTRACOM');
    return {
      code: row?.code || 'INTRACOM',
      taux: row?.taux ?? 20,
      codeTvaId: row?.id || null,
    };
  }
  for (const c of codesTva || []) {
    if (c.actif === false) continue;
    if (c.code && new RegExp(`\\b${c.code}\\b`, 'i').test(s)) {
      return { code: c.code, taux: Number(c.taux) || 0, codeTvaId: c.id };
    }
  }
  return { code: 'INCONNU', taux: null, codeTvaId: null };
}

function bucketKey(meta) {
  if (meta.code && meta.code !== 'INCONNU') return meta.code;
  if (meta.taux != null) return `TAUX_${meta.taux}`;
  return 'INCONNU';
}

function emptyBucket(meta) {
  return {
    code: meta.code,
    taux: meta.taux,
    codeTvaId: meta.codeTvaId,
    htVentes: 0,
    htAchats: 0,
    tvaCollectee: 0,
    tvaDeductible: 0,
    tvaCollecteeIntra: 0,
    nbEcritures: new Set(),
  };
}

/**
 * Ventilation par taux / code TVA (même écriture : base HT + TVA).
 * @param {object[]} mouvements
 * @param {object} compta
 */
export function ventilerParTaux(mouvements, compta) {
  const codesTva = compta?.codesTva || [];
  const { collectee, deductible } = collectComptesTvaFromCodes(codesTva);
  const byEcriture = new Map();

  for (const m of mouvements || []) {
    const eid = m.ecritureId || `${m.date}-${m.piece}`;
    if (!byEcriture.has(eid)) {
      byEcriture.set(eid, { mouvements: [], htVentes: 0, htAchats: 0, htImmo: 0 });
    }
    const g = byEcriture.get(eid);
    g.mouvements.push(m);
    const num = digits(m.compteNumero);
    if (matchesPrefix(num, ['70', '71'])) {
      g.htVentes = round2(g.htVentes + (m.credit || 0) - (m.debit || 0));
    }
    if (matchesPrefix(num, ['60', '61', '62', '63'])) {
      g.htAchats = round2(g.htAchats + (m.debit || 0) - (m.credit || 0));
    }
    if (matchesPrefix(num, ['2'])) {
      g.htImmo = round2(g.htImmo + (m.debit || 0) - (m.credit || 0));
    }
  }

  const buckets = new Map();

  for (const [eid, g] of byEcriture) {
    const produitsTva = mapProduitsTvaEcriture(compta, g.mouvements);
    const tvaLines = g.mouvements.filter((m) => {
      const num = digits(m.compteNumero);
      return isCompteInSet(num, collectee) || isCompteInSet(num, deductible);
    });

    // HT ventes ventilés par compte produit → code TVA du plan
    for (const m of g.mouvements) {
      const num = normalizeNumeroCompte(m.compteNumero);
      if (!num.startsWith('7')) continue;
      const meta = resolveTvaPourCompteProduit(compta, num);
      if (!meta) continue;
      const key = bucketKey(meta);
      if (!buckets.has(key)) buckets.set(key, emptyBucket(meta));
      const b = buckets.get(key);
      b.nbEcritures.add(eid);
      const ht = round2((m.credit || 0) - (m.debit || 0));
      if (ht !== 0) b.htVentes = round2(b.htVentes + ht);
    }

    if (!tvaLines.length) continue;

    for (const m of tvaLines) {
      const num = digits(m.compteNumero);
      let meta = inferTvaMetaFromLibelle(m.libelleLigne || m.libelle, codesTva);
      if (meta.code === 'INCONNU' && produitsTva.size === 1) {
        meta = [...produitsTva.values()][0];
      } else if (meta.code === 'INCONNU' && produitsTva.size > 1) {
        const expectedCol = normalizeNumeroCompte(m.compteNumero);
        for (const pm of produitsTva.values()) {
          if (numerosCompteEgaux(pm.compteTvaCollectee, expectedCol)) {
            meta = pm;
            break;
          }
        }
      }
      const key = bucketKey(meta);
      if (!buckets.has(key)) buckets.set(key, emptyBucket(meta));
      const b = buckets.get(key);
      b.nbEcritures.add(eid);

      const isCollectee = isCompteInSet(num, collectee);
      const isDeductible = isCompteInSet(num, deductible);
      const netCol = round2((m.credit || 0) - (m.debit || 0));
      const netDed = round2((m.debit || 0) - (m.credit || 0));

      if (isCollectee && netCol !== 0) {
        if (num.startsWith('4452') || /intracom/i.test(m.libelleLigne || '')) {
          b.tvaCollecteeIntra = round2(b.tvaCollecteeIntra + netCol);
        } else {
          b.tvaCollectee = round2(b.tvaCollectee + netCol);
        }
      }
      if (isDeductible && netDed !== 0) {
        b.tvaDeductible = round2(b.tvaDeductible + netDed);
      }
    }

    // Legacy : répartir HT si une seule clé TVA sur l’écriture (déjà traité ci-dessus)
    const keysInEcriture = [
      ...new Set(
        tvaLines.map((m) => {
          let meta = inferTvaMetaFromLibelle(m.libelleLigne || m.libelle, codesTva);
          if (meta.code === 'INCONNU' && produitsTva.size === 1) {
            meta = [...produitsTva.values()][0];
          }
          return bucketKey(meta);
        }),
      ),
    ];
    if (keysInEcriture.length === 1 && keysInEcriture[0] !== 'INCONNU') {
      const b = buckets.get(keysInEcriture[0]);
      if (b) {
        if (g.htVentes > 0 && b.htVentes === 0) {
          b.htVentes = round2(b.htVentes + g.htVentes);
        }
        if (g.htAchats > 0) {
          b.htAchats = round2(b.htAchats + g.htAchats);
        }
      }
    }
  }

  const rows = [...buckets.values()]
    .map((b) => ({
      ...b,
      nbEcritures: b.nbEcritures.size,
      htImpliciteCollectee:
        b.taux > 0 ? round2(b.tvaCollectee / (b.taux / 100)) : 0,
      htImpliciteDeductible:
        b.taux > 0 ? round2(b.tvaDeductible / (b.taux / 100)) : 0,
      ecartCoherenceCollectee:
        b.taux > 0 && b.htVentes > 0
          ? round2(b.tvaCollectee - round2(b.htVentes * b.taux / 100))
          : null,
      ecartCoherenceDeductible:
        b.taux > 0 && b.htAchats > 0
          ? round2(b.tvaDeductible - round2(b.htAchats * b.taux / 100))
          : null,
    }))
    .sort((a, b) => (b.taux || 0) - (a.taux || 0));

  const inconnu = rows.find((r) => r.code === 'INCONNU');
  return {
    lignes: rows.filter((r) => r.code !== 'INCONNU'),
    nonVentile: inconnu || null,
    totalTvaCollectee: round2(rows.reduce((s, r) => s + r.tvaCollectee + r.tvaCollecteeIntra, 0)),
    totalTvaDeductible: round2(rows.reduce((s, r) => s + r.tvaDeductible, 0)),
  };
}

/** Lignes CA3 — montants théoriques (bases 70…/60… × taux). */
export function buildLignesCa3(ventilation, indicateurs) {
  const lignes = [];
  const tauxMap = [
    { taux: 20, caseBase: '01', caseTva: '02', libelle: 'Taux normal 20 %' },
    { taux: 10, caseBase: '03', caseTva: '04', libelle: 'Taux intermédiaire 10 %' },
    { taux: 5.5, caseBase: '5B', caseTva: '06', libelle: 'Taux réduit 5,5 %' },
    { taux: 2.1, caseBase: '07', caseTva: '08', libelle: 'Taux super-réduit 2,1 %' },
  ];

  let tvaTheoriqueTotale = 0;

  for (const tm of tauxMap) {
    const row = ventilation.lignes.find((r) => Math.abs((r.taux || 0) - tm.taux) < 0.01);
    const base = row?.htVentes || 0;
    const tvaTheo = base > 0 ? round2(base * tm.taux / 100) : 0;
    if (base > 0 || tvaTheo > 0) {
      lignes.push({
        case: tm.caseBase,
        libelle: `${tm.libelle} — base HT`,
        compta: base,
        type: 'base',
      });
      lignes.push({
        case: tm.caseTva,
        libelle: `${tm.libelle} — TVA théorique`,
        compta: tvaTheo,
        type: 'tva_collectee',
      });
      tvaTheoriqueTotale = round2(tvaTheoriqueTotale + tvaTheo);
    }
  }

  if (tvaTheoriqueTotale > 0) {
    lignes.push({
      case: '16',
      libelle: 'Total TVA brute due (théorique)',
      compta: tvaTheoriqueTotale,
      type: 'total_collectee',
      highlight: true,
    });
  }

  const tvaImmo = round2(indicateurs?.tvaDeductibleImmo ?? 0);
  let tvaDedTheo = 0;
  for (const row of ventilation.lignes) {
    if (row.htAchats > 0 && row.taux > 0) {
      tvaDedTheo = round2(tvaDedTheo + round2(row.htAchats * row.taux / 100));
    }
  }
  if (tvaDedTheo <= 0 && indicateurs?.achatsHt > 0) {
    tvaDedTheo = round2(indicateurs.achatsHt * 20 / 100);
  }

  if (tvaImmo > 0) {
    lignes.push({
      case: '19',
      libelle: 'TVA déductible sur immobilisations (théorique)',
      compta: tvaImmo,
      type: 'tva_deductible',
    });
  }
  const tvaBiensTheo = round2(Math.max(0, tvaDedTheo - tvaImmo));
  if (tvaBiensTheo > 0 || tvaDedTheo > 0) {
    lignes.push({
      case: '20',
      libelle: 'TVA déductible biens et services (théorique)',
      compta: tvaBiensTheo > 0 ? tvaBiensTheo : tvaDedTheo,
      type: 'tva_deductible',
    });
  }

  const totalDedTheo = round2(tvaImmo + (tvaBiensTheo > 0 ? tvaBiensTheo : tvaDedTheo));
  const net = round2(tvaTheoriqueTotale - totalDedTheo);
  if (net > 0) {
    lignes.push({
      case: '23',
      libelle: 'TVA nette due (théorique)',
      compta: net,
      type: 'net',
      highlight: true,
    });
  } else if (net < 0) {
    lignes.push({
      case: '27',
      libelle: 'Crédit de TVA (théorique)',
      compta: Math.abs(net),
      type: 'credit',
      highlight: true,
    });
  }

  return lignes;
}

/** Lignes CA12 (déclaration annuelle simplifiée). */
export function buildLignesCa12(ventilation, indicateurs) {
  const caHt = indicateurs?.caHt ?? 0;
  const achatsHt = indicateurs?.achatsHt ?? 0;
  const tvaBrute = ventilation.totalTvaCollectee;
  const tvaDed = ventilation.totalTvaDeductible;
  const net = round2(tvaBrute - tvaDed);

  return [
    {
      case: 'A1',
      libelle: 'Chiffre d’affaires HT (exercice)',
      compta: caHt,
      type: 'base',
    },
    {
      case: 'A2',
      libelle: 'Achats et charges HT (exercice)',
      compta: achatsHt,
      type: 'base',
    },
    {
      case: 'B1',
      libelle: 'Total TVA collectée',
      compta: tvaBrute,
      type: 'tva_collectee',
      highlight: true,
    },
    {
      case: 'B2',
      libelle: 'Total TVA déductible',
      compta: tvaDed,
      type: 'tva_deductible',
      highlight: true,
    },
    {
      case: 'C1',
      libelle: net >= 0 ? 'TVA nette due' : 'Crédit de TVA',
      compta: Math.abs(net),
      type: net >= 0 ? 'net' : 'credit',
      highlight: true,
    },
    {
      case: 'C2',
      libelle: 'Ventilation par taux (contrôle interne)',
      compta: ventilation.lignes.length,
      type: 'info',
      unite: 'lignes',
    },
  ];
}

/**
 * Rapproche théorique (bases HT) vs déclaré (comptes TVA 445…).
 * @param {object[]} lignesTheoriques
 * @param {Record<string, number>} montantsDeclare
 * @param {Record<string, number>} [correctionsManuelles]
 */
export function rapprocherDeclaration(lignesTheoriques, montantsDeclare = {}, correctionsManuelles = {}) {
  const declareFusion = mergeDeclareComptesEtManuel(montantsDeclare, correctionsManuelles);
  return (lignesTheoriques || []).map((l) => {
    const declRaw = declareFusion[l.case];
    const declNum =
      declRaw != null && declRaw !== '' && l.type !== 'info' ? round2(Number(declRaw)) : null;
    const ecart = declNum != null ? round2(l.compta - declNum) : null;
    return {
      ...l,
      declare: declNum,
      declareSource: correctionsManuelles[l.case] != null ? 'manuel' : 'comptes_tva',
      ecart,
      ok: ecart != null ? Math.abs(ecart) <= 2 : null,
    };
  });
}

/**
 * Construit le bloc rapprochement complet.
 * @param {string} formulaire FORMULAIRE_TVA.CA3 | CA12
 * @param {ReturnType<typeof analyserComptesTva>} analyseComptes
 * @param {Record<string, number>} [correctionsManuelles] surcharges optionnelles
 */
export function buildRapprochementFormulaire(
  formulaire,
  ventilation,
  indicateurs,
  analyseComptes,
  correctionsManuelles = {},
) {
  const lignesTheoriques =
    formulaire === FORMULAIRE_TVA.CA12
      ? buildLignesCa12(ventilation, indicateurs)
      : buildLignesCa3(ventilation, indicateurs);
  const montantsDeclare = buildMontantsDeclareDepuisComptes(
    formulaire,
    analyseComptes,
    ventilation,
    indicateurs,
  );

  const byCase = new Map(lignesTheoriques.map((l) => [l.case, l]));
  for (const [caseId, montant] of Object.entries(montantsDeclare)) {
    if (byCase.has(caseId) || montant == null || montant === 0) continue;
    byCase.set(caseId, {
      case: caseId,
      libelle: `Case ${caseId} — comptes TVA uniquement`,
      compta: 0,
      type: 'tva_collectee',
    });
  }

  const lignes = rapprocherDeclaration([...byCase.values()], montantsDeclare, correctionsManuelles);
  const avecEcart = lignes.filter(
    (l) => l.ecart != null && l.type !== 'info' && Math.abs(l.ecart) > 2,
  );
  return {
    formulaire,
    lignes,
    montantsDeclare,
    montantsDeclareComptes: montantsDeclare,
    nbEcarts: avecEcart.length,
    ecarts: avecEcart,
  };
}

/** Contrôles multi-taux par code TVA actif. */
export function buildControlesMultiTaux(ventilation, tolerance = 2) {
  const controles = [];
  for (const row of ventilation.lignes) {
    if (!row.taux || row.taux <= 0) continue;
    const parts = [];
    if (row.tvaCollectee > 0) {
      const attendu = row.htVentes > 0
        ? round2(row.htVentes * row.taux / 100)
        : round2(row.htImpliciteCollectee * row.taux / 100);
      const ecart = round2(row.tvaCollectee - attendu);
      const niveau =
        Math.abs(ecart) <= tolerance ? 'ok' : Math.abs(ecart) > tolerance * 5 ? 'error' : 'warn';
      parts.push({ sens: 'collectée', attendu, ecart, niveau, constate: row.tvaCollectee });
    }
    if (row.tvaDeductible > 0) {
      const attendu = row.htAchats > 0
        ? round2(row.htAchats * row.taux / 100)
        : round2(row.htImpliciteDeductible * row.taux / 100);
      const ecart = round2(row.tvaDeductible - attendu);
      const niveau =
        Math.abs(ecart) <= tolerance ? 'ok' : Math.abs(ecart) > tolerance * 5 ? 'error' : 'warn';
      parts.push({ sens: 'déductible', attendu, ecart, niveau, constate: row.tvaDeductible });
    }
    for (const p of parts) {
      controles.push({
        id: `multi-taux-${row.code}-${p.sens}`,
        type: 'multi-taux',
        niveau: p.niveau,
        titre: `${row.code} (${row.taux} %) — TVA ${p.sens}`,
        detail: `TVA ${p.sens} : ${p.constate} € — attendue : ${p.attendu} € — écart : ${p.ecart} €`,
        ecart: p.ecart,
        code: row.code,
        taux: row.taux,
      });
    }
  }
  if (ventilation.nonVentile) {
    const nv = ventilation.nonVentile;
    const total = round2(nv.tvaCollectee + nv.tvaDeductible);
    if (total > tolerance) {
      controles.push({
        id: 'multi-taux-non-ventile',
        type: 'multi-taux',
        niveau: 'warn',
        titre: 'TVA non ventilée par taux',
        detail: `TVA sans code identifiable dans le libellé : collectée ${nv.tvaCollectee} €, déductible ${nv.tvaDeductible} € — vérifiez les libellés « TVA x % — CODE ».`,
        ecart: total,
      });
    }
  }
  return controles;
}

/** TVA déductible sur immobilisations (44562…). */
export function tvaDeductibleImmo(mouvements) {
  let t = 0;
  for (const m of mouvements || []) {
    const num = digits(m.compteNumero);
    if (num.startsWith('44562') || num.startsWith('445620')) {
      t = round2(t + (m.debit || 0) - (m.credit || 0));
    }
  }
  return t;
}

function classerCompteTva(num) {
  const n = digits(num);
  if (n.startsWith('4452')) return 'collectee_intracom';
  if (n.startsWith('44571') || n.startsWith('4457')) return 'collectee';
  if (n.startsWith('44562')) return 'deductible_immo';
  if (n.startsWith('44566') || n.startsWith('4456')) return 'deductible';
  if (n.startsWith('44551') || n.startsWith('4455')) return 'a_decaisser';
  if (n.startsWith('4458')) return 'regularisation';
  if (n.startsWith('445')) return 'autre_tva';
  return null;
}

/**
 * Analyse directe des comptes TVA (classe 445…) sur la période.
 * Source des montants « Déclaré » pour le rapprochement CA3 / CA12.
 * @param {object[]} mouvements
 * @param {object} compta
 */
export function analyserComptesTva(mouvements, compta) {
  const codesTva = compta?.codesTva || [];
  const { collectee, deductible } = collectComptesTvaFromCodes(codesTva);
  const parCompte = new Map();
  const parTaux = new Map();

  let totalCollectee = 0;
  let totalCollecteeIntra = 0;
  let totalDeductible = 0;
  let totalDeductibleImmo = 0;
  let nbMouvementsTva = 0;

  const touchCompte = (num, m) => {
    const key = digits(num);
    if (!parCompte.has(key)) {
      parCompte.set(key, {
        compteNumero: m.compteNumero,
        libelle: m.libelleLigne || m.libelle,
        debit: 0,
        credit: 0,
        net: 0,
        nbLignes: 0,
        famille: classerCompteTva(key),
      });
    }
    const row = parCompte.get(key);
    row.debit = round2(row.debit + (m.debit || 0));
    row.credit = round2(row.credit + (m.credit || 0));
    row.net = round2(row.debit - row.credit);
    row.nbLignes += 1;
  };

  for (const m of mouvements || []) {
    const num = digits(m.compteNumero);
    const famille = classerCompteTva(num);
    if (!famille && !isCompteInSet(num, collectee) && !isCompteInSet(num, deductible)) {
      continue;
    }
    if (!num.startsWith('445') && !isCompteInSet(num, collectee) && !isCompteInSet(num, deductible)) {
      continue;
    }

    nbMouvementsTva += 1;
    touchCompte(num, m);

    const meta = inferTvaMetaFromLibelle(m.libelleLigne || m.libelle, codesTva);
    const tauxKey = bucketKey(meta);
    if (!parTaux.has(tauxKey)) {
      parTaux.set(tauxKey, emptyBucket(meta));
    }
    const bucket = parTaux.get(tauxKey);

    const isCol = famille === 'collectee' || famille === 'collectee_intracom' || isCompteInSet(num, collectee);
    const isDed =
      famille === 'deductible' ||
      famille === 'deductible_immo' ||
      isCompteInSet(num, deductible);
    const netCol = round2((m.credit || 0) - (m.debit || 0));
    const netDed = round2((m.debit || 0) - (m.credit || 0));

    if (isCol && netCol !== 0) {
      if (famille === 'collectee_intracom' || num.startsWith('4452')) {
        bucket.tvaCollecteeIntra = round2(bucket.tvaCollecteeIntra + netCol);
        totalCollecteeIntra = round2(totalCollecteeIntra + netCol);
      } else {
        bucket.tvaCollectee = round2(bucket.tvaCollectee + netCol);
        totalCollectee = round2(totalCollectee + netCol);
      }
      if (meta.taux > 0 && netCol > 0) {
        bucket.htImpliciteCollectee = round2(
          bucket.htImpliciteCollectee + netCol / (meta.taux / 100),
        );
      }
    }
    if (isDed && netDed !== 0) {
      bucket.tvaDeductible = round2(bucket.tvaDeductible + netDed);
      totalDeductible = round2(totalDeductible + netDed);
      if (famille === 'deductible_immo') {
        totalDeductibleImmo = round2(totalDeductibleImmo + netDed);
      }
      if (meta.taux > 0 && netDed > 0) {
        bucket.htImpliciteDeductible = round2(
          bucket.htImpliciteDeductible + netDed / (meta.taux / 100),
        );
      }
    }
  }

  const lignesParTaux = [...parTaux.values()]
    .filter((b) => b.code !== 'INCONNU' || b.tvaCollectee + b.tvaDeductible + b.tvaCollecteeIntra > 0)
    .map((b) => ({
      code: b.code,
      taux: b.taux,
      tvaCollectee: b.tvaCollectee,
      tvaCollecteeIntra: b.tvaCollecteeIntra,
      tvaDeductible: b.tvaDeductible,
      htImpliciteCollectee: round2(b.htImpliciteCollectee),
      htImpliciteDeductible: round2(b.htImpliciteDeductible),
    }))
    .sort((a, b) => (b.taux || 0) - (a.taux || 0));

  const tvaDeductibleBiens = round2(totalDeductible - totalDeductibleImmo);
  const totalCollecteeTtc = round2(totalCollectee + totalCollecteeIntra);
  const net = round2(totalCollecteeTtc - totalDeductible);

  return {
    parCompte: [...parCompte.values()].sort((a, b) =>
      String(a.compteNumero).localeCompare(String(b.compteNumero), 'fr'),
    ),
    parTaux: lignesParTaux,
    synthese: {
      totalCollectee: totalCollecteeTtc,
      totalCollecteeNormale: totalCollectee,
      totalCollecteeIntra,
      totalDeductible,
      totalDeductibleImmo,
      totalDeductibleBiens: tvaDeductibleBiens,
      net,
      credit: net < 0 ? Math.abs(net) : 0,
      netDue: net > 0 ? net : 0,
      nbMouvementsTva,
    },
  };
}

/**
 * Montants par case CA3 / CA12 issus de l’analyse des comptes TVA (445…).
 * @param {string} formulaire
 * @param {ReturnType<typeof analyserComptesTva>} analyseComptes
 * @param {object} ventilation
 * @param {object} indicateurs
 */
export function buildMontantsDeclareDepuisComptes(
  formulaire,
  analyseComptes,
  ventilation,
  indicateurs,
) {
  const decl = {};
  const ana = analyseComptes?.synthese || {};
  const parTaux = analyseComptes?.parTaux?.length
    ? analyseComptes.parTaux
    : ventilation?.lignes || [];

  if (formulaire === FORMULAIRE_TVA.CA12) {
    decl.A1 = indicateurs?.caHt ?? 0;
    decl.A2 = indicateurs?.achatsHt ?? 0;
    decl.B1 = ana.totalCollectee ?? ventilation?.totalTvaCollectee ?? 0;
    decl.B2 = ana.totalDeductible ?? ventilation?.totalTvaDeductible ?? 0;
    decl.C1 = ana.netDue > 0 ? ana.netDue : ana.credit ?? 0;
    return decl;
  }

  const tauxMap = [
    { taux: 20, caseBase: '01', caseTva: '02' },
    { taux: 10, caseBase: '03', caseTva: '04' },
    { taux: 5.5, caseBase: '5B', caseTva: '06' },
    { taux: 2.1, caseBase: '07', caseTva: '08' },
  ];

  for (const tm of tauxMap) {
    const row =
      parTaux.find((r) => Math.abs((r.taux || 0) - tm.taux) < 0.01) ||
      ventilation?.lignes?.find((r) => Math.abs((r.taux || 0) - tm.taux) < 0.01);
    if (!row) continue;
    const base =
      row.htImpliciteCollectee ||
      row.htVentes ||
      (row.taux > 0 && row.tvaCollectee
        ? round2(row.tvaCollectee / (row.taux / 100))
        : 0);
    const tva = row.tvaCollectee || 0;
    if (base > 0) decl[tm.caseBase] = round2(base);
    if (tva > 0) decl[tm.caseTva] = round2(tva);
  }

  if (ana.totalCollecteeIntra > 0) {
    decl['17'] = ana.totalCollecteeIntra;
  }

  decl['16'] = round2(ana.totalCollectee ?? ventilation?.totalTvaCollectee ?? 0);

  const immo = round2(ana.totalDeductibleImmo ?? indicateurs?.tvaDeductibleImmo ?? 0);
  const biens = round2(
    ana.totalDeductibleBiens ??
      (ana.totalDeductible ?? ventilation?.totalTvaDeductible ?? 0) - immo,
  );
  if (immo > 0) decl['19'] = immo;
  if (biens > 0) decl['20'] = biens;
  else if ((ana.totalDeductible ?? 0) > 0) decl['20'] = round2(ana.totalDeductible);

  const net = round2(
    (decl['16'] || 0) - (decl['19'] || 0) - (decl['20'] || 0),
  );
  if (net > 0) decl['23'] = net;
  else if (net < 0) decl['27'] = Math.abs(net);

  return decl;
}

/** Fusionne déclaration auto (comptes TVA) et éventuelles corrections manuelles. */
export function mergeDeclareComptesEtManuel(montantsComptes, manuel = {}) {
  const out = { ...(montantsComptes || {}) };
  for (const [k, v] of Object.entries(manuel || {})) {
    if (v != null && v !== '' && !Number.isNaN(Number(v))) {
      out[k] = round2(Number(v));
    }
  }
  return out;
}
