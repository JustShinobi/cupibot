/**
 * Centralized CSS selectors for Tinder's web UI (2025/2026 version).
 * Supports EN, PT-BR, and ES UI labels.
 */
export const SELECTORS = {
  actionBar: '[class*="Bdrs(50%)"]',
  recsCardBoard: '[class*="recsCardboard"]',
  gamepadContainer: '[class*="gamepad"]',
  profileCard: '[class*="Expand"]',

  // Match popup
  matchDialog: '[role="dialog"]',
  matchPopupAnchor: 'a[href*="/app/matches"]',
  matchText: 'text=/it.*s a match|deu match|es un match/i',

  // Match popup message input and send button
  matchMessageInput:
    'textarea[placeholder*="Say something"], textarea[placeholder*="Diga algo"], textarea[placeholder*="Escribe algo"]',
  matchSendButton: 'button:has-text("Send"), button:has-text("Enviar")',
  matchCloseButton: '[role="dialog"] button:first-child',

  // Generic popup/modal dismissal buttons
  noThanksButton: 'button:has-text("No Thanks"), button:has-text("Não, obrigado"), button:has-text("No, gracias")',
  maybeLaterButton: 'button:has-text("Maybe Later"), button:has-text("Talvez mais tarde"), button:has-text("Quizás más tarde")',
  notNowButton: 'button:has-text("Not now"), button:has-text("Agora não"), button:has-text("Ahora no")',
  notInterestedButton: 'button:has-text("Not interested"), button:has-text("Não tenho interesse")',
  closeButton: 'button:has-text("Close"), button:has-text("Fechar"), button:has-text("Cerrar")',
  backToTinderButton: 'button:has-text("Back to Tinder"), button:has-text("Voltar ao Tinder"), button:has-text("Volver a Tinder")',
  keepSwipingButton: 'button:has-text("Keep Swiping"), button:has-text("Continuar"), button:has-text("Seguir deslizando")',

  // Out-of-likes detection
  outOfLikesText: 'text=/out of likes|acabaram os likes|acabaram suas curtidas|te quedaste sin likes/i',
  getMoreLikesButton: 'button:has-text("Get More Likes"), button:has-text("Obter mais curtidas")',
  subscribeButton: 'a:has-text("Subscribe")',

  // Block / Circuit-breaker states (keep CSS and Playwright text= engines separate)
  emptyStackText:
    'text=/no one new around you|run out of potential matches|não há ninguém novo|ninguém novo por perto|no hay nadie nuevo/i',
  captchaIframe:
    'iframe[src*="arkoselabs"], iframe[src*="funcaptcha"], iframe[title*="verification"]',
  captchaText:
    'text=/verify you.*re human|verifique que você é humano|verifica que eres humano/i',
  loginIndicator:
    'button:has-text("Log in"), a:has-text("Log in"), button:has-text("Entrar"), a:has-text("Entrar"), button:has-text("Iniciar sesión"), a:has-text("Iniciar sesión")',

  // Profile card container (for screenshotting the photo area)
  cardPhotoContainer: '[class*="keen-slider"]',
  cardPhotoContainerAlt: '[class*="recsCardboard"] > div:first-child',
  cardPhotoContainerAlt2: '[class*="gamepad"] [class*="Expand"]',

  // Cookie consent and permission dialogs
  allowCookiesButton: 'button:has-text("I Accept"), button:has-text("Aceito"), button:has-text("Acepto")',
  locationDismiss: 'button:has-text("Maybe Later")',
} as const;

export type SelectorKey = keyof typeof SELECTORS;
