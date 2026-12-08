/**
 * CSS selectors for Tinder's messaging UI (EN, PT-BR, ES).
 */
export const CHAT_SELECTORS = {
  messagesTabEn: 'button:has-text("Messages")',
  messagesTabPt: 'button:has-text("Mensagens")',
  messagesTabEs: 'button:has-text("Mensajes")',
  messagesTabFallback: 'text=/messages|mensagens|mensajes/i',

  conversationLink: 'a[href*="/app/messages/"]',

  chatTextarea: 'textarea',

  chatSendButton: 'button[type="submit"]',
} as const;

export type ChatSelectorKey = keyof typeof CHAT_SELECTORS;
