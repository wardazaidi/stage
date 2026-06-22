/**
 * Taux de complétude par entité — alignés sur dashboard.js (calculerCompletude*).
 */

/** @param {Record<string, unknown>} etab */
export function completenessEtablissement(etab) {
  if (!etab) return 0;
  const hasAnyData =
    (etab.denomination && String(etab.denomination).trim() !== '')
    || (etab.numeroSIRET && String(etab.numeroSIRET).trim() !== '')
    || (etab.siret && String(etab.siret).trim() !== '')
    || (etab.adresse && String(etab.adresse).trim() !== '')
    || (etab.ville && String(etab.ville).trim() !== '')
    || (etab.activite && String(etab.activite).trim() !== '');
  if (!hasAnyData) return 0;
  const siretVal = etab.numeroSIRET || etab.siret || '';
  const champs = [
    etab.denomination,
    siretVal,
    etab.adresse,
    etab.codePostal,
    etab.ville,
    etab.telephone,
    etab.email,
    etab.activite,
  ];
  const remplis = champs.filter((c) => c && c !== '').length;
  return champs.length > 0 ? Math.round((remplis / champs.length) * 100) : 0;
}

/** @param {Record<string, unknown>} part */
export function completenessParticipation(part) {
  if (!part) return 0;
  const hasAnyData =
    (part.societe != null && String(part.societe).trim() !== '')
    || (part.siret != null && String(part.siret).trim() !== '')
    || (part.siren != null && String(part.siren).trim() !== '')
    || (part.forme != null && String(part.forme).trim() !== '')
    || (part.role != null && String(part.role).trim() !== '')
    || (part.pourcentageCapital != null && part.pourcentageCapital !== '');
  if (!hasAnyData) return 0;
  const champs = [
    part.societe,
    part.forme,
    part.siren,
    part.siret,
    part.pourcentageCapital,
    part.role,
  ];
  const remplis = champs.filter((c) => c !== null && c !== undefined && c !== '').length;
  return champs.length > 0 ? Math.round((remplis / champs.length) * 100) : 0;
}

/** @param {Record<string, unknown>} associe */
export function completenessAssocie(associe) {
  if (!associe) return 0;
  const raw = associe;
  const isMorale = (raw.typeAssocie || associe.typeAssocie) === 'morale';

  const identiteRemplie = isMorale
    ? !!(
      `${raw.societeDenomination ?? associe.societeDenomination ?? ''}`.trim()
      || `${raw.societeSIRET ?? associe.societeSIRET ?? ''}`.replace(/\s/g, '')
    )
    : !!(
      `${raw.nom ?? associe.nom ?? ''}`.trim()
      && `${raw.prenom ?? associe.prenom ?? ''}`.trim()
    );

  const dateEntreeVal = raw.dateEntree ?? associe.dateEntree;
  const dateEntreeRemplie = dateEntreeVal !== null && dateEntreeVal !== undefined && dateEntreeVal !== '';

  const emailVal = raw.email ?? associe.email;
  const emailRemplie = !!(emailVal && (typeof emailVal === 'string' ? emailVal.trim() : String(emailVal)));

  const nbParts = parseInt(raw.nombreParts ?? associe.nombreParts, 10) || 0;
  const mtParts = parseFloat(raw.montantParts ?? associe.montantParts) || 0;
  const pctCap = parseFloat(raw.pourcentageCapital ?? associe.pourcentageCapital) || 0;
  const valTot = parseFloat(raw.valeurTotaleParts ?? associe.valeurTotaleParts) || 0;
  const participationRemplie = nbParts > 0 || mtParts > 0 || pctCap > 0 || valTot > 0;

  const obligatoiresTotal = isMorale ? 3 : 4;
  let obligatoiresRemplis = (identiteRemplie ? 1 : 0) + (dateEntreeRemplie ? 1 : 0) + (participationRemplie ? 1 : 0);
  if (!isMorale) obligatoiresRemplis += emailRemplie ? 1 : 0;

  const inclureIdConjoint = raw.renseignerIdConjoint !== false;
  const champsOptionnels = [
    raw.dateNaissance ?? associe.dateNaissance,
    raw.lieuNaissance ?? associe.lieuNaissance,
    raw.nationalite ?? associe.nationalite,
    raw.adresse ?? associe.adresse,
    raw.codePostal ?? associe.codePostal,
    raw.ville ?? associe.ville,
    pctCap,
    parseFloat(raw.pourcentageDroitsVote ?? associe.pourcentageDroitsVote) || 0,
  ];
  if (inclureIdConjoint) {
    champsOptionnels.push(
      raw.typePieceIdentite ?? associe.typePieceIdentite,
      raw.numeroPieceIdentite ?? associe.numeroPieceIdentite,
      raw.expirationPieceIdentite ?? associe.expirationPieceIdentite,
      raw.regimeMatrimonial ?? associe.regimeMatrimonial,
      raw.conjointNom ?? associe.conjointNom,
      raw.conjointPrenom ?? associe.conjointPrenom
    );
  }
  if (isMorale) {
    champsOptionnels.push(
      raw.societeDenomination ?? associe.societeDenomination,
      raw.societeForme ?? associe.societeForme,
      raw.societeSIREN ?? associe.societeSIREN
    );
  }
  const optionnelsRemplis = champsOptionnels.filter(
    (c) => c !== null && c !== undefined && c !== '' && (typeof c !== 'number' || c > 0)
  ).length;
  const optionnelsTotal = champsOptionnels.length;

  const tauxObligatoires = obligatoiresTotal > 0 ? (obligatoiresRemplis / obligatoiresTotal) * 70 : 0;
  const tauxOptionnels = optionnelsTotal > 0 ? (optionnelsRemplis / optionnelsTotal) * 30 : 0;
  return Math.min(100, Math.round(tauxObligatoires + tauxOptionnels));
}

export function averageCompleteness(items, fn) {
  if (!Array.isArray(items) || items.length === 0) return 0;
  const sum = items.reduce((acc, it) => acc + (Number(fn(it)) || 0), 0);
  return Math.round(sum / items.length);
}
