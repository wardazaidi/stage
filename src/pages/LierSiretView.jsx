import LiensEtablissementsView from './LiensEtablissementsView';

/**
 * Vue dédiée à l’assistant de liaison SIRET entre fiches du dossier (tableau + panneau Lier).
 * Réutilise la même logique que « Liens des sociétés » avec un habillage centré sur l’action de liaison.
 */
export default function LierSiretView() {
  return <LiensEtablissementsView variant="lierFocus" />;
}
