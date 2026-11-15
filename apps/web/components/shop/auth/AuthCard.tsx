import type { ReactNode } from 'react';
import { Panel } from '@/components/ui/Panel';

/** Narrow centred card for /login and /register. */
export function AuthCard({
  title,
  lead,
  children,
  footer,
}: {
  title: string;
  lead: string;
  children: ReactNode;
  footer: ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-md px-4 pt-4 pb-16 md:pt-10">
      <Panel>
        <h1 className="text-xl font-medium text-ink md:text-2xl">{title}</h1>
        <p className="mt-1 mb-6 text-sm text-muted">{lead}</p>
        {children}
      </Panel>
      <p className="mt-6 text-center text-sm text-muted">{footer}</p>
    </div>
  );
}
