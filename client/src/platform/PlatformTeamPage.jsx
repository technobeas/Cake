import { useCallback, useEffect, useMemo, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { KeyRound, Loader2, Pencil, ShieldCheck, UserPlus, Users } from 'lucide-react'
import { Badge } from '../design-system/components/badges/Badge'
import { Button } from '../design-system/components/buttons/Button'
import { EmptyState } from '../design-system/components/feedback/EmptyState'
import { Notice } from '../design-system/components/feedback/Notice'
import { Field } from '../design-system/components/forms/Field'
import { Input } from '../design-system/components/forms/Input'
import { Select } from '../design-system/components/forms/Select'
import { Toggle } from '../design-system/components/forms/Toggle'
import { Dialog } from '../design-system/components/overlays/Dialog'
import { Container } from '../design-system/components/layout/Container'
import { Eyebrow } from '../design-system/components/typography/Eyebrow'
import { relativeTime } from '../design-system/utilities/dates'
import { usePlatformAuth } from './PlatformAuthContext'
import { platformApi } from './lib/platformApi'
import { formatPlatformDate, Stat, Th } from './components/PlatformUi'

const ROLE_META = {
  OWNER: {
    label: 'Owner',
    tone: 'brand',
    description: 'Full platform access, including the platform team and shop creation.',
  },
  ADMIN: {
    label: 'Admin',
    tone: 'info',
    description: 'Can onboard and change bakeries, domains and statuses.',
  },
  SUPPORT: {
    label: 'Support',
    tone: 'neutral',
    description: 'Read-only access to bakeries, domains and the audit trail.',
  },
}

const ROLE_OPTIONS = Object.entries(ROLE_META).map(([value, meta]) => ({
  value,
  label: meta.label,
}))

const EMPTY_FORM = {
  name: '',
  email: '',
  phone: '',
  password: '',
  platformRole: 'SUPPORT',
  isActive: true,
}

function RoleBadge({ role }) {
  const meta = ROLE_META[role] ?? { label: role, tone: 'neutral' }
  return <Badge tone={meta.tone}>{meta.label}</Badge>
}

export function PlatformTeamPage() {
  const { user } = usePlatformAuth()
  const isOwner = user?.platformRole === 'OWNER'
  const [team, setTeam] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [dialog, setDialog] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setTeam(await platformApi.listTeam())
    } catch (loadError) {
      setError(loadError?.message || 'The platform team could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const counts = useMemo(() => {
    return team.reduce(
      (total, member) => {
        if (!member.isActive) return total
        total.active += 1
        if (member.platformRole === 'OWNER') total.owners += 1
        if (member.platformRole === 'ADMIN') total.admins += 1
        if (member.platformRole === 'SUPPORT') total.support += 1
        return total
      },
      { active: 0, owners: 0, admins: 0, support: 0 },
    )
  }, [team])

  function openInvite() {
    setForm(EMPTY_FORM)
    setSaveError('')
    setDialog({ mode: 'invite' })
  }

  function openEdit(member) {
    setForm({
      name: member.name ?? '',
      email: member.email ?? '',
      phone: member.phone ?? '',
      password: '',
      platformRole: member.platformRole ?? 'SUPPORT',
      isActive: member.isActive,
    })
    setSaveError('')
    setDialog({ mode: 'edit', member })
  }

  function setField(key, value) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (!dialog) return
    setSaveError('')

    if (!form.name.trim()) {
      setSaveError('Enter the administrator’s name.')
      return
    }
    if (dialog.mode === 'invite' && !form.email.trim()) {
      setSaveError('Enter the email address for the new administrator.')
      return
    }
    if (dialog.mode === 'invite' && form.password.length < 8) {
      setSaveError('Set a temporary password of at least 8 characters.')
      return
    }

    setSaving(true)
    try {
      if (dialog.mode === 'invite') {
        await platformApi.createTeamMember({
          name: form.name.trim(),
          email: form.email.trim(),
          phone: form.phone.trim() || undefined,
          password: form.password,
          platformRole: form.platformRole,
        })
      } else {
        const current = dialog.member
        const changes = {}
        if (form.name.trim() !== (current.name ?? '')) changes.name = form.name.trim()
        if (form.phone.trim() !== (current.phone ?? '')) changes.phone = form.phone.trim()
        if (form.platformRole !== current.platformRole) changes.platformRole = form.platformRole
        if (form.isActive !== current.isActive) changes.isActive = form.isActive
        if (form.password) changes.password = form.password

        if (Object.keys(changes).length === 0) {
          setDialog(null)
          return
        }
        await platformApi.updateTeamMember(current.id, changes)
      }
      setDialog(null)
      await load()
    } catch (submitError) {
      setSaveError(submitError?.message || 'Those details could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  const editingSelf = dialog?.mode === 'edit' && dialog.member.id === user?.id

  if (user && !isOwner) return <Navigate to="/platform" replace />

  return (
    <Container className="space-y-8">
      <header className="flex flex-col gap-5 border-b border-line/60 pb-8 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <Eyebrow rule>Platform · Team</Eyebrow>
          <h1 className="mt-5 font-display text-[2.2rem] leading-tight text-ink sm:text-[2.7rem]">
            Who can run the platform
          </h1>
          <p className="mt-3 text-[0.88rem] leading-relaxed text-muted">
            Owners manage this team and every bakery. Admins onboard and edit bakeries. Support can
            inspect tenants and the audit trail without changing anything.
          </p>
        </div>
        {isOwner ? (
          <Button size="sm" icon={UserPlus} onClick={openInvite}>
            Add administrator
          </Button>
        ) : null}
      </header>

      {error ? (
        <Notice tone="warning" title="The team is unavailable">
          {error}
        </Notice>
      ) : null}

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Administrators" value={team.length} hint="Everyone with platform access" />
        <Stat label="Active" value={counts.active} hint="Accounts able to sign in today" tone="success" />
        <Stat label="Owners" value={counts.owners} hint="At least one owner is always required" tone="brand" />
        <Stat
          label="Admins · Support"
          value={`${counts.admins} · ${counts.support}`}
          hint="Write access · read-only access"
        />
      </dl>

      <section className="rounded-md border border-line/70 bg-paper">
        <div className="flex items-center justify-between gap-3 border-b border-line/60 px-4 py-3">
          <h2 className="flex items-center gap-2 text-[0.6rem] font-medium uppercase tracking-[0.18em] text-brand">
            <ShieldCheck className="size-3.5" aria-hidden="true" />
            Platform access
          </h2>
          <span className="text-[0.66rem] text-muted">
            {team.length} {team.length === 1 ? 'account' : 'accounts'}
          </span>
        </div>

        {loading && team.length === 0 ? (
          <div className="flex items-center justify-center gap-3 py-16 text-[0.68rem] uppercase tracking-[0.18em] text-muted">
            <Loader2 className="size-4 animate-spin text-brand" aria-hidden="true" />
            Loading team
          </div>
        ) : team.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No administrators yet"
            description="Invite the first platform administrator to get started."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[44rem] border-collapse text-left">
              <thead className="border-b border-line/60 bg-sand/25">
                <tr>
                  <Th>Administrator</Th>
                  <Th>Role</Th>
                  <Th>Status</Th>
                  <Th>Last sign-in</Th>
                  <Th className="text-right">Added</Th>
                  {isOwner ? <Th className="text-right">Actions</Th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-line/45">
                {team.map((member) => (
                  <tr key={member.id} className="align-middle hover:bg-sand/20">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand/10 text-[0.66rem] font-medium text-brand">
                          {(member.name || member.email)
                            .split(/\s+/)
                            .filter(Boolean)
                            .slice(0, 2)
                            .map((part) => part[0]?.toUpperCase())
                            .join('')}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-[0.8rem] font-medium text-ink">
                            {member.name}
                            {member.id === user?.id ? (
                              <span className="ml-2 text-[0.6rem] uppercase tracking-[0.12em] text-muted">
                                You
                              </span>
                            ) : null}
                          </p>
                          <p className="truncate text-[0.68rem] text-muted">{member.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <RoleBadge role={member.platformRole} />
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={member.isActive ? 'success' : 'danger'} dot>
                        {member.isActive ? 'Active' : 'Deactivated'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-[0.72rem] text-muted">
                      {member.lastLoginAt ? relativeTime(member.lastLoginAt) : 'Never'}
                    </td>
                    <td className="px-4 py-3 text-right text-[0.72rem] text-muted">
                      {formatPlatformDate(member.createdAt)}
                    </td>
                    {isOwner ? (
                      <td className="px-4 py-3 text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={Pencil}
                          onClick={() => openEdit(member)}
                        >
                          Edit
                        </Button>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Dialog
        open={Boolean(dialog)}
        onClose={saving ? () => {} : () => setDialog(null)}
        title={dialog?.mode === 'invite' ? 'Add platform administrator' : 'Edit administrator'}
        description={
          dialog?.mode === 'invite'
            ? 'Create the account with a temporary password and share it securely. They can change it later.'
            : 'Role changes, deactivations and password resets are written to the audit trail.'
        }
        size="md"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="ghost" size="sm" onClick={() => setDialog(null)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" form="platform-team-form" size="sm" loading={saving}>
              {dialog?.mode === 'invite' ? 'Create administrator' : 'Save changes'}
            </Button>
          </div>
        }
      >
        <form id="platform-team-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
          {saveError ? (
            <Notice tone="warning" title="We couldn't save this">
              {saveError}
            </Notice>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" htmlFor="team-name" required>
              <Input
                id="team-name"
                value={form.name}
                onChange={(event) => setField('name', event.target.value)}
                required
              />
            </Field>
            <Field label="Role" htmlFor="team-role" hint={ROLE_META[form.platformRole]?.description}>
              <Select
                id="team-role"
                value={form.platformRole}
                onChange={(event) => setField('platformRole', event.target.value)}
              >
                {ROLE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Email" htmlFor="team-email" required={dialog?.mode === 'invite'}>
              <Input
                id="team-email"
                type="email"
                value={form.email}
                onChange={(event) => setField('email', event.target.value)}
                disabled={dialog?.mode === 'edit'}
                placeholder="name@email.com"
              />
            </Field>
            <Field label="Phone" htmlFor="team-phone" optional>
              <Input
                id="team-phone"
                value={form.phone}
                onChange={(event) => setField('phone', event.target.value)}
              />
            </Field>
            <Field
              label={dialog?.mode === 'invite' ? 'Temporary password' : 'New password'}
              htmlFor="team-password"
              optional={dialog?.mode === 'edit'}
              hint={
                dialog?.mode === 'edit'
                  ? 'Leave blank to keep the current password. A reset signs the administrator out everywhere.'
                  : 'At least 8 characters. Share it over a secure channel.'
              }
              className="sm:col-span-2"
            >
              <Input
                id="team-password"
                type="password"
                value={form.password}
                onChange={(event) => setField('password', event.target.value)}
                autoComplete="new-password"
                required={dialog?.mode === 'invite'}
              />
            </Field>
          </div>

          {dialog?.mode === 'edit' ? (
            <div className="flex items-center justify-between gap-4 rounded-md border border-line/70 bg-sand/25 px-4 py-3">
              <div className="flex gap-2.5">
                <KeyRound className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden="true" />
                <div>
                  <p className="text-[0.74rem] font-medium text-ink">Account active</p>
                  <p className="mt-0.5 text-[0.68rem] text-muted">
                    {editingSelf
                      ? 'You cannot deactivate your own account.'
                      : 'Deactivating hides access immediately and revokes every session.'}
                  </p>
                </div>
              </div>
              <Toggle
                checked={form.isActive}
                onChange={(value) => setField('isActive', value)}
                label="Administrator account active"
                disabled={editingSelf}
              />
            </div>
          ) : null}
        </form>
      </Dialog>
    </Container>
  )
}
