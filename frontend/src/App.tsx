import { HomePage } from './pages/HomePage'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { useGetStorefrontSettingsQuery } from './services/api'
import { getStoredValue } from './auth/session'
import { AuthPage, CartPage, ForgotPasswordPage, PaymentSuccessPage, ProductPageView, ResetPasswordPage, ShopPage, StoryPage, WishlistPage } from './pages/StorePages'
import {
  AdminCategoriesPage,
  AdminContentPage,
  AdminCustomersPage,
  AdminDashboardPage,
  AdminDiscountsPage,
  AdminInventoryPage,
  AdminNewsletterPage,
  AdminOrdersPage,
  AdminProductsPage,
  AdminProfilePage,
  AdminReportsPage,
  AdminReturnsPage,
  AdminReviewsPage,
} from './pages/AdminPages'
import { AdminSettingsPage } from './pages/AdminSettingsPage'
import {
  AccountAddressesPage,
  AccountOrderDetailPage,
  AccountOrdersPage,
  AccountOverviewPage,
  AccountPrivacyPage,
  AccountProfilePage,
  AccountReturnsPage,
  AccountReviewsPage,
  AccountSecurityPage,
  AccountSizeProfilePage,
  AccountSupportPage,
  AccountNotificationsPage,
  AccountWishlistPage,
} from './pages/AccountPages'
import { AdminLayout } from './components/AdminLayout'
import { RequireAdmin, RequireSignedIn } from './auth/RouteGuards'

function StorefrontMaintenanceNotice() {
  const query = useGetStorefrontSettingsQuery()
  const isAdmin = getStoredValue('onyx-is-admin') === 'true'
  if (!query.data?.data.maintenance.enabled || isAdmin) return null
  return <main aria-live="polite" className="maintenance-page"><p className="eyebrow">{query.data.data.store.storeName || 'ONYX'} / TEMPORARILY CLOSED</p><h1 className="display-heading">BACK SOON.</h1><p>{query.data.data.maintenance.message}</p></main>
}

export default function App() {
  return <BrowserRouter><StorefrontMaintenanceNotice /><Routes>
    <Route path="/" element={<HomePage />} /><Route path="/shop" element={<ShopPage />} /><Route path="/our-story" element={<StoryPage />} /><Route path="/search" element={<ShopPage />} /><Route path="/products/:id" element={<ProductPageView />} /><Route path="/cart" element={<CartPage />} /><Route path="/wishlist" element={<WishlistPage />} />
    <Route path="/login" element={<AuthPage />} /><Route path="/register" element={<Navigate to="/login?register=1" replace />} /><Route path="/forgot-password" element={<ForgotPasswordPage />} /><Route path="/reset-password" element={<ResetPasswordPage />} />
    <Route element={<RequireSignedIn />}>
      <Route path="/account" element={<AccountOverviewPage />} />
      <Route path="/account/orders" element={<AccountOrdersPage />} />
      <Route path="/account/orders/:id" element={<AccountOrderDetailPage />} />
      <Route path="/account/returns" element={<AccountReturnsPage />} />
      <Route path="/account/wishlist" element={<AccountWishlistPage />} />
      <Route path="/account/addresses" element={<AccountAddressesPage />} />
      <Route path="/account/reviews" element={<AccountReviewsPage />} />
      <Route path="/account/profile" element={<AccountProfilePage />} />
      <Route path="/account/size-profile" element={<AccountSizeProfilePage />} />
      <Route path="/account/notifications" element={<AccountNotificationsPage />} />
      <Route path="/account/support" element={<AccountSupportPage />} />
      <Route path="/account/privacy" element={<AccountPrivacyPage />} />
      <Route path="/account/security" element={<AccountSecurityPage />} />
    </Route>
    <Route path="/order-success" element={<PaymentSuccessPage />} />
    <Route element={<RequireAdmin />}>
      <Route path="/admin" element={<AdminLayout />}>
        <Route index element={<AdminDashboardPage />} />
        <Route path="products" element={<AdminProductsPage />} />
        <Route path="categories" element={<AdminCategoriesPage />} />
        <Route path="inventory" element={<AdminInventoryPage />} />
        <Route path="orders" element={<AdminOrdersPage />} />
        <Route path="returns" element={<AdminReturnsPage />} />
        <Route path="customers" element={<AdminCustomersPage />} />
        <Route path="reviews" element={<AdminReviewsPage />} />
        <Route path="discounts" element={<AdminDiscountsPage />} />
        <Route path="newsletter" element={<AdminNewsletterPage />} />
        <Route path="content" element={<AdminContentPage />} />
        <Route path="reports" element={<AdminReportsPage />} />
        <Route path="settings" element={<AdminSettingsPage />} />
        <Route path="profile" element={<AdminProfilePage />} />
      </Route>
    </Route>
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes></BrowserRouter>
}
