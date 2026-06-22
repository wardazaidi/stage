#!/usr/bin/env node
/**
 * Import des données FINAXIS vers PostgreSQL via l'API.
 * Usage: node scripts/import-to-postgres.js [fichier.json] [URL_API]
 *
 * fichier.json: export des clés (ex: { "adminAccounts": {...}, "finaxis_audit": [...] })
 *               ou fichier unique adminAccounts (tableau ou objet avec administrateurs/comptesEtablissement).
 * URL_API: défaut http://localhost:3001
 */

import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));

const apiUrl = process.argv[3] || process.env.API_URL || 'http://localhost:3001';
const baseUrl = apiUrl.replace(/\/$/, '');

let filePath = process.argv[2];
if (!filePath) {
  const defaultPath = join(__dirname, '..', 'finaxis_export.json');
  console.log('Usage: node scripts/import-to-postgres.js <fichier.json> [URL_API]');
  console.log('Exemple: node scripts/import-to-postgres.js finaxis_export.json');
  console.log('Fichier attendu: objet avec clés (adminAccounts, finaxis_audit, ...) ou uniquement adminAccounts.');
  process.exit(1);
}

let data;
try {
  const raw = readFileSync(filePath, 'utf8');
  data = JSON.parse(raw);
} catch (e) {
  console.error('Erreur lecture fichier:', e.message);
  process.exit(1);
}

// Si le fichier est directement le payload adminAccounts (tableau ou { administrateurs, comptesEtablissement })
let items = [];
if (Array.isArray(data)) {
  items.push({ key: 'adminAccounts', value: { administrateurs: data, comptesEtablissement: [], viewFieldsConfig: null } });
} else if (data && (data.administrateurs || data.comptesEtablissement)) {
  items.push({ key: 'adminAccounts', value: data });
} else if (data && typeof data === 'object' && !Array.isArray(data)) {
  items = Object.entries(data).map(([key, value]) => ({ key, value }));
} else {
  console.error('Format non reconnu. Attendu: { "adminAccounts": {...}, ... } ou { administrateurs, comptesEtablissement }');
  process.exit(1);
}

async function run() {
  console.log('Import vers', baseUrl, '—', items.length, 'clé(s)');
  const res = await fetch(`${baseUrl}/api/storage/bulk`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items }),
  });
  if (!res.ok) {
    const err = await res.text();
    console.error('Erreur API:', res.status, err);
    process.exit(1);
  }
  const out = await res.json();
  console.log('OK:', out.count || items.length, 'entrée(s) importée(s).');
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
