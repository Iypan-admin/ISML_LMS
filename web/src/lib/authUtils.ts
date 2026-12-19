// ============================================================================
// AiYpan LMS — CENTRALIZED LOGOUT / SIGN OUT HELPER
// ============================================================================

import { performSecureLogout } from '@/lib/tabSession';

export function handleUserLogout() {
  performSecureLogout();
}

