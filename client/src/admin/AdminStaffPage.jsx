import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react'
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
import { cn } from '../design-system/utilities/cn'
import { useAdminAuth } from './AdminAuthContext'
import { adminApi } from './lib/adminApi'

const ROLE_TONES = {
  OWNER: 'brand',
  MANAGER: 'ink',
  ORDER_MANAGER: 'info',
  BAKER: 'champagne',
  INVENTORY_MANAGER: 'warning',
  MARKETING: 'sand',
}

function formatDate(value, withTime = false) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  })
}

function initials(name, fallback = 'ST') {
  return (
    (name || fallback)
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('') || fallback
  )
}

function roleGrantsFor(catalog, role) {
  const entry = catalog?.roles?.find((item) => item.role === role)
  return entry?.permissions ?? []
}

function permissionGroups(catalog) {
  return catalog?.groups ?? []
}

export function AdminStaffPage() {
  const { can, shopMembership } = useAdminAuth()
  const canManage = can('staff.manage')
  const [members, setMembers] = useState([])
  const [catalog, setCatalog] = useState(null)
  const [actor, setActor] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState(null)
  const [editor, setEditor] = useState(null)
  const [pending, setPending] = useState(null)
  const [busyId, setBusyId] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const result = await adminApi.listStaff()
      setMembers(result.members)
      setCatalog(result.catalog)
      setActor(result.actor)
    } catch (loadError) {
      setError(loadError?.message || 'The team could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const activeCount = members.filter((member) => member.isActive).length
  const isOwner = (actor?.role ?? shopMembership?.role) === 'OWNER'

  const summary = useMemo(() => {
    const roles = new Set(members.filter((member) => member.isActive).map((member) => member.role))
    return { activeCount, inactiveCount: members.length - activeCount, roleCount: roles.size }
  }, [members, activeCount])

  function handleSaved(member, created) {
    setFeedback({
      tone: 'success',
      title: created ? 'Team member added' : 'Team member updated',
      message: created
        ? `${member.name} can now sign in with the password you set. Share it privately.`
        : `${member.name}'s access was updated.`,
    })
    setEditor(null)
    load()
  }

  async function handleReset(member) {
    setBusyId(member.id)
    setFeedback(null)
    try {
      const result = await adminApi.sendStaffPasswordReset(member.id)
      setFeedback({
        tone: 'success',
        title: 'Reset link created',
        message: `Send this one-hour link to ${member.email}. They will choose a new password.`,
        token: result?.resetToken ?? null,
      })
    } catch (resetError) {
      setFeedback({
        tone: 'warning',
        title: 'Reset link failed',
        message: resetError?.message || 'The reset link could not be created.',
      })
    } finally {
      setBusyId('')
    }
  }

  async function handleRevokeSessions(member) {
    setBusyId(member.id)
    try {
      const result = await adminApi.revokeStaffSessions(member.id)
      setPending(null)
      setFeedback({
        tone: 'success',
        title: 'Devices signed out',
        message: `${result?.revoked ?? 0} active session${result?.revoked === 1 ? '' : 's'} for ${member.name} were revoked.`,
      })
    } catch (revokeError) {
      setPending(null)
      setFeedback({
        tone: 'warning',
        title: 'Sessions could not be revoked',
        message: revokeError?.message || 'Please try again.',
      })
    } finally {
      setBusyId('')
    }
  }

  async function handleToggleActive(member) {
    setBusyId(member.id)
    try {
      const updated = await adminApi.updateStaff(member.id, { isActive: !member.isActive })
      setPending(null)
      setFeedback({
        tone: 'success',
        title: updated.isActive ? 'Access restored' : 'Access paused',
        message: updated.isActive
          ? `${updated.name} can sign in to the studio desk again.`
          : `${updated.name} was signed out on every device and can no longer open the desk.`,
      })
      load()
    } catch (toggleError) {
      setPending(null)
      setFeedback({
        tone: 'warning',
        title: 'Access could not be changed',
        message: toggleError?.message || 'Please try again.',
      })
    } finally {
      setBusyId('')
    }
  }

  const canTouch = (member) => isOwner || member.role !== 'OWNER'

  return (
    <Container>
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <Eyebrow rule>Studio desk</Eyebrow>
          <h1 className="mt-4 font-display text-[2.6rem] leading-none tracking-[-0.03em] text-ink sm:text-5xl">
            Team
          </h1>
          <p className="mt-4 max-w-2xl text-[0.88rem] leading-relaxed text-muted">
            Give every teammate only the access their work needs. Roles set a baseline and you can
            grant individual permissions on top.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" icon={RefreshCw} loading={loading} onClick={load}>
            Refresh
          </Button>
          {canManage ? (
            <Button size="sm" icon={Plus} onClick={() => setEditor({ mode: 'create' })}>
              Add team member
            </Button>
          ) : null}
        </div>
      </div>

      <div className="mt-8 grid gap-3 sm:grid-cols-3">
        {[
          { label: 'Active accounts', value: summary.activeCount, icon: UserCheck },
          { label: 'Paused accounts', value: summary.inactiveCount, icon: UserX },
          { label: 'Roles in use', value: summary.roleCount, icon: ShieldCheck },
        ].map(({ label, value, icon: Icon }) => (
          <div key={label} className="rounded-md border border-line/75 bg-paper p-4">
            <div className="flex items-center justify-between">
              <span className="text-[0.56rem] font-medium uppercase tracking-[0.18em] text-muted">
                {label}
              </span>
              <Icon className="size-4 text-brand" strokeWidth={1.6} aria-hidden="true" />
            </div>
            <p className="mt-2 font-display text-3xl text-ink">{value}</p>
          </div>
        ))}
      </div>

      {feedback ? (
        <Notice tone={feedback.tone} className="mt-6" title={feedback.title}>
          <p>{feedback.message}</p>
          {feedback.token ? (
            <div className="mt-3">
              <p className="text-[0.62rem] font-medium uppercase tracking-[0.16em] text-brand">
                Development shortcut
              </p>
              <p className="mt-1 text-[0.76rem] leading-relaxed">
                Mail delivery is not configured yet, so this local build can open the reset page
                directly.
              </p>
              <Button
                to={`/admin/reset-password?token=${encodeURIComponent(feedback.token)}`}
                variant="outline"
                size="sm"
                className="mt-3"
              >
                Open reset page
              </Button>
            </div>
          ) : null}
        </Notice>
      ) : null}

      {error ? (
        <Notice tone="warning" className="mt-6" title="Team unavailable">
          {error}
        </Notice>
      ) : null}

      {loading && members.length === 0 ? (
        <div className="mt-10 flex items-center gap-3 text-[0.7rem] uppercase tracking-[0.18em] text-muted">
          <Loader2 className="size-4 animate-spin text-brand" aria-hidden="true" />
          Loading the team
        </div>
      ) : members.length === 0 ? (
        <EmptyState
          icon={Users}
          className="mt-10 rounded-md border border-line/75 bg-paper"
          title="No team members yet"
          description="Add the people who run the studio desk. They will only see the sections their role allows."
          action={
            canManage ? (
              <Button size="sm" icon={Plus} onClick={() => setEditor({ mode: 'create' })}>
                Add team member
              </Button>
            ) : null
          }
        />
      ) : (
        <ul className="mt-6 grid grid-cols-1 gap-3 lg:grid-cols-2">
          {members.map((member) => {
            const manageable = canManage && canTouch(member)
            const isSelf = member.userId === shopMembership?.userId
            return (
              <li
                key={member.id}
                className={cn(
                  'min-w-0 rounded-md border bg-paper p-5',
                  member.isActive ? 'border-line/75' : 'border-dashed border-line/70 opacity-80',
                )}
              >
                <div className="flex items-start gap-4">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand/10 text-[0.78rem] font-medium text-brand">
                    {initials(member.name, member.email)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-[0.95rem] font-medium text-ink">{member.name}</p>
                      {isSelf ? (
                        <Badge tone="outline">You</Badge>
                      ) : null}
                      {member.isActive ? null : <Badge tone="warning">Paused</Badge>}
                    </div>
                    <p className="mt-1 flex min-w-0 items-center gap-1.5 truncate text-[0.76rem] text-muted">
                      <Mail className="size-3.5 shrink-0" aria-hidden="true" />
                      {member.email}
                    </p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <Badge tone={ROLE_TONES[member.role] ?? 'neutral'}>{member.roleLabel}</Badge>
                      <span className="text-[0.6rem] uppercase tracking-[0.14em] text-muted">
                        {member.effectivePermissions.includes('*')
                          ? 'All permissions'
                          : `${member.effectivePermissions.length} permissions`}
                      </span>
                      <span className="text-[0.6rem] uppercase tracking-[0.14em] text-muted">
                        Last sign-in {formatDate(member.lastLoginAt, true)}
                      </span>
                    </div>

                    {manageable ? (
                      <div className="mt-4 flex flex-wrap gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          icon={Pencil}
                          onClick={() => setEditor({ mode: 'edit', member })}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={KeyRound}
                          loading={busyId === member.id}
                          onClick={() => handleReset(member)}
                        >
                          Reset password
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={LogOut}
                          onClick={() => setPending({ type: 'sessions', member })}
                        >
                          Sign out devices
                        </Button>
                        {isSelf ? null : (
                          <Button
                            variant={member.isActive ? 'ghost' : 'sand'}
                            size="sm"
                            icon={member.isActive ? UserX : UserCheck}
                            onClick={() => setPending({ type: 'access', member })}
                          >
                            {member.isActive ? 'Pause access' : 'Restore access'}
                          </Button>
                        )}
                      </div>
                    ) : null}
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {editor ? (
        <StaffDialog
          key={editor.mode === 'edit' ? editor.member.id : 'new'}
          editor={editor}
          catalog={catalog}
          actorRole={actor?.role ?? shopMembership?.role}
          actorUserId={shopMembership?.userId}
          onClose={() => setEditor(null)}
          onSaved={handleSaved}
        />
      ) : null}

      <Dialog
        open={Boolean(pending)}
        onClose={() => setPending(null)}
        size="sm"
        title={pending?.type === 'access' ? 'Change studio access?' : 'Sign out every device?'}
        description={
          pending?.type === 'access'
            ? pending?.member?.isActive
              ? `${pending?.member?.name} will be signed out immediately and blocked from the studio desk until you restore access.`
              : `${pending?.member?.name} will be able to sign in again with their existing password.`
            : `${pending?.member?.name} will need to sign in again on every device. Their password does not change.`
        }
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setPending(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              loading={busyId === pending?.member?.id}
              onClick={() =>
                pending?.type === 'access'
                  ? handleToggleActive(pending.member)
                  : handleRevokeSessions(pending.member)
              }
            >
              Confirm
            </Button>
          </div>
        }
      >
        <div className="px-6 py-5 text-[0.82rem] leading-relaxed text-muted">
          Permissions are enforced by the bakery API, so hidden menu items are never the only
          protection.
        </div>
      </Dialog>
    </Container>
  )
}

function StaffDialog({ editor, catalog, actorRole, actorUserId, onClose, onSaved }) {
  const member = editor?.mode === 'edit' ? editor.member : null
  const [form, setForm] = useState({
    name: member?.name ?? '',
    email: member?.email ?? '',
    phone: member?.phone ?? '',
    password: '',
    role: member?.role ?? 'ORDER_MANAGER',
    extras: Array.isArray(member?.permissions) ? member.permissions : [],
    isActive: member?.isActive ?? true,
  })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const roleGrants = roleGrantsFor(catalog, form.role)
  const allGrants = roleGrants.includes('*')
  const isSelf = member?.userId === actorUserId
  const roleOptions = (catalog?.roles ?? []).filter(
    (role) => role.role !== 'OWNER' || actorRole === 'OWNER' || member?.role === 'OWNER',
  )

  function toggleExtra(key) {
    setForm((current) => ({
      ...current,
      extras: current.extras.includes(key)
        ? current.extras.filter((item) => item !== key)
        : [...current.extras, key],
    }))
  }

  async function handleSubmit(event) {
    event?.preventDefault()
    setError('')

    if (form.name.trim().length < 2) {
      setError('Enter the team member’s name.')
      return
    }
    if (!member && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim())) {
      setError('Enter a valid email address.')
      return
    }
    if (!member && form.password.length < 8) {
      setError('Set a temporary password with at least 8 characters.')
      return
    }

    setSaving(true)
    try {
      const payload = {
        name: form.name.trim(),
        phone: form.phone.trim(),
        role: form.role,
        permissions: form.extras,
        ...(member ? { isActive: form.isActive } : {}),
      }

      const saved = member
        ? await adminApi.updateStaff(member.id, payload)
        : await adminApi.createStaff({
            ...payload,
            email: form.email.trim().toLowerCase(),
            password: form.password,
          })

      onSaved(saved, !member)
    } catch (saveError) {
      setError(saveError?.message || 'The team member could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={member ? `Edit ${member.name}` : 'Add a team member'}
      description={
        member
          ? 'Adjust the role, individual permissions or access state. Backend guards apply immediately.'
          : 'Create the account and hand over the temporary password privately.'
      }
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[0.62rem] uppercase tracking-[0.14em] text-muted">
            {allGrants
              ? 'Owners always have every permission.'
              : `${roleGrants.length + form.extras.filter((key) => !roleGrants.includes(key)).length} effective permissions`}
          </p>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button size="sm" loading={saving} onClick={handleSubmit}>
              {member ? 'Save changes' : 'Create account'}
            </Button>
          </div>
        </div>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-6 px-6 py-6" noValidate>
        {error ? (
          <Notice tone="warning" title="Could not save">
            {error}
          </Notice>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" htmlFor="staff-name" required>
            <Input
              id="staff-name"
              value={form.name}
              onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
              placeholder="Full name"
              autoFocus
              required
            />
          </Field>

          <Field label="Email address" htmlFor="staff-email" required>
            <Input
              id="staff-email"
              type="email"
              value={form.email}
              onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
              placeholder="name@email.com"
              disabled={Boolean(member)}
              required
            />
          </Field>

          <Field label="Phone" htmlFor="staff-phone" hint="Optional, for order questions.">
            <Input
              id="staff-phone"
              value={form.phone}
              onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))}
              placeholder="+91 98765 43210"
            />
          </Field>

          <Field label="Role" htmlFor="staff-role" required>
            <Select
              id="staff-role"
              value={form.role}
              onChange={(event) => setForm((current) => ({ ...current, role: event.target.value }))}
              disabled={isSelf}
            >
              {roleOptions.map((role) => (
                <option key={role.role} value={role.role}>
                  {role.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        {member ? (
          <div className="flex items-center justify-between gap-4 rounded-sm border border-line/70 bg-sand/30 px-4 py-3">
            <div>
              <p className="text-[0.78rem] font-medium text-ink">Studio access</p>
              <p className="mt-1 text-[0.72rem] text-muted">
                {isSelf
                  ? 'You cannot pause your own account.'
                  : 'Pausing signs them out on every device.'}
              </p>
            </div>
            <Toggle
              checked={form.isActive}
              disabled={isSelf}
              label="Studio access"
              onChange={(value) => setForm((current) => ({ ...current, isActive: value }))}
            />
          </div>
        ) : (
          <Field
            label="Temporary password"
            htmlFor="staff-password"
            hint="At least 8 characters. Share it privately; they can reset it later."
            required
          >
            <Input
              id="staff-password"
              type="text"
              autoComplete="new-password"
              value={form.password}
              onChange={(event) =>
                setForm((current) => ({ ...current, password: event.target.value }))
              }
              placeholder="e.g. vanilla-studio-24"
              required
            />
          </Field>
        )}

        <div>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-[0.72rem] font-medium uppercase tracking-[0.16em] text-ink">
              Permissions
            </h3>
            <p className="text-[0.66rem] text-muted">
              Role grants are locked. Tick extras to widen access for this person.
            </p>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {permissionGroups(catalog).map((group) => (
              <div key={group.key} className="rounded-sm border border-line/70 p-3.5">
                <p className="text-[0.58rem] font-medium uppercase tracking-[0.18em] text-brand">
                  {group.label}
                </p>
                <ul className="mt-2.5 space-y-2">
                  {group.permissions.map((permission) => {
                    const granted = allGrants || roleGrants.includes(permission.key)
                    const checked = granted || form.extras.includes(permission.key)
                    return (
                      <li key={permission.key}>
                        <label
                          className={cn(
                            'flex items-start gap-2.5 text-[0.76rem] leading-snug',
                            granted ? 'text-muted' : 'cursor-pointer text-ink/85',
                          )}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={granted}
                            onChange={() => toggleExtra(permission.key)}
                            className="mt-0.5 size-3.5 rounded-sm border border-line accent-brand"
                          />
                          <span>
                            {permission.label}
                            {granted ? (
                              <span className="ml-1.5 text-[0.58rem] uppercase tracking-[0.12em] text-muted/80">
                                role
                              </span>
                            ) : null}
                          </span>
                        </label>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </form>
    </Dialog>
  )
}
