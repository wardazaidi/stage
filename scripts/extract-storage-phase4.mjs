/**
 * Extrait les blocs hub depuis storageKeys.js vers storageHubAdminAccounts.js et storageHubExercice.js.
 * Usage : node scripts/extract-storage-phase4.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const srcPath = path.join(root, 'src', 'lib', 'storageKeys.js');
const lines = fs.readFileSync(srcPath, 'utf8').split(/\r?\n/);

const slice = (start, end) => lines.slice(start - 1, end).join('\n') + '\n';

const adminBody = slice(709, 933);
const exercicePart1 = slice(492, 707);
const exercicePart2 = slice(935, 3072);

const adminHeader = `import { STORAGE_KEYS } from './storageConstants.js';
import { getStored } from './storageLayer.js';
import { getAdminAccounts, persistAdminAccountsPayload } from './storageAdminAccounts.js';
import { createSession, setSocieteSession, clearSocieteSession } from './storageSession.js';

const KEY = STORAGE_KEYS.ADMIN_ACCOUNTS;

`;

const exerciceHeader = `import { dispatchFinaxisDataSavedEvent } from '../finaxisEvents.js';
import { STORAGE_KEYS } from './storageConstants.js';
import { normalizeSiret, findSiretConflict } from './siretUtils.js';
import {
  hubExercisePeriodIsExactlyTwelveMonths,
  hubFindChronologicallyFirstExercice,
  hubSuggestTwelveMonthPeriodAfterExerciseEnd,
  hubSuggestTwelveMonthPeriodBeforeExerciseStart,
  hubSuggestTwelveMonthPeriodAfterExerciseEndSafe,
  hubSuggestTwelveMonthPeriodBeforeExerciseStartSafe,
} from './hubExercisePeriods.js';
import { getStored, setStored, safeLocalSet } from './storageLayer.js';
import { getAdminAccounts } from './storageAdminAccounts.js';

const KEY = STORAGE_KEYS.ADMIN_ACCOUNTS;

`;

const outDir = path.join(root, 'src', 'lib', 'storage');
fs.writeFileSync(path.join(outDir, 'storageHubAdminAccounts.js'), adminHeader + adminBody, 'utf8');
fs.writeFileSync(
  path.join(outDir, 'storageHubExercice.js'),
  exerciceHeader + exercicePart1 + '\n' + exercicePart2,
  'utf8'
);
console.log('Wrote storageHubAdminAccounts.js and storageHubExercice.js');
