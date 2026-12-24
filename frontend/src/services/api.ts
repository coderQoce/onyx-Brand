import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react'
import type { Category, CategoryGroup, Product, ProductPage } from '../types/catalog'
import { clearSession, getAccessToken, getRefreshToken, updateSessionTokens } from '../auth/session'

interface ApiResponse<T> {
  data: T
}

interface CategoryQuery {
  group?: CategoryGroup
}

interface ProductQuery {
  page?: number
  limit?: number
  categoryId?: string
  q?: string
  sort?: 'newest' | 'price_asc' | 'price_desc'
}

interface NewsletterInput {
  email: string
}

const rawBaseQuery = fetchBaseQuery({
  baseUrl: import.meta.env.VITE_API_URL,
  prepareHeaders: (headers) => {
    const token = getAccessToken()
    if (token) headers.set('authorization', `Bearer ${token}`)
    return headers
  },
})

const nonRefreshableAuthEndpoints = new Set([
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/forgot-password',
  '/api/auth/reset-password',
  '/api/auth/refresh',
])

let refreshSessionPromise: Promise<AuthResult['data']['session']> | null = null

async function refreshSession(
  apiContext: Parameters<typeof rawBaseQuery>[1],
  extraOptions: Parameters<typeof rawBaseQuery>[2],
) {
  if (!refreshSessionPromise) {
    const refreshToken = getRefreshToken()
    if (!refreshToken) return null

    refreshSessionPromise = (async () => {
      const refreshed = await rawBaseQuery(
        { url: '/api/auth/refresh', method: 'POST', body: { refreshToken } },
        apiContext,
        extraOptions,
      )
      const session = (refreshed.data as { data?: { session?: AuthResult['data']['session'] } } | undefined)?.data?.session ?? null
      if (session?.access_token && getRefreshToken() === refreshToken) updateSessionTokens(session)
      return session
    })()
  }

  const pendingRefresh = refreshSessionPromise
  try {
    return await pendingRefresh
  } finally {
    if (refreshSessionPromise === pendingRefresh) refreshSessionPromise = null
  }
}

const baseQueryWithReauth: typeof rawBaseQuery = async (args, apiContext, extraOptions) => {
  const accessTokenAtRequest = getAccessToken()
  let result = await rawBaseQuery(args, apiContext, extraOptions)
  const url = typeof args === 'string' ? args : args.url
  const endpoint = url.split('?')[0]
  if (result.error?.status === 401 && !nonRefreshableAuthEndpoints.has(endpoint)) {
    const currentAccessToken = getAccessToken()
    if (currentAccessToken && currentAccessToken !== accessTokenAtRequest) {
      result = await rawBaseQuery(args, apiContext, extraOptions)
    } else {
      const session = await refreshSession(apiContext, extraOptions)
      if (session?.access_token) {
        result = await rawBaseQuery(args, apiContext, extraOptions)
      } else {
        clearSession()
        apiContext.dispatch(api.util.resetApiState())
      }
    }
  }
  return result
}

export const api = createApi({
  reducerPath: 'api',
  baseQuery: baseQueryWithReauth,
  tagTypes: ['Categories', 'Products', 'Orders', 'AdminCategories', 'AccountActions', 'CustomerProfile', 'CustomerAddresses', 'CustomerWishlist', 'CustomerReturns', 'CustomerReviews', 'NotificationPreferences', 'SupportMessages'],
  endpoints: (builder) => ({
    getStorefrontSettings: builder.query<{ data: { store: { storeName: string; contactEmail: string; phone: string; address: string; logoUrl: string; socialLinks: { instagram: string; facebook: string; tiktok: string }; footerText: string }; currency: string; maintenance: { enabled: boolean; message: string } } }, void>({ query: () => '/api/storefront-settings' }),
    getCategories: builder.query<Category[], CategoryQuery | void>({
      query: (params) => ({
        url: '/api/categories',
        params: params ? { group: params.group } : undefined,
      }),
      transformResponse: (response: ApiResponse<Category[]>) => response.data,
      providesTags: ['Categories'],
    }),
    getProducts: builder.query<ProductPage, ProductQuery>({
      query: (params) => ({ url: '/api/products', params }),
      transformResponse: (response: ProductPage) => response,
      providesTags: ['Products'],
    }),
    getBestsellers: builder.query<ProductPage, Pick<ProductQuery, 'page' | 'limit'>>({
      query: (params) => ({ url: '/api/products/bestsellers', params }),
      transformResponse: (response: ProductPage) => response,
      providesTags: ['Products'],
    }),
    getNewestProducts: builder.query<ProductPage, Pick<ProductQuery, 'page' | 'limit'>>({
      query: (params) => ({ url: '/api/products/newest', params }),
      transformResponse: (response: ProductPage) => response,
      providesTags: ['Products'],
    }),
    subscribeNewsletter: builder.mutation<{ subscribed: boolean }, NewsletterInput>({
      query: (body) => ({ url: '/api/newsletter', method: 'POST', body }),
      transformResponse: (response: ApiResponse<{ subscribed: boolean }>) => response.data,
    }),
    getProduct: builder.query<{ data: Product & { reviews: Review[]; averageRating: number; reviewCount: number } }, string>({ query: (id) => `/api/products/${id}` }),
    getOrders: builder.query<{ data: Order[]; pagination: { total: number; totalPages: number } }, number | { page: number; limit?: number }>({
      query: (query) => {
        const page = typeof query === 'number' ? query : query.page
        const limit = typeof query === 'number' ? 12 : query.limit ?? 12
        return `/api/orders?page=${page}&limit=${limit}`
      },
      providesTags: ['Orders'],
    }),
    getMe: builder.query<{ data: { user: AuthResult['data']['user'] } }, void>({ query: () => '/api/auth/me' }),
    getOrder: builder.query<{ data: Order }, string>({ query: (id) => `/api/orders/${id}`, providesTags: ['Orders'] }),
    cancelOrder: builder.mutation<{ data: Order }, string>({ query: (id) => ({ url: `/api/orders/${id}/cancel`, method: 'POST' }), invalidatesTags: ['Orders', 'AccountActions'] }),
    addReview: builder.mutation<{ data: Review }, { id: string; rating: number; comment: string }>({ query: ({ id, ...body }) => ({ url: `/api/products/${id}/reviews`, method: 'POST', body }), invalidatesTags: ['Products', 'CustomerReviews'] }),
    getAccountActionCounts: builder.query<{ data: { orders: number; returns: number } }, void>({ query: () => '/api/account/action-counts', providesTags: ['AccountActions'] }),
    getCustomerProfile: builder.query<{ data: CustomerProfile }, void>({ query: () => '/api/account/profile', providesTags: ['CustomerProfile'] }),
    updateCustomerProfile: builder.mutation<{ data: CustomerProfile }, Partial<CustomerProfile>>({ query: (body) => ({ url: '/api/account/profile', method: 'PATCH', body }), invalidatesTags: ['CustomerProfile'] }),
    uploadProfileAvatar: builder.mutation<{ data: CustomerProfile }, FormData>({ query: (body) => ({ url: '/api/account/profile/avatar', method: 'POST', body }), invalidatesTags: ['CustomerProfile'] }),
    getAddresses: builder.query<{ data: CustomerAddress[] }, void>({ query: () => '/api/account/addresses', providesTags: ['CustomerAddresses'] }),
    createAddress: builder.mutation<{ data: CustomerAddress }, CustomerAddressInput>({ query: (body) => ({ url: '/api/account/addresses', method: 'POST', body }), invalidatesTags: ['CustomerAddresses'] }),
    updateAddress: builder.mutation<{ data: CustomerAddress }, { id: string; patch: Partial<CustomerAddressInput> }>({ query: ({ id, patch }) => ({ url: `/api/account/addresses/${id}`, method: 'PATCH', body: patch }), invalidatesTags: ['CustomerAddresses'] }),
    deleteAddress: builder.mutation<void, string>({ query: (id) => ({ url: `/api/account/addresses/${id}`, method: 'DELETE' }), invalidatesTags: ['CustomerAddresses'] }),
    getCustomerWishlist: builder.query<{ data: Product[] }, void>({ query: () => '/api/account/wishlist', providesTags: ['CustomerWishlist'] }),
    addCustomerWishlistItem: builder.mutation<void, string>({ query: (productId) => ({ url: `/api/account/wishlist/${productId}`, method: 'POST' }), invalidatesTags: ['CustomerWishlist'] }),
    removeCustomerWishlistItem: builder.mutation<void, string>({ query: (productId) => ({ url: `/api/account/wishlist/${productId}`, method: 'DELETE' }), invalidatesTags: ['CustomerWishlist'] }),
    getReturnRequests: builder.query<{ data: CustomerReturn[]; pagination: { total: number; totalPages: number } }, number>({ query: (page) => `/api/account/returns?page=${page}&limit=12`, providesTags: ['CustomerReturns'] }),
    createReturnRequest: builder.mutation<{ data: CustomerReturn }, ReturnRequestInput>({ query: (body) => ({ url: '/api/account/returns', method: 'POST', body }), invalidatesTags: ['CustomerReturns', 'AccountActions'] }),
    markReturnShipped: builder.mutation<{ data: CustomerReturn }, { id: string; trackingNumber?: string }>({ query: ({ id, ...body }) => ({ url: `/api/account/returns/${id}/shipped`, method: 'PATCH', body }), invalidatesTags: ['CustomerReturns', 'AccountActions'] }),
    getCustomerReviews: builder.query<{ data: CustomerReview[] }, void>({ query: () => '/api/account/reviews', providesTags: ['CustomerReviews'] }),
    updateCustomerReview: builder.mutation<{ data: Review }, { id: string; rating: number; comment: string }>({ query: ({ id, ...body }) => ({ url: `/api/account/reviews/${id}`, method: 'PATCH', body }), invalidatesTags: ['CustomerReviews', 'Products'] }),
    getNotificationPreferences: builder.query<{ data: NotificationPreferences }, void>({ query: () => '/api/account/notifications', providesTags: ['NotificationPreferences'] }),
    updateNotificationPreferences: builder.mutation<{ data: NotificationPreferences }, Partial<NotificationPreferences>>({ query: (body) => ({ url: '/api/account/notifications', method: 'PATCH', body }), invalidatesTags: ['NotificationPreferences'] }),
    getSupportMessages: builder.query<{ data: SupportMessage[] }, void>({ query: () => '/api/account/support/messages', providesTags: ['SupportMessages'] }),
    createSupportMessage: builder.mutation<{ data: SupportMessage }, { subject: string; message: string }>({ query: (body) => ({ url: '/api/account/support/messages', method: 'POST', body }), invalidatesTags: ['SupportMessages'] }),
    exportCustomerData: builder.query<{ data: Record<string, unknown> }, void>({ query: () => '/api/account/privacy/export' }),
    deleteCustomerAccount: builder.mutation<void, { confirmation: 'DELETE' }>({ query: (body) => ({ url: '/api/account/privacy/account', method: 'DELETE', body }) }),
    login: builder.mutation<AuthResult, { email: string; password: string }>({ query: (body) => ({ url: '/api/auth/login', method: 'POST', body }) }),
    register: builder.mutation<AuthResult, { name: string; email: string; password: string }>({ query: (body) => ({ url: '/api/auth/register', method: 'POST', body }) }),
    forgotPassword: builder.mutation<{ data: { message: string } }, { email: string }>({ query: (body) => ({ url: '/api/auth/forgot-password', method: 'POST', body }) }),
    resetPassword: builder.mutation<{ data: { changed: boolean } }, { tokenHash: string; password: string }>({ query: (body) => ({ url: '/api/auth/reset-password', method: 'POST', body }) }),
    changePassword: builder.mutation<{ data: { changed: boolean } }, { currentPassword: string; newPassword: string }>({ query: (body) => ({ url: '/api/auth/password', method: 'POST', body }) }),
    changeEmail: builder.mutation<{ data: { confirmationRequired: boolean; message: string } }, { email: string; currentPassword: string }>({ query: (body) => ({ url: '/api/auth/email', method: 'POST', body }) }),
    checkout: builder.mutation<{ data: { id: string; url: string } }, CheckoutInput>({ query: (body) => ({ url: '/api/checkout-session', method: 'POST', body }) }),
    verifyPayment: builder.query<{ data: { paid: boolean; order: Order | null } }, string>({ query: (id) => `/api/verify-payment/${encodeURIComponent(id)}` }),
    getAdminProducts: builder.query<ProductPage, number>({ query: (page) => `/api/admin/products?page=${page}&limit=50`, providesTags: ['Products'] }),
    saveProduct: builder.mutation<{ data: Product }, Partial<Product> & { id?: string }>({ query: ({ id, ...body }) => ({ url: id ? `/api/admin/products/${id}` : '/api/admin/products', method: id ? 'PATCH' : 'POST', body }), invalidatesTags: ['Products'] }),
    deleteProduct: builder.mutation<void, string>({ query: (id) => ({ url: `/api/admin/products/${id}`, method: 'DELETE' }), invalidatesTags: ['Products'] }),
    getAdminCategories: builder.query<ApiResponse<Category[]>, void>({ query: () => '/api/admin/categories', providesTags: ['AdminCategories'] }),
    saveCategory: builder.mutation<{ data: Category }, Partial<Category> & { id?: string }>({ query: ({ id, ...body }) => ({ url: id ? `/api/admin/categories/${id}` : '/api/admin/categories', method: id ? 'PATCH' : 'POST', body }), invalidatesTags: ['AdminCategories', 'Categories'] }),
    deleteCategory: builder.mutation<void, string>({ query: (id) => ({ url: `/api/admin/categories/${id}`, method: 'DELETE' }), invalidatesTags: ['AdminCategories', 'Categories'] }),
    uploadAdminImage: builder.mutation<{ data: { url: string } }, FormData>({ query: (body) => ({ url: '/api/admin/images', method: 'POST', body }) }),
    getAdminOrders: builder.query<{ data: Order[]; pagination: { total: number; totalPages: number } }, number>({ query: (page) => `/api/admin/orders?page=${page}&limit=50`, providesTags: ['Orders'] }),
    updateOrder: builder.mutation<unknown, { id: string; status: string }>({ query: ({ id, status }) => ({ url: `/api/admin/orders/${id}/status`, method: 'PATCH', body: { status } }), invalidatesTags: ['Orders'] }),
  }),
})

export interface Review { id: string; rating: number; comment: string; created_at: string; updated_at?: string }
export interface OrderItem { id: string; product_id: string | null; title: string; quantity: number; size: string; color: string; unit_price: number | string }
export interface Order { id: string; status: string; total: number | string; created_at: string; tracking_number?: string | null; shipping_address: Record<string, string>; order_items: OrderItem[] }
export interface CustomerProfile { id?: string; name?: string; phone?: string | null; birthday?: string | null; avatar_url?: string | null; size_profile?: SizeProfile }
export interface SizeProfile { tops: string; bottoms: string; shoes: string; notes: string }
export interface CustomerAddress { id: string; label: string; name: string; line1: string; line2: string | null; city: string; state: string | null; postal_code: string; country: string; is_default: boolean; created_at: string }
export interface CustomerAddressInput { label: string; name: string; line1: string; line2?: string | null; city: string; state?: string | null; postal_code: string; country: string; is_default: boolean }
export interface CustomerReturn { id: string; order_id: string; order_item_id: string; request_type: 'return' | 'exchange'; quantity: number; reason: string; status: string; admin_note: string; customer_tracking_number: string | null; created_at: string; order_items?: Pick<OrderItem, 'title' | 'product_id' | 'quantity' | 'size' | 'color'> }
export interface ReturnRequestInput { orderId: string; orderItemId: string; requestType: 'return' | 'exchange'; quantity: number; reason: string }
export interface CustomerReview extends Review { product_id: string; products: { id: string; title: string; image_urls: string[] } | null }
export interface NotificationPreferences { user_id: string; order_updates: boolean; promotions: boolean; newsletter: boolean; updated_at: string }
export interface SupportMessage { id: string; subject: string; message: string; status: string; admin_reply: string; created_at: string; updated_at: string }
export interface AuthResult { data: { user: { id: string; email?: string; profile?: { is_admin?: boolean; staff_role?: 'owner' | 'manager' | 'fulfilment' | 'support' | null; is_blocked?: boolean; name?: string } }; session: { access_token: string; refresh_token?: string; expires_at?: number } | null } }
export interface CheckoutInput { items: { productId: string; quantity: number; size: string; color: string }[]; shippingAddress: { name: string; line1: string; line2?: string; city: string; state?: string; postal_code: string; country: string } }

export const {
  useGetStorefrontSettingsQuery,
  useGetCategoriesQuery,
  useGetBestsellersQuery,
  useGetNewestProductsQuery,
  useSubscribeNewsletterMutation,
  useGetProductsQuery,
  useGetProductQuery, useGetOrdersQuery, useGetOrderQuery, useCancelOrderMutation, useAddReviewMutation, useGetMeQuery,
  useLazyGetProductQuery,
  useGetAccountActionCountsQuery, useGetCustomerProfileQuery, useUpdateCustomerProfileMutation, useUploadProfileAvatarMutation,
  useGetAddressesQuery, useCreateAddressMutation, useUpdateAddressMutation, useDeleteAddressMutation,
  useGetCustomerWishlistQuery, useAddCustomerWishlistItemMutation, useRemoveCustomerWishlistItemMutation,
  useGetReturnRequestsQuery, useCreateReturnRequestMutation, useMarkReturnShippedMutation,
  useGetCustomerReviewsQuery, useUpdateCustomerReviewMutation, useGetNotificationPreferencesQuery,
  useUpdateNotificationPreferencesMutation, useGetSupportMessagesQuery, useCreateSupportMessageMutation,
  useLazyExportCustomerDataQuery, useDeleteCustomerAccountMutation,
  useLoginMutation, useRegisterMutation, useForgotPasswordMutation, useResetPasswordMutation,
  useChangePasswordMutation, useChangeEmailMutation, useCheckoutMutation, useVerifyPaymentQuery,
  useGetAdminProductsQuery, useSaveProductMutation, useDeleteProductMutation,
  useGetAdminCategoriesQuery, useGetAdminOrdersQuery, useUpdateOrderMutation,
  useSaveCategoryMutation, useDeleteCategoryMutation, useUploadAdminImageMutation,
} = api
