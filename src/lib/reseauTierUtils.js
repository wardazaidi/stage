/** Complétude et utilitaires réseau — alignés sur dashboard.js (legacy). */

export function normSiret14(s) {
  const d = String(s || '').replace(/\D/g, '');
  return d.length >= 14 ? d.slice(0, 14) : d;
}

export function completenessEtablissement(etab) {
  if (!etab) return 0;
  const hasAnyData =
    (etab.denomination && String(etab.denomination).trim() !== '') ||
    (etab.numeroSIRET && String(etab.numeroSIRET).trim() !== '') ||
    (etab.siret && String(etab.siret).trim() !== '') ||
    (etab.adresse && String(etab.adresse).trim() !== '') ||
    (etab.ville && String(etab.ville).trim() !== '') ||
    (etab.activite && String(etab.activite).trim() !== '');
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

export function completenessParticipation(part) {
  if (!part) return 0;
  const hasAnyData =
    (part.societe != null && String(part.societe).trim() !== '') ||
    (part.siret != null && String(part.siret).trim() !== '') ||
    (part.siren != null && String(part.siren).trim() !== '') ||
    (part.forme != null && String(part.forme).trim() !== '') ||
    (part.role != null && String(part.role).trim() !== '') ||
    (part.pourcentageCapital != null && part.pourcentageCapital !== '');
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

export function isParticipationFilialeRole(part) {
  if (!part || part.role == null) return false;
  return String(part.role).toLowerCase().includes('filiale');
}

function etabSiretIdentity(e) {
  return normSiret14(e?.siret || e?.numeroSIRET || '');
}

/** Indicateurs « entre fiches » pour la vue Liens (même logique que initLiensEtablissementsView). */
export function computeEtablissementLiensIndicators(etabs, siretSocietePrincipalNorm) {
  const n = etabs.length;
  const identityByIdx = etabs.map((e) => etabSiretIdentity(e));
  const lienSiretToIndices = {};
  for (let ei = 0; ei < n; ei += 1) {
    const li = Array.isArray(etabs[ei]?.etablissementLiens) ? etabs[ei].etablissementLiens : [];
    for (let lj = 0; lj < li.length; lj += 1) {
      const sn = normSiret14(li[lj]?.siret);
      if (!sn || sn === '00000000000000') continue;
      if (!lienSiretToIndices[sn]) lienSiretToIndices[sn] = [];
      if (lienSiretToIndices[sn].indexOf(ei) === -1) lienSiretToIndices[sn].push(ei);
    }
  }
  const partageByIdx = {};
  Object.keys(lienSiretToIndices).forEach((sn) => {
    if (lienSiretToIndices[sn].length >= 2) {
      lienSiretToIndices[sn].forEach((ii) => {
        partageByIdx[ii] = true;
      });
    }
  });
  const croiseByIdx = {};
  for (let ia = 0; ia < n; ia += 1) {
    const liA = Array.isArray(etabs[ia]?.etablissementLiens) ? etabs[ia].etablissementLiens : [];
    const setA = {};
    for (let ka = 0; ka < liA.length; ka += 1) {
      const na = normSiret14(liA[ka]?.siret);
      if (na) setA[na] = true;
    }
    const idIa = identityByIdx[ia];
    for (let ib = 0; ib < n; ib += 1) {
      if (ib === ia) continue;
      const idIb = identityByIdx[ib];
      if (idIb && setA[idIb]) {
        croiseByIdx[ia] = true;
        break;
      }
      const liB = Array.isArray(etabs[ib]?.etablissementLiens) ? etabs[ib].etablissementLiens : [];
      for (let kb = 0; kb < liB.length; kb += 1) {
        if (idIa && normSiret14(liB[kb]?.siret) === idIa) {
          croiseByIdx[ia] = true;
          break;
        }
      }
      if (croiseByIdx[ia]) break;
    }
  }

  function estFicheSocietePrincipale(etab) {
    if (!siretSocietePrincipalNorm || siretSocietePrincipalNorm === '00000000000000') return false;
    const se = etabSiretIdentity(etab);
    return !!se && se === siretSocietePrincipalNorm;
  }

  return { identityByIdx, partageByIdx, croiseByIdx, estFicheSocietePrincipale };
}
