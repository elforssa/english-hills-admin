'use client';
// Invariant 11 (plan EDL-r2): while the centre's lists load, or when they cannot be read, a form
// says so in French; its pickers are empty and it saves nothing (listsRefusal()).
import { listsRefusal } from './centreLists.mjs';

export default function ListsNotice({ lists, className = '' }) {
  const message = listsRefusal(lists);
  if (!message) return null;
  const unavailable = lists?.status === 'unavailable';
  return (
    <p role={unavailable ? 'alert' : 'status'} data-lists-notice={lists?.status || 'loading'}
      className={`rounded-md border px-3 py-2 text-sm ${unavailable ? 'border-red-200 bg-red-50 text-red-700' : 'border-slate-200 bg-slate-50 text-slate-600'} ${className}`}>
      {message}
    </p>
  );
}
