/**
 * Unified, logo-derived mobile-first design system for AiYpan / ISML LMS.
 * Brand palette:
 * - Deep Navy: #0A1D42
 * - Royal Blue: #0052CC
 * - Crimson Red: #DC2626
 * - Crisp White: #FFFFFF
 * - Slate Canvas: #F8FAFC (bg-slate-50) / #0F172A (text-slate-900)
 */
export const ISML_THEME = {
  colors: {
    primary: '#0052CC',
    navy: '#0A1D42',
    accent: '#DC2626',
    surface: 'bg-white',
    canvas: 'bg-slate-50',
  },
  section:
    'bg-white rounded-none sm:rounded-2xl border-y border-x-0 sm:border border-slate-200/80 px-4 py-4 sm:px-6 sm:py-5',
  buttons: {
    primary:
      'inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-[#0052CC] hover:bg-[#0043A8] text-white font-bold text-sm transition-colors',
    secondary:
      'inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 font-bold text-sm transition-colors',
    accent:
      'inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white font-bold text-sm transition-colors',
  },
  typography: {
    h1: 'text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900',
    h2: 'text-base sm:text-lg font-bold tracking-tight text-slate-900',
    label: 'text-xs font-bold uppercase tracking-wider text-slate-500',
    stat: 'text-2xl sm:text-3xl font-extrabold tabular-nums text-slate-900',
  },
} as const;
