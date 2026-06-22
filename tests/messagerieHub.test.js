import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  enqueueMessagerieMessage,
  listMessagerieMessages,
  countPending,
  markMessagerieSent,
  cancelMessagerieMessage,
  MESSAGERIE_STATUS,
} from '../src/lib/messagerie/messagerieHub.js';

const STORAGE_KEY = 'finaxis_messagerie_v1';

describe('messagerieHub', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('window', { dispatchEvent: vi.fn() });
  });

  it('enqueueMessagerieMessage crée un message en attente', () => {
    const msg = enqueueMessagerieMessage({
      kind: 'credentials',
      moduleId: 'utilisateursMaSociete',
      subject: 'Identifiants',
      body: 'Corps du message',
      to: 'user@example.com',
    });
    expect(msg).toBeTruthy();
    expect(msg.status).toBe(MESSAGERIE_STATUS.PENDING);
    expect(countPending()).toBe(1);
    const rows = listMessagerieMessages({ status: MESSAGERIE_STATUS.PENDING });
    expect(rows).toHaveLength(1);
    expect(rows[0].subject).toBe('Identifiants');
  });

  it('rejette un message sans sujet ou corps', () => {
    expect(enqueueMessagerieMessage({ subject: '', body: 'x' })).toBeNull();
    expect(enqueueMessagerieMessage({ subject: 'x', body: '' })).toBeNull();
  });

  it('dedupKey met à jour le message pending existant', () => {
    const a = enqueueMessagerieMessage({
      subject: 'A',
      body: 'v1',
      dedupKey: 'test:1',
    });
    const b = enqueueMessagerieMessage({
      subject: 'B',
      body: 'v2',
      dedupKey: 'test:1',
    });
    expect(b.id).toBe(a.id);
    expect(b.subject).toBe('B');
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    expect(raw.filter((m) => m.dedupKey === 'test:1')).toHaveLength(1);
  });

  it('markMessagerieSent et cancelMessagerieMessage changent le statut', () => {
    const msg = enqueueMessagerieMessage({
      subject: 'S',
      body: 'B',
    });
    markMessagerieSent(msg.id);
    expect(countPending()).toBe(0);
    expect(listMessagerieMessages({ status: MESSAGERIE_STATUS.SENT })).toHaveLength(1);

    const msg2 = enqueueMessagerieMessage({ subject: 'S2', body: 'B2' });
    cancelMessagerieMessage(msg2.id);
    expect(listMessagerieMessages({ status: MESSAGERIE_STATUS.CANCELLED })).toHaveLength(1);
  });
});
