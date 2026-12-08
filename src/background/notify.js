import { api } from '../shared/browser.js';

export async function notify(title, message) {
  try {
    await api.notifications.create({
      type: 'basic',
      iconUrl: api.runtime.getURL('icons/icon-128.png'),
      title,
      message,
    });
  } catch (e) {
    // Bildirim izni kapalı olabilir; kullanıcıya ulaşamadık ama iş devam etmeli.
    console.warn('[ulak] bildirim gösterilemedi:', title, e);
  }
}

export const errText = (e) => String((e && e.message) || e);
