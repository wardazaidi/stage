/**
 * formValidation.js
 * Utilitaire de validation des formulaires React — côté client.
 *
 * Reprend les mêmes règles que js/auth/security-utils.js (legacy)
 * pour garantir la cohérence React ↔ legacy (cahier des charges §13.4).
 *
 * Usage :
 *   import { validateEmail, validateSIRET, validateRequired, validateForm } from '../lib/formValidation';
 */

// ─── Regex ────────────────────────────────────────────────────────────────────
const EMAIL_REGEX = /^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$/;
const PHONE_REGEX = /^[+\d\s\-().]{8,20}$/;
const SIRET_REGEX = /^\d{14}$/;

// ─── Validateurs individuels ──────────────────────────────────────────────────

/**
 * Valide qu'un champ n'est pas vide.
 * @param {string} value
 * @param {string} label  Nom du champ pour le message d'erreur
 * @returns {{ valid: boolean, error?: string }}
 */
export function validateRequired(value, label) {
  if (!value || String(value).trim() === '') {
    return { valid: false, error: `${label} est obligatoire` };
  }
  return { valid: true };
}

/**
 * Valide le format d'un email.
 * @param {string} email
 * @returns {{ valid: boolean, error?: string }}
 */
export function validateEmail(email) {
  const req = validateRequired(email, 'L\'adresse email');
  if (!req.valid) return req;

  const trimmed = email.trim().toLowerCase();
  if (!EMAIL_REGEX.test(trimmed)) {
    return { valid: false, error: 'Format d\'email invalide (ex : nom@domaine.fr)' };
  }
  if (trimmed.length > 255) {
    return { valid: false, error: 'L\'adresse email est trop longue (max 255 caractères)' };
  }
  return { valid: true };
}

/**
 * Valide un numéro SIRET (14 chiffres, non nul).
 * @param {string} siret
 * @returns {{ valid: boolean, error?: string }}
 */
export function validateSIRET(siret) {
  const req = validateRequired(siret, 'Le SIRET');
  if (!req.valid) return req;

  const cleaned = String(siret).replace(/[\s\-]/g, '');
  if (!SIRET_REGEX.test(cleaned)) {
    return { valid: false, error: 'Le SIRET doit contenir exactement 14 chiffres' };
  }
  if (cleaned === '00000000000000') {
    return { valid: false, error: 'Le SIRET ne peut pas être composé uniquement de zéros' };
  }
  return { valid: true };
}

/**
 * Valide un numéro de téléphone.
 * @param {string} phone
 * @returns {{ valid: boolean, error?: string }}
 */
export function validatePhone(phone) {
  const req = validateRequired(phone, 'Le téléphone');
  if (!req.valid) return req;

  const trimmed = String(phone).trim();
  if (!PHONE_REGEX.test(trimmed)) {
    return { valid: false, error: 'Format de téléphone invalide (ex : 06 12 34 56 78)' };
  }
  return { valid: true };
}

/**
 * Valide une date au format YYYY-MM-DD.
 * @param {string} date
 * @param {string} label
 * @returns {{ valid: boolean, error?: string }}
 */
export function validateDate(date, label = 'La date') {
  const req = validateRequired(date, label);
  if (!req.valid) return req;

  const d = new Date(date);
  if (Number.isNaN(d.getTime())) {
    return { valid: false, error: `${label} est invalide` };
  }
  return { valid: true };
}

// ─── Validation de formulaire complet ────────────────────────────────────────

/**
 * Valide un ensemble de règles et retourne un objet d'erreurs par champ.
 *
 * @param {Array<{ field: string, result: { valid: boolean, error?: string } }>} rules
 * @returns {{ isValid: boolean, errors: Record<string, string> }}
 *
 * @example
 *   const { isValid, errors } = validateForm([
 *     { field: 'email',  result: validateEmail(email) },
 *     { field: 'siret',  result: validateSIRET(siret) },
 *   ]);
 */
export function validateForm(rules) {
  const errors = {};
  for (const { field, result } of rules) {
    if (!result.valid) {
      errors[field] = result.error || 'Valeur invalide';
    }
  }
  return { isValid: Object.keys(errors).length === 0, errors };
}
