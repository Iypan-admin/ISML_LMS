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

const AUTH_AND_CACHE_KEYS = [
  'isml_token',
  'token',
  'isml_user',
  'user',
  'isml_admin_user',
  'isml_student_profile',
  'isml_role',
  'isml_retail_profile_cache',
  'isml_retail_fees_cache',
  'isml_student_dashboard_cache',
  'isml_student_live_classes_cache',
  'isml_student_curriculum_sessions_cache',
  'isml_recordings_cache',
  'isml_doubts_cache',
  'isml_doubts_active_tab',
  'isml_fast_cache',
  'aiypan_retail_status',
  'isml_tutor_batches_cache',
  'isml_tutor_live_classes_cache',
  'isml_tutor_assignments_cache',
  'isml_tutor_attendance_cache',
  'isml_tutor_dashboard_cache',
  'isml_tutor_doubts_cache',
  'isml_tutor_resources_cache',
  'isml_tutor_allocations_cache',
  'isml_tutor_active_webinar',
  'isml_tutor_liveclass_active',
  'isml_courses_cache',
  'isml_sa_approvals_cache',
  'isml_sa_courses_cache',
  'isml_finance_courses_cache',
  'isml_sa_parents_cache',
  'isml_sa_students_cache',
  'isml_users_cache',
  'isml_superadmin_college_scope',
  'isml_superadmin_institution_category',
  'isml_student_active_room',
  'isml_student_waiting_status',
  'isml_student_requesting_class',
  'isml_student_stay_time_start',
];

function shouldClearStorageKey(key: string): boolean {
  return (
    AUTH_AND_CACHE_KEYS.includes(key) ||
    key.endsWith('_cache') ||
    key.startsWith('isml_student_') ||
    key.startsWith('isml_tutor_') ||
    key.startsWith('isml_sa_') ||
    key.startsWith('isml_chat_') ||
    key.startsWith('isml_class_start_')
  );
}

function expireAuthCookies() {
  if (typeof document === 'undefined') return;
  try {
    const cookieNames = ['isml_token', 'token'];
    for (const name of cookieNames) {
      document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; SameSite=Lax`;
      document.cookie = `${name}=; Max-Age=0; path=/; SameSite=Lax`;
    }
  } catch { }
}

export function clearTabSession() {
  if (typeof window === 'undefined') return;
  try {
    for (const key of AUTH_AND_CACHE_KEYS) {
      sessionStorage.removeItem(key);
    }
    sessionStorage.clear();
  } catch { }
  try {
    for (const key of AUTH_AND_CACHE_KEYS) {
      localStorage.removeItem(key);
    }
    for (const key of Object.keys(localStorage)) {
      if (shouldClearStorageKey(key)) {
        localStorage.removeItem(key);
      }
    }
  } catch { }
  expireAuthCookies();
}

export function performSecureLogout() {
  if (typeof window === 'undefined') return;
  clearTabSession();
  window.location.replace('/login');
}
