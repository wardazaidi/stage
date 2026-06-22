import { lazy, useEffect, useState } from 'react';
import { Routes, Route, Navigate, useSearchParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import DashboardLayout from '../components/DashboardLayout';
import LegacyDashboardFrame from '../components/LegacyDashboardFrame';
import {
  VIEW_CONFIG,
  DEFAULT_VIEW,
  normalizeDashboardViewId,
} from '../config/viewRegistry';
import { canAccessHubLiensSiretViews, LIENS_SIRET_DASHBOARD_MODULE_IDS } from '../lib/adminAccountsHub';

function DashboardHomeRedirect() {
  const navigate = useNavigate();
  const [showWait, setShowWait] = useState(true);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { resolveDashboardIndexTarget } = await import('../lib/finaxisRegistryNavigation.js');
        const target = await resolveDashboardIndexTarget();
        if (!cancelled) navigate(`/dashboard/${target}`, { replace: true });
      } catch {
        if (!cancelled) navigate(`/dashboard/${DEFAULT_VIEW}`, { replace: true });
      } finally {
        if (!cancelled) setShowWait(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [navigate]);
  if (!showWait) return null;
  return (
    <div className="p-4 text-muted" style={{ padding: 24, color: '#64748b', fontSize: 14 }}>
      Chargement du tableau de bord…
    </div>
  );
}

const MessagerieView = lazy(() => import('./MessagerieView'));
const AccesExterneView = lazy(() => import('./AccesExterneView'));
const HistoriqueView = lazy(() => import('./HistoriqueView'));
const HistoriqueModificationsAuditView = lazy(() => import('./HistoriqueModificationsAuditView'));
const SauvegardeView = lazy(() => import('./SauvegardeView'));
const DelaisParametresView = lazy(() => import('./DelaisParametresView'));
const ParametresHubView = lazy(() => import('./ParametresHubView'));
const CustomTitlesHubView = lazy(() => import('./CustomTitlesHubView'));
const ViewFieldsAdminHubView = lazy(() => import('./ViewFieldsAdminHubView'));
const AssociesView = lazy(() => import('./AssociesView'));
const JuridiqueView = lazy(() => import('./JuridiqueView'));
const SocialView = lazy(() => import('./SocialView'));
const FiscalView = lazy(() => import('./FiscalView'));
const ComptabiliteGeneraleView = lazy(() => import('./ComptabiliteGeneraleView'));
const ModulesNoticesView = lazy(() => import('./ModulesNoticesView'));
const EvolutionsRoadmapView = lazy(() => import('./EvolutionsRoadmapView'));
const AboutView = lazy(() => import('./AboutView'));
const DashboardAnalyticsView = lazy(() => import('./DashboardAnalyticsView'));
const StatisticsView = lazy(() => import('./StatisticsView'));
const WorkspaceAssignmentView = lazy(() => import('./WorkspaceAssignmentView'));
const VehiculesView = lazy(() => import('./VehiculesView'));
const EtablissementsView = lazy(() => import('./EtablissementsView'));
const ParticipationsView = lazy(() => import('./ParticipationsView'));
const FilialesView = lazy(() => import('./FilialesView'));
const EtatAvancementFichesView = lazy(() => import('./EtatAvancementFichesView'));
const LiensEtablissementsView = lazy(() => import('./LiensEtablissementsView'));
const LierSiretView = lazy(() => import('./LierSiretView'));
const LierEtablissementSocieteView = lazy(() => import('./LierEtablissementSocieteView'));
const ExercicesView = lazy(() => import('./ExercicesView'));
const GestionCommercialeView = lazy(() => import('./GestionCommercialeView'));
const TaxesImpotsView = lazy(() => import('./TaxesImpotsView'));
const FraisKilometriquesView = lazy(() => import('./FraisKilometriquesView'));
const NotesDeFraisView = lazy(() => import('./NotesDeFraisView'));
const DocumentsView = lazy(() => import('./DocumentsView'));
const DocumentsGenView = lazy(() => import('./DocumentsGenView'));
const WorkflowView = lazy(() => import('./WorkflowView'));
const CalendrierFiscalView = lazy(() => import('./CalendrierFiscalView'));
const CalendrierTachesView = lazy(() => import('./CalendrierTachesView'));
const DiagnosticView = lazy(() => import('./DiagnosticView'));
const DonneesIncompletesView = lazy(() => import('./DonneesIncompletesView'));
const CalculatriceView = lazy(() => import('./CalculatriceView'));
const ComparaisonView = lazy(() => import('./ComparaisonView'));
const ConnexionsHistoriqueView = lazy(() => import('./ConnexionsHistoriqueView'));
const AdministrationHubView = lazy(() => import('./AdministrationHubView'));
const GestionComptesHubView = lazy(() => import('./GestionComptesHubView'));
const UtilisateursMaSocieteView = lazy(() => import('./UtilisateursMaSocieteView'));
const ImportsEnAttenteView = lazy(() => import('./ImportsEnAttenteView'));
const ExportView = lazy(() => import('./ExportView'));
const ImportExcelView = lazy(() => import('./ImportExcelView'));

function RedirectExercicesTab({ tab }) {
  const qs = new URLSearchParams();
  if (tab && tab !== 'liste') qs.set('tab', tab);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return <Navigate to={`/dashboard/exercices${suffix}`} replace />;
}

/** Ancienne route /dashboard/annuaireSocietes (?tab= participations | filiales). */
function RedirectAnnuaireSocietes() {
  const [searchParams] = useSearchParams();
  const tab = searchParams.get('tab');
  if (tab === 'participations') return <Navigate to="/dashboard/participations" replace />;
  if (tab === 'filiales') return <Navigate to="/dashboard/filiales" replace />;
  return <Navigate to="/dashboard/etablissements" replace />;
}

/** Redirections synchrones (léger, pas de chunk dédié). */
const STATIC_VIEWS = {
  exerciceActions: <RedirectExercicesTab tab="actions" />,
  exerciceCompletionIncomplete: <RedirectExercicesTab tab="completude" />,
  gestionDonneesExercices: <RedirectExercicesTab tab="donnees" />,
  profile: <LegacyDashboardFrame viewId="profile" />,
};

/** Vues React chargées à la demande (code splitting). */
const LAZY_VIEWS = {
  messagerie: MessagerieView,
  accesExterne: AccesExterneView,
  historique: HistoriqueView,
  historiqueModifications: HistoriqueModificationsAuditView,
  sauvegarde: SauvegardeView,
  parametres: ParametresHubView,
  delaisParametres: DelaisParametresView,
  customTitles: CustomTitlesHubView,
  fieldsConfiguration: ViewFieldsAdminHubView,
  gestionChamps: ViewFieldsAdminHubView,
  associes: AssociesView,
  juridique: JuridiqueView,
  social: SocialView,
  fiscal: FiscalView,
  comptabiliteGenerale: ComptabiliteGeneraleView,
  maSocieteModules: ModulesNoticesView,
  evolutionsRoadmap: EvolutionsRoadmapView,
  about: AboutView,
  dashboardAnalytics: DashboardAnalyticsView,
  statistiques: StatisticsView,
  vehicules: VehiculesView,
  etablissements: EtablissementsView,
  participations: ParticipationsView,
  filiales: FilialesView,
  etatAvancementFiches: EtatAvancementFichesView,
  liensEtablissements: LiensEtablissementsView,
  lierSiret: LierSiretView,
  lierEtablissementSociete: LierEtablissementSocieteView,
  exercices: ExercicesView,
  gestionCommerciale: GestionCommercialeView,
  taxesImpots: TaxesImpotsView,
  fraisKilometriques: FraisKilometriquesView,
  notesDeFrais: NotesDeFraisView,
  documents: DocumentsView,
  documentsGen: DocumentsGenView,
  workflow: WorkflowView,
  calendrier: CalendrierFiscalView,
  calendrierTaches: CalendrierTachesView,
  diagnostic: DiagnosticView,
  donneesIncompletes: DonneesIncompletesView,
  calculatrice: CalculatriceView,
  comparaison: ComparaisonView,
  connexionsHistorique: ConnexionsHistoriqueView,
  administration: AdministrationHubView,
  gestionComptes: GestionComptesHubView,
  workspaceAssignment: WorkspaceAssignmentView,
  utilisateursMaSociete: UtilisateursMaSocieteView,
  importsEnAttente: ImportsEnAttenteView,
  export: ExportView,
  importExcel: ImportExcelView,
};

function ViewPage({ viewId }) {
  const { user } = useAuth();
  const canonical = normalizeDashboardViewId(viewId);
  if (LIENS_SIRET_DASHBOARD_MODULE_IDS.has(canonical) && !canAccessHubLiensSiretViews(user)) {
    return <Navigate to={`/dashboard/${DEFAULT_VIEW}`} replace />;
  }
  const staticEl = STATIC_VIEWS[canonical];
  if (staticEl !== undefined) return staticEl;
  const LazyComp = LAZY_VIEWS[canonical];
  if (LazyComp) {
    const variant =
      canonical === 'fieldsConfiguration'
        ? 'configuration'
        : canonical === 'gestionChamps'
          ? 'gestion'
          : undefined;
    return variant != null ? <LazyComp variant={variant} /> : <LazyComp />;
  }
  const view = VIEW_CONFIG[canonical] ? canonical : DEFAULT_VIEW;
  return <LegacyDashboardFrame viewId={view} />;
}

export default function Dashboard() {
  const viewPaths = Object.keys(VIEW_CONFIG).map((key) => VIEW_CONFIG[key].path);

  return (
    <Routes>
      <Route path="/" element={<DashboardLayout />}>
        <Route index element={<DashboardHomeRedirect />} />
        <Route path="maSociete" element={<Navigate to="/dashboard/maSocieteModules" replace />} />
        <Route path="dossierPermanent" element={<Navigate to="/dashboard/maSocieteModules" replace />} />
        <Route path="dossierParametres" element={<Navigate to="/dashboard/parametres" replace />} />
        <Route path="dossierAssociesVehicules" element={<Navigate to="/dashboard/associes" replace />} />
        <Route path="dossierOutilsAnalyse" element={<Navigate to="/dashboard/workflow" replace />} />
        <Route path="annuaireSocietes" element={<RedirectAnnuaireSocietes />} />
        {viewPaths.map((path) => (
          <Route
            key={path}
            path={path}
            element={<ViewPage viewId={path} />}
          />
        ))}
        <Route path="*" element={<Navigate to={`/dashboard/${DEFAULT_VIEW}`} replace />} />
      </Route>
    </Routes>
  );
}
