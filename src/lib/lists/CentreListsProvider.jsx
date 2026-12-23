'use client';
// The centre's lists for every signed-in screen (plan EDL-r2, « The application »): read once
// with the session through public.get_centre_lists() and kept for it; a director's change in the
// catalogue cards (PR 3) refreshes them with refreshCentreLists(). States: 'loading' (every
// picker empty, forms refuse to save), 'loaded', 'unavailable' (the forms say so and save
// nothing). There is no typed fallback: another centre never sees English Hills' values.
import { createContext, useContext, useEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { getBrowserClient } from '@/lib/supabase';
import { shouldRetryRead } from '@/lib/queryRetry.mjs';
import { LOADING_LISTS, UNAVAILABLE_LISTS, listsFromAnswer } from './centreLists.mjs';

export const CENTRE_LISTS_KEY = ['centre-lists'];
const CentreListsContext = createContext(LOADING_LISTS);

async function readLists() {
  const { data, error } = await getBrowserClient().rpc('get_centre_lists');
  if (error) throw error;
  const lists = listsFromAnswer(data);
  if (lists.status !== 'loaded') throw new Error('get_centre_lists: no lists');
  return lists;
}

export function CentreListsProvider({ children }) {
  const { user, role } = useAuth();
  const query = useQuery({
    queryKey: [...CENTRE_LISTS_KEY, user?.id],
    queryFn: readLists,
    enabled: Boolean(user) && Boolean(role) && role !== 'pending',
    staleTime: Infinity,
    gcTime: Infinity,
    retry: shouldRetryRead,
    refetchOnWindowFocus: false,
  });
  const value = query.data || (query.isError ? UNAVAILABLE_LISTS : LOADING_LISTS);
  const failedAt = query.isError && !query.data ? query.errorUpdatedAt : 0;
  useEffect(() => {
    // Once per failed read (errorUpdatedAt changes with each failure), not on every render.
    // eslint-disable-next-line no-console
    if (failedAt) console.error('[centre-lists] unavailable:', query.error?.message || query.error);
  }, [failedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  return <CentreListsContext.Provider value={value}>{children}</CentreListsContext.Provider>;
}

/** → the lists object (status 'loading' | 'loaded' | 'unavailable'); see centreLists.mjs. */
export function useCentreLists() {
  return useContext(CentreListsContext);
}

/** For the catalogue cards: read the lists again after a director's change. */
export function useRefreshCentreLists() {
  const client = useQueryClient();
  return useMemo(() => () => client.invalidateQueries({ queryKey: CENTRE_LISTS_KEY }), [client]);
}
