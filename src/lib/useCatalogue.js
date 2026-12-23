'use client';

import { useCrmRead } from '@/lib/crm/queries';
import { prospectDefaults } from '@/lib/lists/centreLists.mjs';

// RWR-r5 §5.4 (migration 140): the live catalogue (programmes offered to prospects,
// prices, origins, close reasons) for reception, admin and the director.
export function useCatalogue(enabled = true) {
  return useCrmRead('get_catalogue', {}, enabled);
}

// The programmes a prospect form offers: the live « Proposé aux prospects » choice, the
// centre's lists' own choice until the catalogue has loaded (`lists`, src/lib/lists). A
// current value no longer offered stays in the list so an edit never drops it silently.
export function prospectProgrammes(catalogue, current = '', lists) {
  const live = catalogue?.programmes;
  const codes = live ? live.filter(p => p.active && p.crm_selectable).map(p => p.code)
    : prospectDefaults(lists);
  return current && !codes.includes(current) ? [current, ...codes] : codes;
}
