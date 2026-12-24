import { api } from './api'

export type AdminStaffRole = 'owner' | 'manager' | 'fulfilment' | 'support'

export interface AdminSettings {
  store: {
    storeName: string
    contactEmail: string
    phone: string
    address: string
    logoUrl: string
    socialLinks: { instagram: string; facebook: string; tiktok: string }
    footerText: string
  }
  shipping: {
    countries: string[]
    rates: { country: string; label: string; rate: number }[]
    freeShippingThreshold: number | null
    deliveryEstimate: { minDays: number; maxDays: number }
  }
  tax: {
    currency: string
    rules: { country: string; label: string; rate: number }[]
  }
  maintenance: { enabled: boolean; message: string }
}

export interface AdminTeamMember {
  user_id: string
  email: string
  role: AdminStaffRole
  status: 'active' | 'invited' | 'revoked'
  invited_by: string | null
  invited_at: string
  created_at: string
}

export interface AdminActivityEntry {
  id: string
  actor_id: string | null
  action: string
  entity_type: string
  entity_id: string | null
  details: Record<string, unknown>
  created_at: string
}

interface SettingsResponse {
  data: {
    settings: AdminSettings
    updatedAt: string
    integrations: { stripeConfigured: boolean }
  }
}

interface EmailTemplate {
  id: string
  subject: string
  body: string
  updated_at: string
}

export const adminSettingsApi = api.injectEndpoints({
  endpoints: (builder) => ({
    getAdminSettings: builder.query<SettingsResponse['data'], void>({
      query: () => '/api/admin-settings/settings',
      transformResponse: (response: SettingsResponse) => response.data,
    }),
    updateAdminSettings: builder.mutation<{ settings: AdminSettings; updatedAt: string }, AdminSettings>({
      query: (body) => ({ url: '/api/admin-settings/settings', method: 'PATCH', body }),
      transformResponse: (response: { data: { settings: AdminSettings; updatedAt: string } }) => response.data,
    }),
    getAdminEmailTemplates: builder.query<{ data: EmailTemplate[]; notice: string }, void>({
      query: () => '/api/admin-settings/email-templates',
    }),
    updateAdminEmailTemplate: builder.mutation<EmailTemplate, { id: string; subject: string; body: string }>({
      query: ({ id, ...body }) => ({ url: `/api/admin-settings/email-templates/${encodeURIComponent(id)}`, method: 'PUT', body }),
      transformResponse: (response: { data: EmailTemplate }) => response.data,
    }),
    getAdminTeam: builder.query<{ data: AdminTeamMember[] }, void>({
      query: () => '/api/admin-settings/team',
    }),
    inviteAdminTeamMember: builder.mutation<{ data: AdminTeamMember; message: string }, { email: string; role: Exclude<AdminStaffRole, 'owner'> }>({
      query: (body) => ({ url: '/api/admin-settings/team/invitations', method: 'POST', body }),
    }),
    updateAdminTeamRole: builder.mutation<{ data: AdminTeamMember }, { userId: string; role?: AdminStaffRole; status?: AdminTeamMember['status'] }>({
      query: ({ userId, ...body }) => ({ url: `/api/admin-settings/team/${encodeURIComponent(userId)}`, method: 'PATCH', body }),
    }),
    removeAdminTeamMember: builder.mutation<void, string>({
      query: (userId) => ({ url: `/api/admin-settings/team/${encodeURIComponent(userId)}`, method: 'DELETE' }),
    }),
    getAdminActivity: builder.query<{
      data: AdminActivityEntry[]
      pagination: { page: number; limit: number; total: number; totalPages: number }
    }, { page: number }>({
      query: ({ page }) => ({ url: '/api/admin-settings/activity', params: { page, limit: 30 } }),
    }),
  }),
})

export const {
  useGetAdminSettingsQuery,
  useUpdateAdminSettingsMutation,
  useGetAdminEmailTemplatesQuery,
  useUpdateAdminEmailTemplateMutation,
  useGetAdminTeamQuery,
  useInviteAdminTeamMemberMutation,
  useUpdateAdminTeamRoleMutation,
  useRemoveAdminTeamMemberMutation,
  useGetAdminActivityQuery,
} = adminSettingsApi
