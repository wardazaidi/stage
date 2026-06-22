import { describe, expect, it } from 'vitest';
import {
  commitFournisseurSurLigne,
  filterFournisseurSuggestions,
  foldTiersSearchText,
  listFournisseurSuggestions,
  resolveFournisseurLibelle,
  scoreFournisseurSuggestion,
  tiersSearchTokens,
  validateLibelleTiersSaisie,
} from '../src/lib/comptabilite/fournisseurSaisie.js';

const comptaBase = {
  parametres: { compteFournisseur: '401000' },
  codesTva: [{ id: 'tva1', code: 'TVA20', taux: 20, actif: true }],
  auxiliairesTiers: {
    fournisseurs: {
      racine: '401',
      compteCollectif: '401000',
      entries: [
        {
          id: 'aux-edf',
          codeTiers: 'EDF',
          numero: '401EDF',
          nomTiers: 'EDF',
          libelle: 'EDF',
          actif: true,
          codeTvaId: 'tva1',
          compteContrepartie: '606100',
        },
      ],
    },
    clients: { racine: '411', entries: [] },
  },
  saisieAchats: [{ id: 'a1', fournisseur: 'FREE', statut: 'brouillard' }],
};

describe('fournisseurSaisie', () => {
  it('listFournisseurSuggestions — aux + saisie', () => {
    const list = listFournisseurSuggestions(comptaBase);
    expect(list.map((s) => s.norm)).toEqual(expect.arrayContaining(['EDF', 'FREE']));
  });

  it('resolveFournisseurLibelle — exact, numéro, préfixe unique', () => {
    expect(resolveFournisseurLibelle(comptaBase, 'edf').libelle).toBe('EDF');
    expect(resolveFournisseurLibelle(comptaBase, 'edf').kind).toBe('exact');
    expect(resolveFournisseurLibelle(comptaBase, '401EDF').libelle).toBe('EDF');
    expect(resolveFournisseurLibelle(comptaBase, 'ed').libelle).toBe('EDF');
    expect(resolveFournisseurLibelle(comptaBase, 'NOUVEAU').kind).toBe('new');
  });

  it('filterFournisseurSuggestions classe par pertinence', () => {
    const all = listFournisseurSuggestions(comptaBase);
    const f = filterFournisseurSuggestions(all, 'ed');
    expect(f[0]?.norm).toBe('EDF');
  });

  it('recherche sans accent, par code 401 et mots multiples', () => {
    const all = listFournisseurSuggestions(comptaBase);
    expect(foldTiersSearchText('Éléctricité')).toBe('ELECTRICITE');
    expect(filterFournisseurSuggestions(all, '401EDF')[0]?.norm).toBe('EDF');
    expect(filterFournisseurSuggestions(all, 'EDF')[0]?.norm).toBe('EDF');
    const tokens = tiersSearchTokens('401 edf');
    expect(tokens.length).toBeGreaterThan(1);
    const edf = all.find((s) => s.norm === 'EDF');
    expect(scoreFournisseurSuggestion(edf, '401 edf')).toBeGreaterThan(50);
  });

  it('resolveFournisseurLibelle via recherche forte', () => {
    expect(resolveFournisseurLibelle(comptaBase, '401EDF').libelle).toBe('EDF');
    expect(resolveFournisseurLibelle(comptaBase, 'ed').libelle).toBe('EDF');
  });

  it('libelleAuxiliaireCompte sans préfixe Fournisseur/Client', async () => {
    const { libelleAuxiliaireCompte, stripLibellePrefixTiers, nomTiersFromEntry } = await import(
      '../src/lib/comptabilite/comptabiliteAuxiliaires.js'
    );
    expect(libelleAuxiliaireCompte('fournisseur', 'EDF', 'EDF')).toBe('EDF');
    expect(libelleAuxiliaireCompte('client', 'ACME', 'ACME')).toBe('ACME');
    expect(stripLibellePrefixTiers('Fournisseur EDF')).toBe('EDF');
    expect(stripLibellePrefixTiers('Client ACME')).toBe('ACME');
    expect(
      nomTiersFromEntry({ libelle: 'Fournisseur EDF', nomTiers: '' }),
    ).toBe('EDF');
  });

  it('validateLibelleTiersSaisie — requis, générique, ambigu', () => {
    expect(validateLibelleTiersSaisie('').valid).toBe(false);
    expect(validateLibelleTiersSaisie('DIVERS').valid).toBe(false);
    expect(validateLibelleTiersSaisie('A').valid).toBe(false);
    expect(validateLibelleTiersSaisie('EDF', comptaBase).valid).toBe(true);
    const comptaAmbigu = {
      ...comptaBase,
      auxiliairesTiers: {
        ...comptaBase.auxiliairesTiers,
        fournisseurs: {
          ...comptaBase.auxiliairesTiers.fournisseurs,
          entries: [
            ...comptaBase.auxiliairesTiers.fournisseurs.entries,
            {
              id: 'aux-frais',
              codeTiers: 'FRAIS',
              numero: '401FRAIS',
              nomTiers: 'FRAIS',
              libelle: 'FRAIS',
              actif: true,
              codeTvaId: 'tva1',
            },
          ],
        },
      },
    };
    const ambigu = validateLibelleTiersSaisie('FR', comptaAmbigu);
    expect(ambigu.valid).toBe(false);
    expect(ambigu.error).toMatch(/liste/i);
  });

  it('resolveFournisseurLibelle rejette un libellé invalide', () => {
    expect(resolveFournisseurLibelle(comptaBase, 'DIVERS').ok).toBe(false);
  });

  it('commitFournisseurSurLigne crée un auxiliaire et remplit la ligne', () => {
    const compta = {
      ...comptaBase,
      saisieAchats: [{ id: 'a2', fournisseur: '', statut: 'brouillard', codeTvaId: 'tva1' }],
    };
    const r = commitFournisseurSurLigne(compta, 0, 'ORANGE', {});
    expect(r.ok).toBe(true);
    expect(r.result.created).toBe(true);
    expect(r.compta.saisieAchats[0].fournisseur).toBe('ORANGE');
    expect(r.compta.saisieAchats[0].compteFournisseurAux).toMatch(/^401/);
  });
});
