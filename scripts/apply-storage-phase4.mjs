/**
 * Sur une copie pré-phase 4 de `storageKeys.js` : retire les lignes 492–3073 (hub extrait),
 * supprime l’import local `hubExercisePeriods` dans ce préambule, insère les ré-exports hub
 * après le ré-export `storageSession` (dernière ligne `} from './storage/storageSession.js';`).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const p = path.join(root, 'src', 'lib', 'storageKeys.js');
const lines = fs.readFileSync(p, 'utf8').split(/\r?\n/);

const hubExExport = `export {
  getExercicesHubSnapshot,
  ensureDefaultExerciceForSocieteHub,
  setSocieteExerciceActifId,
  createExerciceHub,
  updateExerciceMetaHub,
  deleteExerciceHub,
  readExerciceJuridiqueAssocies,
  persistExerciceJuridiqueAssocies,
  readExerciceJuridiqueHub,
  persistExerciceJuridiqueHub,
  readExerciceVehiculesHub,
  persistExerciceJuridiqueVehicules,
  readExerciceFraisKmHub,
  persistExerciceJuridiqueFraisKmHub,
  readExerciceEtablissementsHub,
  persistExerciceJuridiqueEtablissements,
  readExerciceParticipationsHub,
  persistExerciceJuridiqueParticipations,
  appendLiensToEtablissements,
  appendLiensToParticipations,
  removeEtablissementLienAt,
  removeEtablissementLiensVersSiret,
  removeParticipationLiensVersSiret,
  collectKnownSiretEntriesForLiens,
  findKnownSiretEntryForLiens,
  lierAuSiretPresentDansDossier,
  readExerciceSocialHub,
  persistExerciceSocialHub,
  readExerciceFiscalHub,
  persistExerciceFiscalHub,
} from './storage/storageHubExercice.js';`;

const hubAdExport = `export {
  clearHistoriqueConnexionsHub,
  mergeAdminCustomTitles,
  getAdminCustomTitles,
  setAdminCustomTitles,
  hubDeleteAdministrateur,
  hubChangeAdministrateurRole,
  hubUpdateAdministrateurPassword,
  hubSwitchAdministrateurSession,
} from './storage/storageHubAdminAccounts.js';`;

const head = lines.slice(0, 491);
// Supprimer l’import hubExercisePeriods (lignes 4–11 du fichier d’origine = indices 3–10)
let hiEnd = head.findIndex((l) => l.includes("from './storage/hubExercisePeriods.js';"));
if (hiEnd === -1) throw new Error('hubExercisePeriods import not found');
let hiStart = hiEnd;
while (hiStart >= 0) {
  if (head[hiStart].trimStart().startsWith('import {')) break;
  hiStart--;
}
head.splice(hiStart, hiEnd - hiStart + 1);

// Ré-exports hub : après le ré-export `storageSession` (pas l’import — même suffixe de ligne).
const sessLines = [];
head.forEach((l, i) => {
  if (l.includes("} from './storage/storageSession.js';")) sessLines.push(i);
});
if (!sessLines.length) throw new Error('storageSession import/export not found');
const exSessEnd = sessLines[sessLines.length - 1];
const exportInsert = ['', hubExExport, '', hubAdExport, ''];
head.splice(exSessEnd + 1, 0, ...exportInsert);

const tail = lines.slice(3073);
const out = [...head, ...tail].join('\n');
fs.writeFileSync(p, out.endsWith('\n') ? out : `${out}\n`, 'utf8');
console.log('OK storageKeys.js phase 4 patch');
