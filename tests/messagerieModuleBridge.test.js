import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  tryEnqueueMessagerieFromNotification,
  enqueueMessagerieCredentials,
} from '../src/lib/messagerie/messagerieModuleBridge.js';
import { listMessagerieMessages, MESSAGERIE_STATUS } from '../src/lib/messagerie/messagerieHub.js';

vi.mock('../src/lib/adminAccountsHub.js', () => ({
  getAdministrateurRecord: (id) => {
    if (id === 'admin_target') {
      return {
        id: 'admin_target',
        username: 'cible',
        dirigeant: { email: 'cible@example.com', prenom: 'Marie', nom: 'Dupont' },
      };
    }
    return null;
  },
}));

describe('messagerieModuleBridge', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('window', { dispatchEvent: vi.fn() });
  });

  it('ignore les notifications sans kind éligible', () => {
    const r = tryEnqueueMessagerieFromNotification(
      { title: 'T', message: 'M', metadata: { kind: 'juridique_dates' } },
      { id: 'n1' },
    );
    expect(r).toBeNull();
    expect(listMessagerieMessages()).toHaveLength(0);
  });

  it('crée un message credentials depuis une notification ma_societe_credentials', () => {
    const r = tryEnqueueMessagerieFromNotification(
      {
        title: 'Accès régénérés',
        message: 'Identifiant : user1\nMot de passe : Secret123!',
        destinataire_admin_id: 'admin_target',
        metadata: { kind: 'ma_societe_credentials', targetUserId: 'admin_target' },
      },
      { id: 'notif_1' },
    );
    expect(r).toBeTruthy();
    expect(r.kind).toBe('credentials');
    expect(r.sensitive).toBe(true);
    expect(r.to).toBe('cible@example.com');
    expect(r.status).toBe(MESSAGERIE_STATUS.PENDING);
  });

  it('enqueueMessagerieCredentials avec mot de passe', () => {
    const r = enqueueMessagerieCredentials({
      targetUserId: 'admin_target',
      newUsername: 'user.demo',
      newPassword: 'MotDePasse8!',
      societeLabel: 'DEMO SA',
      actorLabel: 'Admin Test',
    });
    expect(r.subject).toContain('Accès');
    expect(r.body).toContain('user.demo');
    expect(r.body).toContain('MotDePasse8!');
    expect(r.sensitive).toBe(true);
  });
});
