import { Navigate, useLocation } from 'react-router-dom';

/**
 * Ancienne route « Lier établissement » : fusionnée dans Liens des sociétés.
 * Les favoris / liens profonds redirigent en conservant l’état de navigation (indices, retour).
 */
export default function LierEtablissementSocieteView() {
  const { state } = useLocation();
  return <Navigate to="/dashboard/lierSiret" replace state={state} />;
}
