import { describe, expect, it } from 'vitest';
import {
  buildNotificationsEmailBody,
  formatNotificationBlock,
} from '../src/lib/notificationEmailTransmit.js';

describe('notificationEmailTransmit', () => {
  it('formatNotificationBlock inclut titre et métadonnées', () => {
    const block = formatNotificationBlock({
      id: 'notif_1',
      title: 'Échéance TVA',
      message: 'Déclaration à déposer',
      type: 'echeance',
      priority: 'high',
      created_at: '2026-05-01T10:00:00.000Z',
      societe_nom: 'DEMO SA',
    });
    expect(block).toContain('Échéance TVA');
    expect(block).toContain('DEMO SA');
    expect(block).toContain('notif_1');
  });

  it('buildNotificationsEmailBody assemble plusieurs notifications', () => {
    const body = buildNotificationsEmailBody({
      notifications: [
        { title: 'A', type: 'info', priority: 'normal', created_at: '2026-01-01' },
        { title: 'B', type: 'alerte', priority: 'urgent', created_at: '2026-01-02' },
      ],
      intro: 'Bonjour',
      senderName: 'Jean Dupont',
    });
    expect(body).toContain('Bonjour');
    expect(body).toContain('Jean Dupont');
    expect(body).toContain('1.\n');
    expect(body).toContain('2.\n');
  });
});
