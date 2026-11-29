import type { ReactNode } from 'react';
import { Panel } from '@/components/ui/Panel';
import { PageTitle } from '@/components/ui/Heading';

/** Narrow centred card for /login, /register and the email-link pages (M5.2). */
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
        <PageTitle>{title}</PageTitle>
        {lead ? <p className="mt-1 mb-6 text-sm text-muted">{lead}</p> : <div className="mb-5" />}
        {children}
      </Panel>
      <p className="mt-6 text-center text-sm text-muted">{footer}</p>
    </div>
  );
}
