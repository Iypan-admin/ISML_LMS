export function setTabSession(token: string, user: unknown) {
  if (typeof window === 'undefined') return;
  const userStr = typeof user === 'string' ? user : JSON.stringify(user);
  try {
    sessionStorage.setItem('isml_token', token);
    sessionStorage.setItem('isml_user', userStr);
  } catch { }
  try {
    localStorage.setItem('isml_token', token);
    localStorage.setItem('isml_user', userStr);
  } catch { }
}

export function getTabToken(): string {
  if (typeof window === 'undefined') return '';
  try {
    const sTok = sessionStorage.getItem('isml_token');
    if (sTok) return sTok;
    const lTok = localStorage.getItem('isml_token');
    if (lTok) {
      sessionStorage.setItem('isml_token', lTok);
      return lTok;
    }
  } catch { }
  return '';
}

export function getTabUser(): any {
  if (typeof window === 'undefined') return null;
  try {
    let raw = sessionStorage.getItem('isml_user');
    if (!raw) {
      raw = localStorage.getItem('isml_user');
      if (raw) {
        sessionStorage.setItem('isml_user', raw);
      }
    }
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearTabSession() {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem('isml_token');
    sessionStorage.removeItem('isml_user');
  } catch { }
  try {
    localStorage.removeItem('isml_token');
    localStorage.removeItem('isml_user');
  } catch { }
}
