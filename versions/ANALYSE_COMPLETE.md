# Analyse complète du code FINAXIS (WARDA) — architecture, vues, performances

**Date :** 12 mai 2026  
**Version package :** `finaxis-react@20.50.0`  
**Stack :** React 18, React Router 6, Vite 5, Express + PostgreSQL (`server/`), couche legacy `js/` + `dashboard.html`.

### Changelog (ce document)

- **12 mai 2026** — **Version produit v20.50** (`package.json` **20.50.0**, `app-brand.js`, header HUB, changelog « À propos » + section legacy `dashboard.js`). **Marque** : `js/core/app-brand.js` impose la version du build (`DEFAULTS.APP_VERSION`) ; si `localStorage` (`__finaxis_brand_v1__`) contenait une ancienne `APP_VERSION`, elle est corrigée au chargement et lors des prochains `setBrandConfig` (libellés personnalisables, version toujours alignée sur le déploiement).
- **12 mai 2026** — **Version produit v20.31** (`package.json` **20.31.0**, `app-brand.js`, header HUB, changelog « À propos » + section legacy `dashboard.js`).
- **12 mai 2026** — **Version produit v20.30** (`package.json` **20.30.0**, `app-brand.js`, header HUB, changelog « À propos » + section legacy `dashboard.js`).
- **12 mai 2026** — Prise en compte du **code splitting** du dashboard (`React.lazy`, `LAZY_VIEWS` / `STATIC_VIEWS` dans `Dashboard.jsx`, `Suspense` autour de `<Outlet />` dans `DashboardLayout.jsx`) ; sections §1.3, §2, §3.2, §4.1, §6, §7, §8.1 et risques registre révisés en conséquence. Détail routage : **`versions/ROUTAGE_SPA_FINAXIS.md`**.
- **12 mai 2026** — **Modularisation `storageKeys` phase 4** : `storageHubExercice.js` (exercices, tranches juridique / social / fiscal, liens SIRET), `storageHubAdminAccounts.js` (titres custom, comptes admin hub, switch session) ; ré-exports inchangés depuis `storageKeys.js` ; §1.2, §3.3, §6, §8.2.
- **12 mai 2026** — **Routage SPA** : §2.1–2.3 (routes + registre `viewRegistry`) déplacés vers **`versions/ROUTAGE_SPA_FINAXIS.md`** ; renvoi depuis **`ANALYSE_COMPLETE.md`** §2.1 et §3.2 allégé.
- **12 mai 2026** — **Modularisation `storageKeys` phase 3** : `storageSession.js` (`getSession`, `createSession`, `logout`, `resetAllData`, société courante) ; §1.2, §3.3, §6, §8.2.
- **12 mai 2026** — **Modularisation `storageKeys` phase 2** : `storageLayer.js` (get/set cache + local), `storageAdminAccounts.js`, `bindStorageSessionGetter` ; §1.2, §3.3, §6, §8.2.
- **12 mai 2026** — **Modularisation `storageKeys` (phase 1)** : `src/lib/storage/` (`storageConstants`, `siretUtils`, `hubExercisePeriods`) ; §1.2, §3.3, §6.

---

## 1. Vue d’ensemble de l’architecture

### 1.1 Deux mondes applicatifs couplés

| Couche | Emplacement | Rôle |
|--------|-------------|------|
| **Shell React** | `src/` (`App.jsx`, `main.jsx`, pages, composants) | Auth, routes `/login`, `/dashboard/*`, HUB (header + sidebar), vues « natives ». |
| **Dossier legacy** | `js/`, `dashboard.html` | Ancien tableau de bord chargé dans une **iframe** (`LegacyDashboardFrame.jsx`) pour les modules non migrés. |
| **Pont navigation** | `postMessage` `FINAXIS_NAV` + `?view=` sur `dashboard.html` | Synchronise l’URL React avec `window.showView()` côté legacy. |
| **API persistance** | `server/index.js` | KV PostgreSQL, rate limiting, CORS, services métier (ex. gestion commerciale `gcCommercialService.js`). |
| **Scripts core non bundlés** | `js/core/` copiés vers `dist/js/core/` (plugin Vite) | `app-brand.js`, `EspaceSessionBus.js`, `finaxis-api-circuit.js` — `finaxis-api-circuit` réutilise désormais `window.FinaxisApiCircuit` du parent (bundle `src/lib/finaxisApiCircuit.js`) quand l’iframe est sous le shell React ; fallback local inchangé si ouverture isolée. |

**Conséquence :** la dette principale est la **duplication de vérité** entre `src/config/viewRegistry.js` (React) et `js/dashboard/view-router.js` (registre legacy `VIEW_REGISTRY`). Toute nouvelle vue doit être alignée des deux côtés tant que l’iframe subsiste.

### 1.2 Flux de données et session

1. **`main.jsx`** : purge `localStorage` si l’origine change (`purgeLocalStorageIfOriginChanged` dans `src/bootstrap/shellRuntime.js`) ; `startFinaxisClient` appelle `bootstrapFinaxisApiData(VITE_API_URL)` avant/après le premier rendu selon la présence de l’URL API.
2. **`AuthContext.jsx`** : session + société inchangées ; les abonnements `finaxis:apiCacheReady`, `finaxis:dataSaved` et `storage` sont extraits dans **`src/contexts/useAuthFinaxisBridge.js`** (délégation HUB toujours dans **`hubManager.js`**).
3. **`storageKeys.js`** : façade stable ; **`storage/storageLayer.js`** (lecture/écriture cache + local, **`bindStorageSessionGetter`** → `getSession`) ; **`storageAdminAccounts.js`** ; **`storageSession.js`** ; **`storageHubExercice.js`** / **`storageHubAdminAccounts.js`** (mutations hub exercices + admin, ré-exportées par `storageKeys.js`). Auth (`authenticate`, `ensureSuperAdmin`, …) et persistance sociétés / non hub restent dans **`storageKeys.js`**. Suite possible : scinder encore le hub exercice par sous-domaine ou tests Vitest ciblés.
4. **Événements globaux** : noms et dispatch centralisés dans **`src/lib/finaxisEvents.js`** (`FINAXIS_EVENT`, `dispatchFinaxisApiCacheReady` utilisé par `apiDataLoader.js` ; `societeHubSync.dispatchFinaxisDataSaved` délègue au même module).

### 1.3 Couche « shell » (`src/shell/`) — migration amorcée

- **`legacyBridge.js`** : constante `LEGACY_HUB_NAV_MESSAGE_TYPE` (`FINAXIS_NAV`) et `postFinaxisNavToLegacyIframe` — contrat unique avec `dashboard.js` (listener documenté ligne ~5975).
- **`Dashboard.jsx`** : résolution explicite par id canonique — **`LAZY_VIEWS`** (`React.lazy` + import dynamique des pages natives), **`STATIC_VIEWS`** (redirections `Navigate` + entrées **`LegacyDashboardFrame`** pour les 5 modules iframe) ; le reste bascule sur `LegacyDashboardFrame` via le fallback `ViewPage`. **`DashboardLayout.jsx`** enveloppe **`<Outlet />`** dans **`Suspense`** (fallback « Chargement… »).
- **Bootstrap** : `EspaceSessionBus.js` est importé depuis `main.jsx` (bundle Vite) ; `index.html` ne charge plus ce script en doublon (la marque `app-brand` reste en script synchrone pour le titre avant le module).
- **Circuit API** : `main.jsx` expose `window.FinaxisApiCircuit` depuis `finaxisApiCircuit.js` ; l’iframe `dashboard.html` évite la double implémentation lorsque le parent est la SPA (voir `js/core/finaxis-api-circuit.js`).
- **Serveur** : `server/index.js` assemble désormais `middleware/base.js`, `routes/storageRoutes.js`, `routes/businessRoutes.js`, `db/ensureTables.js`, `config.js`, `pool.js`, etc.

---

## 2. Routage et liens entre vues / modules

### 2.1 à 2.3 — Routes et registre (`App.jsx`, `Dashboard.jsx`, `viewRegistry.js`)

Le détail des routes publiques et dashboard (§2.1–2.2) et du **registre métier** `VIEW_CONFIG`, `NATIVE_ROUTE_VIEWS`, alias et helpers (§2.3) est maintenu dans **`versions/ROUTAGE_SPA_FINAXIS.md`**.

### 2.4 Modules « pont shell » (iframe legacy déclarée dans React)

Les routes **export**, **import Excel**, **imports en attente** et **profil** sont enregistrées dans **`STATIC_VIEWS`** / `NATIVE_ROUTE_VIEWS` avec `legacyIframe: true` dans `VIEW_CONFIG` : le **shell React** choisit explicitement `LegacyDashboardFrame` ; le catalogue « Modules » continue de les classer comme **rendu iframe** via `isDashboardModuleNative()`. **`utilisateursMaSociete`** est une **vue React native** (`UtilisateursMaSocieteView.jsx`, `LAZY_VIEWS`) ; le legacy `dashboard.html` conserve encore l’ancienne vue pour cohérence si l’iframe est ouverte seule.

Les vues uniquement legacy sans entrée dédiée au shell continuent d’utiliser le fallback `ViewPage` → `LegacyDashboardFrame`.

### 2.5 Liens navigation typiques

| Source | Cible / mécanisme |
|--------|-------------------|
| `DashboardModuleSidebar` | `getDashboardModuleHref(id)` → `/dashboard/:path` |
| `DashboardLayout` (raison sociale) | `navigate('/dashboard/juridique')` + sync iframe si besoin |
| Legacy `showView` / URL `?view=` | Doit correspondre aux **paths** de `VIEW_CONFIG` |
| `view-router.js` (legacy) | `VIEW_REGISTRY` : `init`, `loadScripts`, `alwaysReinit` — **parallèle** au routeur React |

**Risque :** une vue ajoutée uniquement dans `VIEW_CONFIG` sans entrée dans **`LAZY_VIEWS`**, **`STATIC_VIEWS`** ni fallback legacy valide tombe en iframe ; si le legacy ne l’expose pas, comportement incorrect.

---

## 3. Relations entre modules à renforcer (cohérence, dette)

### 3.1 Double registre vues

- **Fichiers :** `src/config/viewRegistry.js` ↔ `js/dashboard/view-router.js`
- **Amélioration :** générer ou valider par script (CI) que chaque `VIEW_CONFIG.id` a une stratégie legacy connue OU est native ; éviter les divergences `init` vs composant React.

### 3.2 `Dashboard.jsx` : code splitting dashboard

- **Réalisé :** même architecture que **`versions/ROUTAGE_SPA_FINAXIS.md`** (`LAZY_VIEWS` / `STATIC_VIEWS`, `Suspense` sur l’`Outlet`).
- **Poursuite possible :** fusionner certains lazy en **routes par groupe métier** (moins de requêtes HTTP, chunks plus gros) si les mesures Web Vitals le justifient ; précharger à la navigation sidebar les vues les plus fréquentes (`preload()` ou lien `modulepreload`).

### 3.3 `storageKeys.js` — modularisation (phases 1 à 4)

- **Rôle inchangé :** auth (`authenticate`, `ensureSuperAdmin`, …), sociétés, helpers non hub ; événement **`finaxis:dataSaved`** déclenché depuis les modules de persistance hub via **`dispatchFinaxisDataSavedEvent()`** (ex. **`storageHubExercice.js`**).
- **Phase 1 :** `storageConstants.js`, `siretUtils.js`, `hubExercisePeriods.js`.
- **Phase 2 :** **`storageLayer.js`** (`getStored`, `getRawItem`, `safeLocalSet`, `setStored`, circuit API) ; **`bindStorageSessionGetter(() => getSession())`** en fin de `storageKeys.js`. **`storageAdminAccounts.js`** (`getAdminAccounts`, `persistAdminAccountsPayload`).
- **Phase 3 :** **`storageSession.js`** — `getSession`, `createSession`, `logout`, `resetAllData` + constante **`ALL_APP_KEYS`** ; société active **`setSocieteSession`**, **`clearSocieteSession`**, **`getCurrentSocieteCode`** ; ré-import du circuit Finaxis uniquement dans ce module (retiré de `storageKeys.js` pour ces flux).
- **Phase 4 :** **`storageHubExercice.js`** — snapshot exercices, création / meta / suppression, blocs juridique (associés, véhicules, établissements, participations, liens SIRET), social, fiscal ; **`storageHubAdminAccounts.js`** — historique connexions hub, titres modules, CRUD admin hub, **`hubSwitchAdministrateurSession`**. Les consommateurs importent toujours depuis **`storageKeys.js`** (ré-exports).
- **Suite :** tests Vitest sur `storageSession` / `storageLayer` / chemins hub ; éventuel découpage fin du hub exercice (fichiers par domaine) si la taille du module gêne la revue.

### 3.4 Couplage global `window`

- `EspaceSessionBus`, `__FINAXIS_API_CACHE__`, `__APP_BRAND__`, écouteurs `finaxis:*`.
- **Amélioration :** encapsuler dans un module « runtime bridge » typé/documenté ; préparer une future suppression du bus si tout est React.

### 3.5 Circuit API (`finaxis-api-circuit` / `finaxisApiCircuit.js`)

- **Avant** : logique dupliquée entre `src/lib/finaxisApiCircuit.js` et `js/core/finaxis-api-circuit.js`.
- **Maintenant** : la SPA définit `window.FinaxisApiCircuit` depuis le module bundlé (`src/main.jsx`) ; dans l’iframe HUB, `js/core/finaxis-api-circuit.js` réutilise l’objet parent quand c’est possible, sinon conserve l’implémentation locale (ouverture isolée de `dashboard.html`).

### 3.6 Backend `server/`

- **`index.js`** : point d’entrée court (assemblage middleware + routes + `ensureTables`).
- **Routes** : `server/routes/storageRoutes.js` (KV /api/storage*), `server/routes/businessRoutes.js` (reste de l’API). Pour aller plus loin : scinder `businessRoutes.js` par domaine (sociétés, exercices, notifications, accès externes).

---

## 4. Performance — constats et pistes

### 4.1 Bundle et chargement

| Sujet | Constats | Piste |
|-------|-----------|--------|
| Code splitting dashboard | **`React.lazy`** sur les vues natives dans `Dashboard.jsx` ; chunks séparés au build Vite ; **`Suspense`** sur l’`Outlet` du layout. | Affiner par **groupe de routes** ou **préchargement** au survol / ouverture sidebar si besoin. |
| `Dashboard.jsx` | Lazy par vue + `STATIC_VIEWS` / `LAZY_VIEWS` | Garder l’alignement avec `NATIVE_ROUTE_VIEWS` ; documenter toute nouvelle route native. |
| CSS global | `styles.css`, `theme-modern.css`, `native-views.css` | Purge / scoping si taille importante ; mesurer avec build Vite. |
| Iframe legacy | Chargement HTML + JS non bundlé complet | Migrer module par module vers React pour retirer le coût iframe + double runtime. |

### 4.2 Réseau et API

| Sujet | Constats | Piste |
|-------|-----------|--------|
| `apiDataLoader.js` | Snapshot sessionStorage, retries, circuit breaker | Déjà solide ; vérifier taille max snapshot (`MAX_SNAPSHOT_CHARS`). |
| Badge notifications | Polling **60 s** dans `DashboardLayout` | WebSocket ou SSE si dispo ; ou `visibilitychange` pour pauser en arrière-plan. |
| `bootstrapFinaxisApiData` | Bloque `render` jusqu’à stratégie définie dans le module | Garder un shell minimal + indicateur de chargement si latence API élevée. |

### 4.3 Calculs UI

| Sujet | Constats | Piste |
|-------|-----------|--------|
| Complétion HUB | `computeHubGlobalCompletionBreakdown` sur événements + deps | `useMemo` / worker si calculs lourds sur gros dossiers. |
| Re-renders layout | Nombreux `useState` / `useEffect` dans `DashboardLayout` | Découper sous-composants mémoïsés (`memo`) ; context léger pour header seul. |

### 4.4 Strict Mode

- `React.StrictMode` en dev double certains effets — normal ; attention aux effets avec appels API non idempotents.

### 4.5 Build Vite

- `strictPort: true` sur 5176 — bon pour la cohérence des origines avec `purgeLocalStorageIfOriginChanged` (`shellRuntime.js`, appel depuis `main.jsx`).

---

## 5. Inventaire rapide des dossiers clés

| Dossier | Rôle |
|---------|------|
| `src/pages/` | Vues écran (47 fichiers `.jsx` dont `Dashboard.jsx`). |
| `src/components/` | Layout HUB, iframe legacy, sidebar, modals, utilitaires UI. |
| `src/lib/` | Logique métier partagée, stockage, API, notifications, moteurs (fiscal, comparaison, …). |
| `src/config/` | `viewRegistry.js`, `appBrand.js`. |
| `src/contexts/` | Auth. |
| `js/` | Legacy dashboard, services, exercices, notifications, etc. |
| `server/` | API Express + Prisma/pg selon usage réel du projet. |
| `tests/` | Vitest (config dans `vite.config.js`). |

---

## 6. Synthèse des priorités recommandées

1. **Alignement registres** : garde-fou automatisé `viewRegistry` ↔ `view-router.js` ↔ `LAZY_VIEWS` / `STATIC_VIEWS`.
2. **Code splitting** : **livré** — `React.lazy` + `LAZY_VIEWS` / `STATIC_VIEWS` dans `Dashboard.jsx`, **`Suspense`** autour de **`<Outlet />`** dans `DashboardLayout.jsx` (fallback utilisateur). Poursuite optionnelle : regroupement de chunks ou préchargement ciblé.
3. **Modulariser `storageKeys.js`** : **phases 1 à 4 livrées** — `src/lib/storage/` (constantes, SIRET, périodes, **layer**, **adminAccounts**, **session + reset**, **`storageHubExercice`**, **`storageHubAdminAccounts`**) + façade `storageKeys.js` ; suite : tests et découpage optionnel du hub exercice.
4. **Réduire l’iframe** : migrer `export`, `importExcel`, `importsEnAttente`, `profile` en React pour un seul modèle de navigation (**`utilisateursMaSociete`** : vue native `UtilisateursMaSocieteView.jsx`).
5. **Notifications** : remplacer ou compléter le polling par événements push ou refresh ciblé après mutations.
6. **Refactor serveur** : `server/index.js` réduit — routes dans `server/routes/*`, middleware dans `server/middleware/base.js`, pool et config dédiés ; poursuivre le découpage fin (notifications / accès externes en fichiers séparés) si besoin.

---

## 7. Schéma des liens (simplifié)

```mermaid
flowchart TB
  subgraph react [React Router]
    App[App.jsx]
    Dash[Dashboard.jsx]
    Layout[DashboardLayout + Suspense]
    Native[Pages LAZY_VIEWS]
    Legacy[LegacyDashboardFrame / STATIC_VIEWS]
  end
  subgraph legacy [dashboard.html + js/]
    VR[view-router.js]
    DM[dataManager / scripts vues]
  end
  subgraph data [Données]
    SK[storageKeys.js]
    API[apiDataLoader + fetch API]
    PG[(PostgreSQL)]
  end
  App --> Dash
  Dash --> Layout
  Layout --> Native
  Layout --> Legacy
  Legacy -->|postMessage FINAXIS_NAV| VR
  VR --> DM
  Native --> SK
  DM --> SK
  SK --> API
  API --> PG
```

---

## 8. Futures évolutions (feuille de route)

Cette section prolonge la synthèse (§6) avec une vision **court / moyen / long terme** et des axes transverses. Les jalons dépendront des priorités métier et de la capacité d’équipe.

### 8.1 Court terme (quelques sprints)

- **Fiabilisation des registres** : script ou test Vitest qui vérifie l’alignement `VIEW_CONFIG` ↔ `LAZY_VIEWS` / `STATIC_VIEWS` ↔ `NATIVE_ROUTE_VIEWS` ↔ entrées pertinentes de `view-router.js` pour les vues encore hybrides.
- **Lazy loading des pages** : **fait** — `React.lazy` + maps `LAZY_VIEWS` / `STATIC_VIEWS` dans `Dashboard.jsx` ; `Suspense` sur l’`Outlet` dans `DashboardLayout.jsx`. Suite possible : regroupement par domaine ou préchargement au fil de l’usage.
- **Notifications** : rafraîchissement du badge sur `finaxis:dataSaved` déjà partiellement utilisé ; compléter par pause du polling quand `document.visibilityState === 'hidden'`.
- **Couverture de tests** : tests ciblés sur `normalizeDashboardViewId`, `hubManager`, `apiDataLoader` (circuit + snapshot), et chemins critiques d’auth.

### 8.2 Moyen terme (trimestre à année)

- **Fin de l’iframe pour les derniers modules** : migrer en React `export`, `importExcel`, `importsEnAttente`, `profile` ; **`utilisateursMaSociete`** est livré en React (`UtilisateursMaSocieteView.jsx`) ; puis **réduire** puis **supprimer** `LegacyDashboardFrame` et le pont `FINAXIS_NAV` lorsque `dashboard.html` n’est plus nécessaire au HUB.
- **Refonte modulaire du stockage** : phases 1–4 sous **`src/lib/storage/`** + façade **`storageKeys.js`** (`storageLayer`, `storageAdminAccounts`, **`storageSession`**, **`storageHubExercice`**, **`storageHubAdminAccounts`**) ; documenter **localStorage vs cache API vs session** et ajouter des tests sur les chemins hub.
- **API serveur structurée** : découpage `server/index.js` en routeurs (`storage`, `notifications`, `gc`, …), validation des entrées (schéma JSON), journaux structurés (corrélation requête / utilisateur).
- **TypeScript progressif** : commencer par `src/config/`, `src/lib/hubManager.js`, `apiDataLoader` — là où les régressions coûtent le plus cher.
- **Observabilité** : métriques front (Web Vitals), erreurs (Sentry ou équivalent), temps de réponse `/api/storage` côté serveur.

### 8.3 Long terme (vision produit / technique)

- **Une seule stack UI** : React uniquement, legacy `js/` soit archivé soit réduit à des utilitaires réellement partagés ; build Vite unique sans duplication `finaxis-api-circuit`.
- **Modèle de données** : au-delà du KV namespacé, entités métier explicites (société, exercice, document) avec API REST ou RPC typés, tout en gérant la migration des clients existants et le mode hors ligne si requis.
- **Temps réel** : WebSocket ou SSE pour notifications, présence collaborateurs, ou verrous optimistes sur les mêmes dossiers.
- **Accessibilité et i18n** : audit WCAG sur les vues natives ; extraction des chaînes pour une future internationalisation si le périmètre s’élargit.
- **PWA / mobile** : si besoin terrain, service worker ciblé (cache assets), UX tactile sur les grands tableaux du HUB.

### 8.4 Stack et versions à anticiper

| Sujet | Évolution possible |
|--------|---------------------|
| **React Router** | `future` flags déjà présents dans `main.jsx` — préparer la montée vers les comportements v7 par défaut. |
| **React** | Montée de version mineure / majeure avec revue des effets et des APIs dépréciées. |
| **Vite** | Suivre les releases ; le plugin HTML personnalisé et la copie `js/core` devront être revalidés à chaque bump majeur. |
| **Node / pg** | Politique de LTS Node pour le serveur ; paramètres du pool (`DB_POOL_*`) à ajuster selon la charge réelle. |

### 8.5 Risques à garder en tête

- **Big bang iframe** : migrer tout d’un coup augmente le risque ; préférer **un module par release** avec bascule et URL stables.
- **Données locales** : toute évolution du schéma `adminAccounts` / cache doit prévoir **migration** et compatibilité avec les sessions déjà ouvertes.
- **Multi-navigateurs / onglets** : renforcer les scénarios `storage` + `finaxis:dataSaved` si le temps réel ou le verrouillage métier s’intensifie.

### 8.6 Suppression de `dashboard.html` et de l’iframe

**État :** non réalisable en un seul lot sans réécrire tout le parcours `js/dashboard/dashboard.js`, les managers associés et les scripts `defer` du HTML. L’iframe reste le conteneur officiel du legacy tant que des vues ou scripts dépendent de `window.showView` et du DOM monolithique.

**Pistes concrètes :** poursuivre la migration « une vue = un module React » (comme pour la gestion commerciale native) ; à terme, supprimer `LegacyDashboardFrame` quand plus aucune route n’y pointe ; enfin retirer `dashboard.html` du build et du plugin Vite de copie des scripts core si tout le legacy est absorbé.

---

*Document généré pour le dossier `versions/` — à mettre à jour lors des migrations de modules ou des refactors majeurs.*
