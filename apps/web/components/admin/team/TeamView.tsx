'use client';

import {
  ADMIN_INVITE_TTL_DAYS,
  emailSchema,
  LOCALES,
  type Locale,
  type TeamInvite,
  type TeamMember,
} from '@bloom-builder/shared';
import { UserPlus } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Select } from '@/components/ui/Dropdown';
import { Menu } from '@/components/ui/Menu';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { useSession } from '@/lib/auth/use-session';
import { useErrorText } from '@/lib/errors';
import { formatDateTime } from '@/lib/format-date';
import {
  useInviteAdmin,
  useRemoveAdmin,
  useResendInvite,
  useRevokeInvite,
  useTeam,
} from '@/lib/queries/admin';
import { AdminPageHeader, AdminPanel, LoadError, TableSkeleton } from '../ui';
import { useLingering } from '@/lib/motion/use-lingering';
import { ConfirmModal } from '@/components/ui/ConfirmModal';

function InviteModal({ onClose, open = true }: { onClose: () => void; open?: boolean }) {
  const t = useTranslations('Admin.team');
  const tLanguage = useTranslations('Language');
  const tCommon = useTranslations('Common');
  const toast = useToast();
  const errorText = useErrorText();
  const invite = useInviteAdmin();
  const [email, setEmail] = useState('');
  const [language, setLanguage] = useState<Locale>(useLocale() as Locale);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) {
      setFieldError(t('emailInvalid'));
      return;
    }
    setFieldError(null);
    try {
      await invite.mutateAsync({ email: parsed.data, locale: language });
      toast(t('invited', { email: parsed.data }), { tone: 'success' });
      onClose();
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('inviteTitle')}
      description={t('inviteBody', { days: ADMIN_INVITE_TTL_DAYS })}
      size="sm"
      dismissible={!invite.isPending}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={invite.isPending}>
            {tCommon('cancel')}
          </Button>
          <Button type="submit" form="invite-admin" loading={invite.isPending}>
            {t('inviteSend')}
          </Button>
        </>
      }
    >
      <form id="invite-admin" noValidate onSubmit={submit} className="flex flex-col gap-4">
        <Field label={t('inviteEmail')} error={fieldError ?? undefined} required>
          {(f) => (
            <Input
              {...f}
              type="email"
              inputMode="email"
              autoComplete="off"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          )}
        </Field>
        <Field label={t('inviteLanguage')}>
          {(f) => (
            <Select
              {...f}
              value={language}
              onChange={(value) => setLanguage(value as Locale)}
              options={LOCALES.map((option) => ({
                value: option,
                label: tLanguage(`name.${option}`),
              }))}
            />
          )}
        </Field>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}

/** Initial in a soft circle (the team has no photos). */
function Avatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden
      className="grid size-11 shrink-0 place-items-center rounded-full bg-cloud-2 text-base font-medium text-ink"
    >
      {name.trim().slice(0, 1).toUpperCase() || '·'}
    </span>
  );
}

/**
 * /admin/team (M5.2, docs/SPEC.md §8): the admins (who invited them, since when), open invitations
 * (send again / cancel; expired ones flagged) and the log. Removing an admin asks first; nobody
 * can remove themselves or the owner, and the api keeps at least one admin. Rows reflow — two columns from
 * landscape iPad, one card per row on a phone or portrait iPad; every control is ≥ 44px.
 */
export function TeamView() {
  const t = useTranslations('Admin.team');
  const locale = useLocale() as Locale;
  const toast = useToast();
  const errorText = useErrorText();
  const { user } = useSession();
  const { data, error, refetch, isPending } = useTeam();
  const remove = useRemoveAdmin();
  const resend = useResendInvite();
  const revoke = useRevokeInvite();
  const [inviting, setInviting] = useState(false);
  const inviteShown = useLingering(inviting);
  const [removing, setRemoving] = useState<TeamMember | null>(null);
  const [cancelling, setCancelling] = useState<TeamInvite | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  async function resendInvite(invite: TeamInvite) {
    try {
      await resend.mutateAsync(invite.id);
      toast(t('resent', { email: invite.email }), { tone: 'success' });
    } catch (err) {
      toast(errorText(err), { tone: 'error' });
    }
  }

  const header = (
    <AdminPageHeader
      title={t('title')}
      description={t('description', { days: ADMIN_INVITE_TTL_DAYS })}
      actions={
        <Button
          onClick={() => setInviting(true)}
          icon={<UserPlus aria-hidden strokeWidth={1.8} className="size-4" />}
        >
          {t('invite')}
        </Button>
      }
    />
  );

  if (error && !data) {
    return (
      <>
        {header}
        <LoadError message={errorText(error)} onRetry={() => void refetch()} />
      </>
    );
  }
  if (isPending || !data) {
    return (
      <>
        {header}
        <TableSkeleton rows={4} />
      </>
    );
  }

  const actorName = (name: string | undefined) => name ?? t('someone');

  return (
    <>
      {header}
      <div className="grid gap-4 desk:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] desk:items-start">
        <div className="flex min-w-0 flex-col gap-4">
          <AdminPanel title={t('members', { count: data.members.length })}>
            <ul className="flex flex-col" aria-label={t('members', { count: data.members.length })}>
              {data.members.map((m) => {
                const self = m.id === user?.id;
                return (
                  <li
                    key={m.id}
                    className="flex min-h-16 items-center gap-3 border-t border-line py-3 first:border-t-0 first:pt-0"
                  >
                    <Avatar name={m.name} />
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="flex flex-wrap items-center gap-2 font-medium text-ink">
                        <span className="truncate">{m.name}</span>
                        {m.isOwner && (
                          <span className="rounded-full bg-peach px-2 py-0.5 text-xs text-price">
                            {t('owner')}
                          </span>
                        )}
                        {self && (
                          <span className="rounded-full bg-cloud-2 px-2 py-0.5 text-xs text-olive-text">
                            {t('you')}
                          </span>
                        )}
                        {m.isDisabled && (
                          <span className="rounded-full bg-cloud-2 px-2 py-0.5 text-xs text-danger">
                            {t('disabled')}
                          </span>
                        )}
                      </span>
                      <span className="truncate text-sm text-muted">{m.email}</span>
                      <span className="text-xs text-muted">
                        {t('since', { date: formatDateTime(m.adminSince, locale) })} ·{' '}
                        {m.invitedBy ? t('invitedBy', { name: m.invitedBy.name }) : t('founding')}
                      </span>
                    </div>
                    {self || m.isOwner ? (
                      <span className="hidden text-xs text-muted md:inline">
                        {t(self ? 'selfHint' : 'ownerHint')}
                      </span>
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="not-disabled:hover:text-danger"
                        onClick={() => {
                          setConfirmError(null);
                          setRemoving(m);
                        }}
                        aria-label={`${t('remove')} ${m.name}`}
                      >
                        {t('remove')}
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          </AdminPanel>

          <AdminPanel title={t('invites', { count: data.invites.length })}>
            {data.invites.length === 0 ? (
              <p className="py-2 text-sm text-muted">{t('noInvites')}</p>
            ) : (
              <ul
                className="flex flex-col"
                aria-label={t('invites', { count: data.invites.length })}
              >
                {data.invites.map((inv) => (
                  <li
                    key={inv.id}
                    className="flex min-h-16 items-center gap-3 border-t border-line py-3 first:border-t-0 first:pt-0"
                  >
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate font-medium text-ink">{inv.email}</span>
                      <span className="text-xs text-muted">
                        {inv.invitedBy ? t('invitedBy', { name: inv.invitedBy.name }) : ''}
                        {inv.invitedBy ? ' · ' : ''}
                        {inv.expired ? (
                          <span className="text-danger">{t('expired')}</span>
                        ) : (
                          t('expiresOn', { date: formatDateTime(inv.expiresAt, locale) })
                        )}
                      </span>
                    </div>
                    <Menu
                      label={t('inviteActions', { email: inv.email })}
                      className="flex md:hidden"
                      items={[
                        {
                          key: 'resend',
                          label: t('resend'),
                          onSelect: () => void resendInvite(inv),
                        },
                        {
                          key: 'cancel',
                          label: t('cancelInvite'),
                          tone: 'danger',
                          onSelect: () => setCancelling(inv),
                        },
                      ]}
                    />
                    <div className="hidden gap-1 md:flex">
                      <Button
                        variant={inv.expired ? 'secondary' : 'ghost'}
                        size="sm"
                        loading={resend.isPending && resend.variables === inv.id}
                        onClick={() => void resendInvite(inv)}
                      >
                        {t('resend')}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="not-disabled:hover:text-danger"
                        onClick={() => {
                          setConfirmError(null);
                          setCancelling(inv);
                        }}
                      >
                        {t('cancelInvite')}
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </AdminPanel>
        </div>

        <AdminPanel title={t('history')} className="min-w-0">
          {data.events.length === 0 ? (
            <p className="py-2 text-sm text-muted">{t('noHistory')}</p>
          ) : (
            <ol className="flex flex-col">
              {data.events.map((e) => (
                <li
                  key={e.id}
                  className="flex flex-col gap-0.5 border-t border-line py-2.5 first:border-t-0 first:pt-0"
                >
                  <span className="text-sm break-words text-ink">
                    {t(`event.${e.type}`, { actor: actorName(e.actor?.name), email: e.email })}
                  </span>
                  <time dateTime={e.at} className="text-xs text-muted tabular-nums">
                    {formatDateTime(e.at, locale)}
                  </time>
                </li>
              ))}
            </ol>
          )}
        </AdminPanel>
      </div>

      {inviteShown && <InviteModal open={inviting} onClose={() => setInviting(false)} />}
      <ConfirmModal
        open={removing !== null}
        onClose={() => setRemoving(null)}
        title={t('removeTitle', { name: removing?.name ?? '' })}
        description={t('removeBody', { email: removing?.email ?? '' })}
        confirmLabel={t('remove')}
        pending={remove.isPending}
        error={confirmError}
        onConfirm={async () => {
          if (!removing) return;
          try {
            await remove.mutateAsync(removing.id);
            toast(t('removed', { name: removing.name }), { tone: 'success' });
            setRemoving(null);
          } catch (err) {
            setConfirmError(errorText(err));
          }
        }}
      />
      <ConfirmModal
        open={cancelling !== null}
        onClose={() => setCancelling(null)}
        title={t('cancelTitle', { email: cancelling?.email ?? '' })}
        description={t('cancelBody')}
        confirmLabel={t('cancelConfirm')}
        pending={revoke.isPending}
        error={confirmError}
        onConfirm={async () => {
          if (!cancelling) return;
          try {
            await revoke.mutateAsync(cancelling.id);
            toast(t('cancelled'), { tone: 'success' });
            setCancelling(null);
          } catch (err) {
            setConfirmError(errorText(err));
          }
        }}
      />
    </>
  );
}
