import { api } from './api'
import type { Category, Product } from '../types/catalog'
import type { Order, OrderItem } from './api'

interface ApiResponse<T> {
  data: T
}

export interface AdminPagination {
  page: number
  limit: number
  total: number
  totalPages: number
}

export interface AdminOrder extends Order {
  customer_email: string | null
  customer_name: string | null
  internal_note: string
  refund_status: string
}

export interface AdminProduct extends Product {
  is_published: boolean
  is_featured: boolean
  variant_stock: Record<string, number>
}

export interface AdminOverview {
  revenue: { today: number; week: number; month: number }
  orderCount: number
  newCustomers: number
  averageOrderValue: number
  grossProductProfit: { today: ProfitMetric; week: ProfitMetric; month: ProfitMetric }
  bestSellers: { product_id: string | null; title: string; quantity: number; revenue: number }[]
  lowStock: AdminProduct[]
  recentOrders: AdminOrder[]
  dailyRevenue: { date: string; amount: number }[]
}

export interface ProfitMetric { value: number | null; knownValue: number; missingCostItems: number }

export interface AdminReturn {
  id: string
  user_id: string
  order_id: string
  order_item_id: string
  request_type: 'return' | 'exchange'
  quantity: number
  reason: string
  status: string
  admin_note: string
  customer_tracking_number: string | null
  created_at: string
  order_items: OrderItem | null
  customer_email?: string | null
}

export interface AdminCustomer {
  id: string
  email: string | null
  name: string
  is_blocked: boolean
  total_spent: number
  order_count: number
  created_at: string | null
}

export interface AdminCustomerDetail extends AdminCustomer {
  orders: AdminOrder[]
}

export interface AdminReview {
  id: string
  product_id: string
  user_id: string
  rating: number
  comment: string
  status: 'pending' | 'approved' | 'hidden'
  admin_reply: string
  created_at: string
  product_title: string | null
  customer_name: string | null
}

export interface AdminDiscount {
  id: string
  code: string
  discount_type: 'percent' | 'fixed' | 'free_shipping'
  amount: number
  minimum_spend: number
  usage_limit: number | null
  used_count: number
  expires_at: string | null
  active: boolean
}

export interface AdminReport {
  revenue: number
  orders: number
  averageOrderValue: number
  newCustomers: number
  grossProductProfit: ProfitMetric
  topProducts: { title: string; quantity: number; revenue: number }[]
}

export interface HomepageContent {
  hero_title: string
  hero_tagline: string
  hero_action: string
  split_banner_title: string
  promo_headline: string
  promo_action: string
}

export interface AdminProductQuery {
  page: number
  q?: string
  published?: 'all' | 'published' | 'draft'
}

export interface AdminOrderQuery {
  page: number
  q?: string
  status?: string
}

export interface AdminReturnQuery {
  page: number
  q?: string
  status?: string
}

export interface AdminCustomerQuery {
  page: number
  q?: string
}

export interface AdminReviewQuery {
  page: number
  q?: string
  status?: string
}

export interface AdminDiscountInput {
  code: string
  discount_type: AdminDiscount['discount_type']
  amount: number
  minimum_spend: number
  usage_limit: number | null
  expires_at: string | null
  active: boolean
}

export interface AdminOrderUpdate {
  status?: string
  tracking_number?: string | null
  internal_note?: string
}

export const adminOperationsApi = api.enhanceEndpoints({
  addTagTypes: [
    'AdminDashboard',
    'AdminInventory',
    'AdminProducts',
    'AdminReturns',
    'AdminCustomers',
    'AdminReviews',
    'AdminDiscounts',
    'AdminNewsletter',
    'AdminContent',
    'AdminReports',
  ],
}).injectEndpoints({
  endpoints: (builder) => ({
    getAdminDashboard: builder.query<ApiResponse<AdminOverview>, void>({
      query: () => '/api/admin/dashboard',
      providesTags: ['AdminDashboard'],
    }),
    getAdminActionCounts: builder.query<ApiResponse<{ orders: number; returns: number }>, void>({
      query: () => '/api/admin/action-counts',
      providesTags: ['AdminDashboard'],
    }),
    getAdminCatalogProducts: builder.query<{ data: AdminProduct[]; pagination: AdminPagination }, AdminProductQuery>({
      query: ({ page, ...params }) => ({ url: '/api/admin/products', params: { page, limit: 20, ...params } }),
      providesTags: ['AdminProducts'],
    }),
    saveAdminCatalogProduct: builder.mutation<ApiResponse<AdminProduct>, Partial<AdminProduct> & { id?: string }>({
      query: ({ id, ...body }) => ({ url: id ? `/api/admin/products/${id}` : '/api/admin/products', method: id ? 'PATCH' : 'POST', body }),
      invalidatesTags: ['AdminProducts', 'Products', 'AdminInventory', 'AdminDashboard'],
    }),
    deleteAdminCatalogProduct: builder.mutation<void, string>({
      query: (id) => ({ url: `/api/admin/products/${id}`, method: 'DELETE' }),
      invalidatesTags: ['AdminProducts', 'Products', 'AdminInventory', 'AdminDashboard'],
    }),
    duplicateAdminProduct: builder.mutation<ApiResponse<AdminProduct>, string>({
      query: (id) => ({ url: `/api/admin/products/${id}/duplicate`, method: 'POST' }),
      invalidatesTags: ['AdminProducts', 'AdminDashboard'],
    }),
    bulkUpdateAdminProducts: builder.mutation<ApiResponse<{ updated: number }>, { ids: string[]; action: 'publish' | 'unpublish' | 'delete' }>({
      query: (body) => ({ url: '/api/admin/products/bulk', method: 'PATCH', body }),
      invalidatesTags: ['AdminProducts', 'Products', 'AdminDashboard'],
    }),
    getAdminInventory: builder.query<ApiResponse<AdminProduct[]>, { q?: string }>({
      query: (params) => ({ url: '/api/admin/inventory', params }),
      providesTags: ['AdminInventory'],
    }),
    getAdminOrdersPage: builder.query<{ data: AdminOrder[]; pagination: AdminPagination }, AdminOrderQuery>({
      query: ({ page, ...params }) => ({ url: '/api/admin/orders', params: { page, limit: 20, ...params } }),
      providesTags: ['Orders', 'AdminDashboard'],
    }),
    getAdminOrder: builder.query<ApiResponse<AdminOrder>, string>({
      query: (id) => `/api/admin/orders/${id}`,
      providesTags: ['Orders'],
    }),
    updateAdminOrder: builder.mutation<ApiResponse<AdminOrder>, { id: string; patch: AdminOrderUpdate }>({
      query: ({ id, patch }) => ({ url: `/api/admin/orders/${id}`, method: 'PATCH', body: patch }),
      invalidatesTags: ['Orders', 'AdminDashboard'],
    }),
    cancelAdminOrder: builder.mutation<ApiResponse<AdminOrder>, string>({
      query: (id) => ({ url: `/api/admin/orders/${id}/cancel`, method: 'POST' }),
      invalidatesTags: ['Orders', 'AdminDashboard', 'AdminInventory'],
    }),
    markAdminOrderRefund: builder.mutation<ApiResponse<AdminOrder>, string>({
      query: (id) => ({ url: `/api/admin/orders/${id}/refund`, method: 'POST' }),
      invalidatesTags: ['Orders'],
    }),
    getAdminReturns: builder.query<{ data: AdminReturn[]; pagination: AdminPagination }, AdminReturnQuery>({
      query: ({ page, ...params }) => ({ url: '/api/admin/returns', params: { page, limit: 20, ...params } }),
      providesTags: ['AdminReturns'],
    }),
    updateAdminReturn: builder.mutation<ApiResponse<AdminReturn>, { id: string; status: string; admin_note?: string }>({
      query: ({ id, ...body }) => ({ url: `/api/admin/returns/${id}`, method: 'PATCH', body }),
      invalidatesTags: ['AdminReturns', 'AdminInventory', 'AdminDashboard'],
    }),
    getAdminCustomers: builder.query<{ data: AdminCustomer[]; pagination: AdminPagination }, AdminCustomerQuery>({
      query: ({ page, ...params }) => ({ url: '/api/admin/customers', params: { page, limit: 20, ...params } }),
      providesTags: ['AdminCustomers'],
    }),
    getAdminCustomer: builder.query<ApiResponse<AdminCustomerDetail>, string>({
      query: (id) => `/api/admin/customers/${id}`,
      providesTags: ['AdminCustomers'],
    }),
    setAdminCustomerBlocked: builder.mutation<ApiResponse<AdminCustomer>, { id: string; blocked: boolean }>({
      query: ({ id, blocked }) => ({ url: `/api/admin/customers/${id}/block`, method: 'PATCH', body: { blocked } }),
      invalidatesTags: ['AdminCustomers'],
    }),
    getAdminReviews: builder.query<{ data: AdminReview[]; pagination: AdminPagination }, AdminReviewQuery>({
      query: ({ page, ...params }) => ({ url: '/api/admin/reviews', params: { page, limit: 20, ...params } }),
      providesTags: ['AdminReviews'],
    }),
    updateAdminReview: builder.mutation<ApiResponse<AdminReview>, { id: string; status?: AdminReview['status']; admin_reply?: string }>({
      query: ({ id, ...body }) => ({ url: `/api/admin/reviews/${id}`, method: 'PATCH', body }),
      invalidatesTags: ['AdminReviews', 'Products'],
    }),
    getAdminDiscounts: builder.query<ApiResponse<AdminDiscount[]>, void>({
      query: () => '/api/admin/discounts',
      providesTags: ['AdminDiscounts'],
    }),
    saveAdminDiscount: builder.mutation<ApiResponse<AdminDiscount>, Partial<AdminDiscountInput> & { id?: string }>({
      query: ({ id, ...body }) => ({ url: id ? `/api/admin/discounts/${id}` : '/api/admin/discounts', method: id ? 'PATCH' : 'POST', body }),
      invalidatesTags: ['AdminDiscounts'],
    }),
    deleteAdminDiscount: builder.mutation<void, string>({
      query: (id) => ({ url: `/api/admin/discounts/${id}`, method: 'DELETE' }),
      invalidatesTags: ['AdminDiscounts'],
    }),
    getAdminNewsletter: builder.query<{ data: { id: string; email: string; created_at: string }[]; pagination: AdminPagination }, number>({
      query: (page) => `/api/admin/newsletter?page=${page}&limit=50`,
      providesTags: ['AdminNewsletter'],
    }),
    exportAdminNewsletter: builder.query<string, void>({
      query: () => ({ url: '/api/admin/newsletter/export.csv', responseHandler: 'text' }),
    }),
    getAdminHomepageContent: builder.query<ApiResponse<Record<string, string>>, void>({
      query: () => '/api/admin/content/homepage',
      providesTags: ['AdminContent'],
    }),
    getPublicHomepageContent: builder.query<ApiResponse<HomepageContent>, void>({
      query: () => '/api/homepage-content',
      providesTags: ['AdminContent'],
    }),
    updateAdminHomepageContent: builder.mutation<ApiResponse<Record<string, string>>, Record<string, string>>({
      query: (body) => ({ url: '/api/admin/content/homepage', method: 'PATCH', body }),
      invalidatesTags: ['AdminContent'],
    }),
    getAdminReports: builder.query<ApiResponse<AdminReport>, { from: string; to: string }>({
      query: (params) => ({ url: '/api/admin/reports', params }),
      providesTags: ['AdminReports'],
    }),
    exportAdminReports: builder.query<string, { from: string; to: string }>({
      query: (params) => ({ url: '/api/admin/reports/export.csv', params, responseHandler: 'text' }),
    }),
    getAdminCategoriesForCatalog: builder.query<ApiResponse<Category[]>, void>({
      query: () => '/api/admin/categories',
      providesTags: ['AdminCategories'],
    }),
  }),
})

export const {
  useGetAdminDashboardQuery,
  useGetAdminActionCountsQuery,
  useGetAdminCatalogProductsQuery,
  useSaveAdminCatalogProductMutation,
  useDeleteAdminCatalogProductMutation,
  useDuplicateAdminProductMutation,
  useBulkUpdateAdminProductsMutation,
  useGetAdminInventoryQuery,
  useGetAdminOrdersPageQuery,
  useGetAdminOrderQuery,
  useUpdateAdminOrderMutation,
  useCancelAdminOrderMutation,
  useMarkAdminOrderRefundMutation,
  useGetAdminReturnsQuery,
  useUpdateAdminReturnMutation,
  useGetAdminCustomersQuery,
  useGetAdminCustomerQuery,
  useSetAdminCustomerBlockedMutation,
  useGetAdminReviewsQuery,
  useUpdateAdminReviewMutation,
  useGetAdminDiscountsQuery,
  useSaveAdminDiscountMutation,
  useDeleteAdminDiscountMutation,
  useGetAdminNewsletterQuery,
  useLazyExportAdminNewsletterQuery,
  useGetAdminHomepageContentQuery,
  useGetPublicHomepageContentQuery,
  useUpdateAdminHomepageContentMutation,
  useGetAdminReportsQuery,
  useLazyExportAdminReportsQuery,
  useGetAdminCategoriesForCatalogQuery,
} = adminOperationsApi
