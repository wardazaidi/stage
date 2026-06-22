export function normalizeSiret(value) {
  return String(value || '').replace(/\D/g, '');
}

export function findSiretConflict(administrateurs, siretNorm) {
  for (const adm of Array.isArray(administrateurs) ? administrateurs : []) {
    const societes = Array.isArray(adm?.societes) ? adm.societes : [];
    for (const soc of societes) {
      if (!soc) continue;
      if (normalizeSiret(soc.siret) !== siretNorm) continue;
      return {
        adminId: adm?.id || null,
        adminUsername:
          adm?.username ||
          adm?.email ||
          adm?.identifiant ||
          adm?.login ||
          'compte inconnu',
        raisonSociale: String(soc.raisonSociale || '').trim() || 'société sans nom',
      };
    }
  }
  return null;
}
