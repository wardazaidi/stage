# Routage SPA FINAXIS (React Router)

Document de référence pour le routeur public, le dashboard et le **registre des vues** (`src/config/viewRegistry.js`). Fichiers sources : `src/App.jsx`, `src/pages/Dashboard.jsx`, `src/components/DashboardLayout.jsx`, `viewRegistry.js`.

---

## 1. Routes publiques (`App.jsx`)

- `/` → `/login`
- `/login`, `/signup`, `/select-company` avec garde selon `isAuthenticated` / `hasSociete`
- `/dashboard/*` → `Dashboard.jsx` (protégé)
- `/seed-test-data` (outil dev)

**Alias pratiques (même logique de redirection) :** `/index.html`, `/login.html` → `/login` ; `/signup.html` → `/signup` ; `/seed-test-data.html` → `/seed-test-data`. Route catch-all `*` → `/login`.

---

## 2. Routes dashboard (`Dashboard.jsx`)

- **Layout parent :** `DashboardLayout` (sidebar modules, header HUB, modals).
- **Génération des routes :** boucle sur `Object.keys(VIEW_CONFIG).map(key => VIEW_CONFIG[key].path)` — une route par entrée du registre.
- **Rendu d’une vue :** `ViewPage` :
  - si l’id canonique est dans **`STATIC_VIEWS`** → élément synchrone (redirection ou iframe) ;
  - sinon si dans **`LAZY_VIEWS`** → composant **lazy** (variantes `configuration` / `gestion` pour `ViewFieldsAdminHubView`) ;
  - sinon → **`LegacyDashboardFrame`** avec `viewId` (fallback registre).
- **Suspense :** une seule frontière dans **`DashboardLayout`** autour de **`<Outlet />`** pour tous les chunks lazy des routes enfants.

**Redirections explicites :** `maSociete`, `dossierPermanent`, `dossierParametres`, `dossierAssociesVehicules`, `dossierOutilsAnalyse`, `annuaireSocietes` (+ query `tab` → participations / filiales).

**Fusion exercices :** routes `exerciceActions`, `exerciceCompletionIncomplete`, `gestionDonneesExercices` → `Navigate` vers `/dashboard/exercices?tab=...`.

---

## 3. Registre métier (`viewRegistry.js`)

- **`VIEW_CONFIG`** : ~40+ modules avec `title`, `icon`, `path`, `category`, `order`, `description`, parfois `sidebarHidden`.
- **`VIEW_MODULE_CATEGORY_ORDER` / `VIEW_MODULE_CATEGORY_LABELS`** : ordre d’affichage sidebar et catalogue « Modules ».
- **`NATIVE_ROUTE_VIEWS`** : liste des ids rendus en React (doit rester **alignée** avec les clés présentes dans **`LAZY_VIEWS`** et **`STATIC_VIEWS`** de `Dashboard.jsx`, hors fallback iframe seul).
- **`VIEW_PATH_ALIASES`** : anciens noms (`maSociete` → `maSocieteModules`, etc.).
- **Helpers :** `normalizeDashboardViewId`, `getDashboardModuleHref`, `isDashboardModuleNative`, `listViewModulesSorted`, etc.

---

## 4. Suite documentaire

Modules iframe « pont shell », liens de navigation typiques, risque registre / legacy : **`ANALYSE_COMPLETE.md`** (sections 2.4 à 2.5 et schéma §7).
