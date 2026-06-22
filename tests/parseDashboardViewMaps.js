/**
 * Extrait les clés des maps STATIC_VIEWS / LAZY_VIEWS depuis Dashboard.jsx
 * (sans exécuter le fichier : évite React.lazy au chargement du test).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function sliceBalancedObject(text, startBraceIndex) {
  let depth = 0;
  let i = startBraceIndex;
  for (; i < text.length; i++) {
    const c = text[i];
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) return text.slice(startBraceIndex + 1, i);
    }
  }
  throw new Error('Accolade fermante introuvable');
}

function extractTopLevelKeysFromObjectBody(body) {
  const keys = [];
  for (const line of body.split('\n')) {
    const m = line.match(/^\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*:/);
    if (m) keys.push(m[1]);
  }
  return keys;
}

export function extractDashboardConstKeys(constName) {
  const filePath = path.resolve(__dirname, '../src/pages/Dashboard.jsx');
  const text = fs.readFileSync(filePath, 'utf8');
  const marker = `const ${constName} = {`;
  const idx = text.indexOf(marker);
  if (idx === -1) throw new Error(`« ${marker} » introuvable dans Dashboard.jsx`);
  const braceAt = idx + marker.length - 1;
  const body = sliceBalancedObject(text, braceAt);
  return extractTopLevelKeysFromObjectBody(body);
}

export function extractViewRouterRegistryKeys() {
  const filePath = path.resolve(__dirname, '../js/dashboard/view-router.js');
  const text = fs.readFileSync(filePath, 'utf8');
  const marker = 'var VIEW_REGISTRY = {';
  const idx = text.indexOf(marker);
  if (idx === -1) throw new Error('VIEW_REGISTRY introuvable dans view-router.js');
  const braceAt = idx + marker.length - 1;
  const body = sliceBalancedObject(text, braceAt);
  return new Set(extractTopLevelKeysFromObjectBody(body));
}
