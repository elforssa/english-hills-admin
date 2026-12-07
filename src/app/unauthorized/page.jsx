'use client';

import { ShieldOff } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { isRoleClosed } from '@/lib/modules.mjs';
import { useCentre } from '@/lib/centre/CentreProvider';

export default function UnauthorizedPage() {
  const { user, role, modules, logout } = useAuth();
  const centre = useCentre();

  const isPending = !role || role === 'pending';
  // Module switches (plan MSW-r2): the person's whole space is off. Decided from the
  // session's own role and switches, never from the address. No data is shown.
  const notActivated = !isPending && ['teacher', 'parent', 'student'].includes(role) && isRoleClosed(role, modules);

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50">
      <div className="max-w-md w-full bg-white rounded-2xl shadow-lg border border-slate-100 p-8 text-center">
        <div className="w-14 h-14 rounded-full bg-amber-100 flex items-center justify-center mx-auto mb-5">
          <ShieldOff size={24} className="text-amber-600" />
        </div>

        {notActivated ? (
          <>
            <h1 className="text-xl font-bold text-foreground mb-2">Cet espace n&apos;est pas activé</h1>
            <p className="text-sm text-muted-foreground mb-6 leading-relaxed">
              Cet espace n&apos;est pas activé pour le centre. Pour toute question, contactez l&apos;accueil.
            </p>
          </>
        ) : isPending ? (
          <>
            <h1 className="text-xl font-bold text-foreground mb-2">
              Compte en attente d&apos;activation
            </h1>
            <p className="text-sm text-muted-foreground mb-6 leading-relaxed">
              Votre compte est en attente d&apos;activation. Veuillez contacter l&apos;administration {centre.short_name}.
            </p>
          </>
        ) : (
          <>
            <h1 className="text-xl font-bold text-foreground mb-2">Accès non autorisé</h1>
            <p className="text-sm text-muted-foreground mb-6 leading-relaxed">
              Votre compte ne dispose pas des permissions nécessaires pour accéder à cette page.
            </p>
          </>
        )}

        {user && (
          <div className="text-xs text-muted-foreground mb-5 p-3 rounded-lg bg-muted">
            Connecté en tant que <strong className="text-foreground">{user.email}</strong>
            {role && role !== 'pending' && (
              <> · rôle <strong className="text-foreground">{role}</strong></>
            )}
          </div>
        )}

        <button
          onClick={logout}
          className="text-xs text-muted-foreground hover:text-foreground transition"
        >
          Se déconnecter
        </button>
      </div>
    </div>
  );
}
