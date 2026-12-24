import { useEffect, useState } from 'react'
import { useAdminOutletContext } from '../components/AdminLayout'
import {
  useGetAdminActivityQuery,
  useGetAdminEmailTemplatesQuery,
  useGetAdminSettingsQuery,
  useGetAdminTeamQuery,
  useInviteAdminTeamMemberMutation,
  useRemoveAdminTeamMemberMutation,
  useUpdateAdminEmailTemplateMutation,
  useUpdateAdminSettingsMutation,
  useUpdateAdminTeamRoleMutation,
} from '../services/admin-settings-api'
import type { AdminSettings, AdminStaffRole } from '../services/admin-settings-api'
import './AdminSettingsPage.css'

type Section = 'store' | 'shipping' | 'tax' | 'templates' | 'team' | 'maintenance' | 'activity'
const roleOptions: AdminStaffRole[] = ['owner', 'manager', 'fulfilment', 'support']

function errorMessage(reason: unknown, fallback: string) {
  if (typeof reason === 'object' && reason && 'data' in reason) {
    const response = (reason as { data?: { error?: { message?: string } } }).data
    if (response?.error?.message) return response.error.message
  }
  return fallback
}

function parseRows(value: string) {
  return value.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
    const [country = '', label = '', amount = ''] = line.split(':').map((part) => part.trim())
    return { country: country.toUpperCase(), label, rate: amount ? Number(amount) : Number.NaN }
  })
}

function rateRowsText(rows: { country: string; label: string; rate: number }[]) {
  return rows.map((row) => `${row.country}: ${row.label}: ${row.rate}`).join('\n')
}

export function AdminSettingsPage() {
  const { role } = useAdminOutletContext()
  const [section, setSection] = useState<Section>('store')
  const settingsQuery = useGetAdminSettingsQuery()
  const [settings, setSettings] = useState<AdminSettings | null>(null)
  const [updateSettings, settingsMutation] = useUpdateAdminSettingsMutation()
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState<Exclude<AdminStaffRole, 'owner'>>('support')
  const [templateId, setTemplateId] = useState('')
  const [templateSubject, setTemplateSubject] = useState('')
  const [templateBody, setTemplateBody] = useState('')
  const templatesQuery = useGetAdminEmailTemplatesQuery(undefined, { skip: section !== 'templates' })
  const [updateTemplate, templateMutation] = useUpdateAdminEmailTemplateMutation()
  const teamQuery = useGetAdminTeamQuery(undefined, { skip: section !== 'team' })
  const [inviteMember, invitationMutation] = useInviteAdminTeamMemberMutation()
  const [updateRole] = useUpdateAdminTeamRoleMutation()
  const [removeMember] = useRemoveAdminTeamMemberMutation()
  const [activityPage, setActivityPage] = useState(1)
  const activityQuery = useGetAdminActivityQuery({ page: activityPage }, { skip: section !== 'activity' })

  useEffect(() => {
    if (settingsQuery.data?.settings) setSettings(settingsQuery.data.settings)
  }, [settingsQuery.data])

  useEffect(() => {
    const selected = templatesQuery.data?.data.find((template) => template.id === templateId)
    if (selected) {
      setTemplateSubject(selected.subject)
      setTemplateBody(selected.body)
    } else if (templatesQuery.data?.data[0] && !templateId) {
      setTemplateId(templatesQuery.data.data[0].id)
    }
  }, [templatesQuery.data, templateId])

  const setStore = (key: keyof AdminSettings['store'], value: string) => {
    setSettings((current) => current ? { ...current, store: { ...current.store, [key]: value } } : current)
  }
  const setSocial = (key: keyof AdminSettings['store']['socialLinks'], value: string) => {
    setSettings((current) => current ? {
      ...current,
      store: { ...current.store, socialLinks: { ...current.store.socialLinks, [key]: value } },
    } : current)
  }
  const setShipping = (patch: Partial<AdminSettings['shipping']>) => {
    setSettings((current) => current ? { ...current, shipping: { ...current.shipping, ...patch } } : current)
  }
  const setTax = (patch: Partial<AdminSettings['tax']>) => {
    setSettings((current) => current ? { ...current, tax: { ...current.tax, ...patch } } : current)
  }
  const saveSettings = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!settings) return
    setError('')
    setNotice('')
    try {
      await updateSettings(settings).unwrap()
      setNotice('Settings saved.')
    } catch (reason) {
      setError(errorMessage(reason, 'Settings could not be saved. Check the values and try again.'))
    }
  }
  const saveTemplate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!templateId) return
    setError('')
    setNotice('')
    try {
      await updateTemplate({ id: templateId, subject: templateSubject, body: templateBody }).unwrap()
      await templatesQuery.refetch()
      setNotice('Email template saved.')
    } catch (reason) {
      setError(errorMessage(reason, 'Email template could not be saved.'))
    }
  }
  const changeTeamMember = async (userId: string, update: { role?: AdminStaffRole; status?: 'active' | 'invited' | 'revoked' }) => {
    setError('')
    setNotice('')
    try {
      await updateRole({ userId, ...update }).unwrap()
      await teamQuery.refetch()
      setNotice(update.status ? 'Team member status updated.' : 'Team role updated.')
    } catch (reason) {
      setError(errorMessage(reason, 'Team role could not be updated.'))
    }
  }
  const invite = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setNotice('')
    try {
      const result = await inviteMember({ email: inviteEmail, role: inviteRole }).unwrap()
      setInviteEmail('')
      await teamQuery.refetch()
      setNotice(result.message)
    } catch (reason) {
      setError(errorMessage(reason, 'Invitation could not be sent. Check the Supabase Auth email setup.'))
    }
  }
  const remove = async (userId: string, email: string) => {
    if (!window.confirm(`Remove ${email} from the ONYX team?`)) return
    setError('')
    setNotice('')
    try {
      await removeMember(userId).unwrap()
      await teamQuery.refetch()
      setNotice('Team access revoked.')
    } catch (reason) {
      setError(errorMessage(reason, 'Team member could not be removed.'))
    }
  }

  const sections: { id: Section; label: string }[] = [
    { id: 'store', label: 'Store & social' },
    { id: 'shipping', label: 'Shipping' },
    { id: 'tax', label: 'Currency & tax' },
    { id: 'templates', label: 'Email templates' },
    ...(role === 'owner' ? [{ id: 'team' as const, label: 'Team' }] : []),
    { id: 'maintenance', label: 'Maintenance' },
    { id: 'activity', label: 'Activity log' },
  ]

  return <>
    <main className="admin-settings-shell">
      <div className="admin-settings-heading">
        <div>
          <p className="eyebrow">ONYX / OPERATIONS</p>
          <p>Manage store details, shipping, team access and operational preferences.</p>
        </div>
      </div>

      <nav aria-label="Admin settings sections" className="admin-settings-nav">
        {sections.map((item) => <button
          aria-current={section === item.id ? 'page' : undefined}
          className={section === item.id ? 'is-active' : ''}
          key={item.id}
          onClick={() => { setSection(item.id); setNotice(''); setError('') }}
          type="button"
        >{item.label}</button>)}
      </nav>

      {notice && <p className="admin-settings-notice" role="status">{notice}</p>}
      {error && <p className="admin-settings-error" role="alert">{error}</p>}
      {settingsQuery.isLoading && <p aria-live="polite" className="admin-settings-state">Loading store settings…</p>}
      {settingsQuery.isError && <p className="admin-settings-error" role="alert">Settings could not be loaded. Verify your team access and try again.</p>}
      {!settingsQuery.isLoading && !settingsQuery.isError && !settings && <p className="admin-settings-state">No settings are available.</p>}

      {settings && section === 'store' && <form className="admin-settings-card" onSubmit={saveSettings}>
        <div className="admin-settings-card-heading"><div><h2>STORE INFORMATION</h2><p>Customer-facing identity and contact details.</p></div></div>
        <div className="admin-settings-grid">
          <label>Store name<input autoComplete="organization" maxLength={120} onChange={(event) => setStore('storeName', event.target.value)} required value={settings.store.storeName} /></label>
          <label>Contact email<input autoComplete="email" maxLength={254} onChange={(event) => setStore('contactEmail', event.target.value)} type="email" value={settings.store.contactEmail} /></label>
          <label>Phone<input autoComplete="tel" maxLength={40} onChange={(event) => setStore('phone', event.target.value)} value={settings.store.phone} /></label>
          <label>Logo URL<input maxLength={2048} onChange={(event) => setStore('logoUrl', event.target.value)} type="url" value={settings.store.logoUrl} /></label>
          <label className="admin-settings-wide">Store address<textarea maxLength={500} onChange={(event) => setStore('address', event.target.value)} rows={3} value={settings.store.address} /></label>
          <label>Instagram URL<input maxLength={2048} onChange={(event) => setSocial('instagram', event.target.value)} type="url" value={settings.store.socialLinks.instagram} /></label>
          <label>Facebook URL<input maxLength={2048} onChange={(event) => setSocial('facebook', event.target.value)} type="url" value={settings.store.socialLinks.facebook} /></label>
          <label>TikTok URL<input maxLength={2048} onChange={(event) => setSocial('tiktok', event.target.value)} type="url" value={settings.store.socialLinks.tiktok} /></label>
          <label className="admin-settings-wide">Footer text<textarea maxLength={2000} onChange={(event) => setStore('footerText', event.target.value)} rows={3} value={settings.store.footerText} /></label>
        </div>
        <button className="pill-button pill-button--dark" disabled={settingsMutation.isLoading}>{settingsMutation.isLoading ? 'SAVING…' : 'SAVE STORE DETAILS'}</button>
      </form>}

      {settings && section === 'shipping' && <form className="admin-settings-card" onSubmit={saveSettings}>
        <div className="admin-settings-card-heading"><div><h2>SHIPPING</h2><p>Countries, rates, and free-shipping thresholds are applied to Stripe checkout.</p></div></div>
        <div className="admin-settings-grid">
          <label className="admin-settings-wide">Enabled countries (ISO 3166-1 alpha-2, comma-separated)
            <input aria-describedby="settings-country-help" onChange={(event) => setShipping({ countries: event.target.value.split(',').map((country) => country.trim().toUpperCase()).filter(Boolean) })} value={settings.shipping.countries.join(', ')} />
            <small id="settings-country-help">Example: US, CA, GB</small>
          </label>
          <label className="admin-settings-wide">Shipping rates (one per line: country: label: amount)
            <textarea aria-describedby="settings-rates-help" onChange={(event) => setShipping({ rates: parseRows(event.target.value) })} rows={5} value={rateRowsText(settings.shipping.rates)} />
            <small id="settings-rates-help">Amounts use the selected store currency.</small>
          </label>
          <label>Free shipping threshold
            <input min="0" onChange={(event) => setShipping({ freeShippingThreshold: event.target.value === '' ? null : Number(event.target.value) })} type="number" value={settings.shipping.freeShippingThreshold ?? ''} />
            <small>Leave blank to disable the threshold.</small>
          </label>
          <label>Currency code
            <input aria-describedby="settings-currency-help" maxLength={3} onChange={(event) => setTax({ currency: event.target.value.toUpperCase() })} value={settings.tax.currency} />
            <small id="settings-currency-help">Three-letter ISO code, e.g. USD.</small>
          </label>
          <label>Minimum delivery days<input max="365" min="0" onChange={(event) => setShipping({ deliveryEstimate: { ...settings.shipping.deliveryEstimate, minDays: Number(event.target.value) } })} type="number" value={settings.shipping.deliveryEstimate.minDays} /></label>
          <label>Maximum delivery days<input max="365" min="0" onChange={(event) => setShipping({ deliveryEstimate: { ...settings.shipping.deliveryEstimate, maxDays: Number(event.target.value) } })} type="number" value={settings.shipping.deliveryEstimate.maxDays} /></label>
        </div>
        <button className="pill-button pill-button--dark" disabled={settingsMutation.isLoading}>{settingsMutation.isLoading ? 'SAVING…' : 'SAVE SHIPPING'}</button>
      </form>}

      {settings && section === 'tax' && <form className="admin-settings-card" onSubmit={saveSettings}>
        <div className="admin-settings-card-heading"><div><h2>CURRENCY & TAX</h2><p>Manage display currency and informational tax rules.</p></div>
          <div aria-label="Stripe integration status" className="admin-settings-status"><span>STRIPE</span><strong>{settingsQuery.data?.integrations.stripeConfigured ? 'CONFIGURED' : 'NOT CONFIGURED'}</strong></div>
        </div>
        <div className="admin-settings-grid">
          <label>Currency code<input aria-describedby="settings-tax-currency-help" maxLength={3} onChange={(event) => setTax({ currency: event.target.value.toUpperCase() })} value={settings.tax.currency} /><small id="settings-tax-currency-help">Three-letter ISO currency code.</small></label>
          <label className="admin-settings-wide">Tax rules (one per line: country: label: percentage)
            <textarea aria-describedby="settings-tax-help" onChange={(event) => setTax({ rules: parseRows(event.target.value) })} rows={6} value={rateRowsText(settings.tax.rules)} />
            <small id="settings-tax-help">Example: US: State sales tax: 8.25. These rules are saved as settings only.</small>
          </label>
        </div>
        <button className="pill-button pill-button--dark" disabled={settingsMutation.isLoading}>{settingsMutation.isLoading ? 'SAVING…' : 'SAVE CURRENCY & TAX'}</button>
      </form>}

      {section === 'templates' && <section className="admin-settings-card">
        <div className="admin-settings-card-heading"><div><h2>EMAIL TEMPLATES</h2><p>Editable content only; sending depends on external Supabase Auth or email-provider setup.</p></div></div>
        {templatesQuery.isLoading && <p aria-live="polite">Loading email templates…</p>}
        {templatesQuery.isError && <p className="admin-settings-error" role="alert">Email templates could not be loaded.</p>}
        {templatesQuery.data && <>
          <p className="admin-settings-info" role="note">{templatesQuery.data.notice}</p>
          <form className="admin-settings-grid" onSubmit={saveTemplate}>
            <label className="admin-settings-wide">Template<select aria-label="Email template" onChange={(event) => setTemplateId(event.target.value)} value={templateId}>
              {templatesQuery.data.data.map((template) => <option key={template.id} value={template.id}>{template.id.replaceAll('_', ' ')}</option>)}
            </select></label>
            <label className="admin-settings-wide">Subject<input maxLength={200} onChange={(event) => setTemplateSubject(event.target.value)} required value={templateSubject} /></label>
            <label className="admin-settings-wide">Message body<textarea maxLength={20000} onChange={(event) => setTemplateBody(event.target.value)} required rows={10} value={templateBody} /></label>
            <button className="pill-button pill-button--dark" disabled={templateMutation.isLoading || !templateId}>{templateMutation.isLoading ? 'SAVING…' : 'SAVE TEMPLATE'}</button>
          </form>
        </>}
      </section>}

      {section === 'team' && <section className="admin-settings-card">
        <div className="admin-settings-card-heading"><div><h2>TEAM ACCESS</h2><p>Invitations are sent through Supabase Auth; roles are enforced by the settings API.</p></div></div>
        <form className="admin-settings-invite" onSubmit={invite}>
          <label>Team member email<input autoComplete="email" onChange={(event) => setInviteEmail(event.target.value)} required type="email" value={inviteEmail} /></label>
          <label>Role<select onChange={(event) => setInviteRole(event.target.value as Exclude<AdminStaffRole, 'owner'>)} value={inviteRole}>
            <option value="manager">Manager</option><option value="fulfilment">Fulfilment</option><option value="support">Support</option>
          </select></label>
          <button className="pill-button pill-button--dark" disabled={invitationMutation.isLoading}>{invitationMutation.isLoading ? 'SENDING…' : 'INVITE TEAM MEMBER'}</button>
        </form>
        {teamQuery.isLoading && <p aria-live="polite">Loading team…</p>}
        {teamQuery.isError && <p className="admin-settings-error" role="alert">Team access is restricted to an owner. Check your account role or invitation.</p>}
        {teamQuery.data?.data.length ? <div className="admin-settings-table-wrap"><table className="admin-settings-table">
          <caption>Current administrator team members</caption>
          <thead><tr><th scope="col">EMAIL</th><th scope="col">ROLE</th><th scope="col">STATUS</th><th scope="col">ADDED</th><th scope="col">ACTIONS</th></tr></thead>
          <tbody>{teamQuery.data.data.map((member) => <tr key={member.user_id}>
            <td>{member.email}</td>
            <td><label className="admin-settings-sr-only" htmlFor={`team-role-${member.user_id}`}>Role for {member.email}</label><select id={`team-role-${member.user_id}`} onChange={(event) => void changeTeamMember(member.user_id, { role: event.target.value as AdminStaffRole })} value={member.role}>
              {roleOptions.map((role) => <option key={role} value={role}>{role}</option>)}
            </select></td>
            <td>{member.status}</td>
            <td>{new Date(member.created_at).toLocaleDateString()}</td>
            <td>{member.status !== 'active' && <button className="text-link" onClick={() => void changeTeamMember(member.user_id, { status: 'active' })} type="button">ACTIVATE</button>} {member.status === 'active' && <button className="text-link" onClick={() => void remove(member.user_id, member.email)} type="button">REVOKE</button>}</td>
          </tr>)}</tbody>
        </table></div> : !teamQuery.isLoading && !teamQuery.isError && <p className="admin-settings-state">No team members found.</p>}
      </section>}

      {settings && section === 'maintenance' && <form className="admin-settings-card" onSubmit={saveSettings}>
        <div className="admin-settings-card-heading"><div><h2>MAINTENANCE MODE</h2><p>Save the maintenance preference and customer-facing message.</p></div></div>
        <label className="admin-settings-toggle"><input checked={settings.maintenance.enabled} onChange={(event) => setSettings({ ...settings, maintenance: { ...settings.maintenance, enabled: event.target.checked } })} type="checkbox" /> Enable maintenance mode</label>
        <label className="admin-settings-field">Maintenance message<textarea maxLength={500} onChange={(event) => setSettings({ ...settings, maintenance: { ...settings.maintenance, message: event.target.value } })} required rows={4} value={settings.maintenance.message} /></label>
        <p className="admin-settings-info" role="note">When enabled, product browsing and checkout pause for customers. Admin access stays available.</p>
        <button className="pill-button pill-button--dark" disabled={settingsMutation.isLoading}>{settingsMutation.isLoading ? 'SAVING…' : 'SAVE MAINTENANCE SETTINGS'}</button>
      </form>}

      {section === 'activity' && <section className="admin-settings-card">
        <div className="admin-settings-card-heading"><div><h2>ACTIVITY LOG</h2><p>Recent settings and team changes recorded by the admin API.</p></div></div>
        {activityQuery.isLoading && <p aria-live="polite">Loading activity…</p>}
        {activityQuery.isError && <p className="admin-settings-error" role="alert">Activity log could not be loaded. Verify your team access.</p>}
        {activityQuery.data?.data.length ? <div className="admin-settings-table-wrap"><table className="admin-settings-table">
          <caption>Administrator activity, newest first</caption>
          <thead><tr><th scope="col">TIME</th><th scope="col">ACTION</th><th scope="col">ENTITY</th><th scope="col">ACTOR</th><th scope="col">DETAILS</th></tr></thead>
          <tbody>{activityQuery.data.data.map((entry) => <tr key={entry.id}>
            <td><time dateTime={entry.created_at}>{new Date(entry.created_at).toLocaleString()}</time></td>
            <td>{entry.action}</td><td>{entry.entity_type}{entry.entity_id ? ` · ${entry.entity_id}` : ''}</td><td>{entry.actor_id ?? 'System'}</td>
            <td><code>{JSON.stringify(entry.details)}</code></td>
          </tr>)}</tbody>
        </table></div> : !activityQuery.isLoading && !activityQuery.isError && <p className="admin-settings-state">No activity recorded yet.</p>}
        {activityQuery.data && activityQuery.data.pagination.totalPages > 1 && <div aria-label="Activity pagination" className="admin-settings-pagination">
          <button className="pill-button pill-button--outline" disabled={activityPage <= 1} onClick={() => setActivityPage((page) => page - 1)} type="button">PREVIOUS</button>
          <span>Page {activityQuery.data.pagination.page} of {activityQuery.data.pagination.totalPages}</span>
          <button className="pill-button pill-button--outline" disabled={activityPage >= activityQuery.data.pagination.totalPages} onClick={() => setActivityPage((page) => page + 1)} type="button">NEXT</button>
        </div>}
      </section>}
    </main>
  </>
}
