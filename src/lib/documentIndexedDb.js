/**
 * IndexedDB DocumentManagerDB — même schéma que js/documents/document-manager.js
 */

import { ensureGedDocumentNames } from './ged/gedDocumentNames.js';
import { normalizeGedMeta } from './ged/gedTaxonomy.js';

const DB_NAME = 'DocumentManagerDB';
const DB_VERSION = 2;

export function openDocumentDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onerror = () => reject(req.error || new Error('IndexedDB'));
    req.onsuccess = () => resolve(req.result);
    req.onupgradeneeded = (event) => {
      const db = event.target.result;
      const tx = event.transaction;
      if (!db.objectStoreNames.contains('documents')) {
        const os = db.createObjectStore('documents', { keyPath: 'id', autoIncrement: true });
        os.createIndex('exerciceId', 'exerciceId', { unique: false });
        os.createIndex('categorie', 'categorie', { unique: false });
        os.createIndex('dateUpload', 'dateUpload', { unique: false });
        os.createIndex('tags', 'tags', { unique: false, multiEntry: true });
        os.createIndex('rubriqueId', 'rubriqueId', { unique: false });
        os.createIndex('moduleId', 'moduleId', { unique: false });
        os.createIndex('sousRubriqueId', 'sousRubriqueId', { unique: false });
      } else if (event.oldVersion < 2) {
        const os = tx.objectStore('documents');
        if (!os.indexNames.contains('rubriqueId')) {
          os.createIndex('rubriqueId', 'rubriqueId', { unique: false });
        }
        if (!os.indexNames.contains('moduleId')) {
          os.createIndex('moduleId', 'moduleId', { unique: false });
        }
        if (!os.indexNames.contains('sousRubriqueId')) {
          os.createIndex('sousRubriqueId', 'sousRubriqueId', { unique: false });
        }
      }
      if (!db.objectStoreNames.contains('files')) {
        db.createObjectStore('files', { keyPath: 'documentId' });
      }
    };
  });
}

function normalizeDocumentId(documentId) {
  const id = Number(documentId);
  return Number.isFinite(id) && id > 0 ? id : null;
}

export async function listAllDocuments() {
  const db = await openDocumentDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['documents'], 'readonly');
    const req = tx.objectStore('documents').getAll();
    req.onsuccess = () => {
      const rows = req.result || [];
      resolve(rows.map((doc) => ensureGedDocumentNames(doc)));
    };
    req.onerror = () => reject(req.error);
  });
}

/** Enrichit les métadonnées avec rubrique / module / sous-rubrique GED, code exercice et noms fichier. */
export function prepareDocumentMeta(meta = {}) {
  const ged = normalizeGedMeta(meta);
  let codeExercice = String(meta.codeExercice || '').trim();
  if (!codeExercice && Array.isArray(meta.tags)) {
    const tagEx = meta.tags.find((t) => String(t).startsWith('exercice:'));
    if (tagEx) codeExercice = String(tagEx).slice('exercice:'.length).trim();
  }
  const out = {
    ...meta,
    ...ged,
    categorie: meta.categorie || ged.sousRubriqueId || 'general',
  };
  if (codeExercice) out.codeExercice = codeExercice;
  return ensureGedDocumentNames(out);
}

export async function saveDocumentRecord(meta, arrayBuffer) {
  const db = await openDocumentDb();
  const record = prepareDocumentMeta(meta);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['documents', 'files'], 'readwrite');
    const docStore = tx.objectStore('documents');
    const fileStore = tx.objectStore('files');
    const addReq = docStore.add(record);
    addReq.onerror = () => reject(addReq.error);
    addReq.onsuccess = () => {
      const documentId = addReq.result;
      const fr = fileStore.add({ documentId, data: arrayBuffer });
      fr.onerror = () => reject(fr.error);
      fr.onsuccess = () => resolve(documentId);
    };
  });
}

/**
 * Remplace le fichier et fusionne les métadonnées d’un document GED existant.
 * @param {number|string} documentId
 */
export async function updateDocumentRecord(documentId, meta, arrayBuffer) {
  const id = normalizeDocumentId(documentId);
  if (!id) {
    throw new Error('Identifiant document GED invalide');
  }
  const db = await openDocumentDb();
  const patch = prepareDocumentMeta(meta);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['documents', 'files'], 'readwrite');
    const docStore = tx.objectStore('documents');
    const fileStore = tx.objectStore('files');
    const getReq = docStore.get(id);
    getReq.onerror = () => reject(getReq.error);
    getReq.onsuccess = () => {
      const prev = getReq.result;
      if (!prev) {
        reject(new Error('Document GED introuvable'));
        return;
      }
      const now = new Date().toISOString();
      const merged = {
        ...prev,
        ...patch,
        id,
        dateUpload: now,
        dateModified: now,
      };
      const putDoc = docStore.put(merged);
      putDoc.onerror = () => reject(putDoc.error);
      putDoc.onsuccess = () => {
        const putFile = fileStore.put({ documentId: id, data: arrayBuffer });
        putFile.onerror = () => reject(putFile.error);
        putFile.onsuccess = () => resolve(id);
      };
    };
  });
}

export async function getDocumentRecord(documentId) {
  const id = normalizeDocumentId(documentId);
  if (!id) return null;
  const db = await openDocumentDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['documents'], 'readonly');
    const req = tx.objectStore('documents').get(id);
    req.onsuccess = () => resolve(req.result ? ensureGedDocumentNames(req.result) : null);
    req.onerror = () => reject(req.error);
  });
}

export async function getFileArrayBuffer(documentId) {
  const id = normalizeDocumentId(documentId);
  if (!id) return null;
  const db = await openDocumentDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['files'], 'readonly');
    const store = tx.objectStore('files');
    const req = store.get(id);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      let data = req.result?.data ?? null;
      if (data) {
        resolve(data);
        return;
      }
      const alt = store.get(String(id));
      alt.onerror = () => reject(alt.error);
      alt.onsuccess = () => resolve(alt.result?.data ?? null);
    };
  });
}

export async function removeDocumentRecord(documentId) {
  const id = normalizeDocumentId(documentId);
  if (!id) return;
  const db = await openDocumentDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['documents', 'files'], 'readwrite');
    tx.objectStore('files').delete(id);
    const dr = tx.objectStore('documents').delete(id);
    dr.onerror = () => reject(dr.error);
    dr.onsuccess = () => resolve();
  });
}

export function formatFileSize(bytes) {
  if (!bytes && bytes !== 0) return '—';
  if (bytes === 0) return '0 o';
  const k = 1024;
  const sizes = ['o', 'Ko', 'Mo', 'Go'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${Math.round((bytes / k ** i) * 100) / 100} ${sizes[i]}`;
}
