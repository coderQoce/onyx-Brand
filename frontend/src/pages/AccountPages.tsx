import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useDispatch, useSelector } from 'react-redux'
import type { AppDispatch, RootState } from '../app/store'
import { addToCart, clearCart, clearWishlist, toggleWishlist } from '../app/cart'
import { api } from '../services/api'
import { homepageContent } from '../config/homepage'
import { AccountSecurity } from '../components/AccountSecurity'
import { ProductCard } from '../components/ProductCard'
import {
  useCancelOrderMutation,
  useAddCustomerWishlistItemMutation,
  useCreateAddressMutation,
  useCreateReturnRequestMutation,
  useCreateSupportMessageMutation,
  useDeleteAddressMutation,
  useDeleteCustomerAccountMutation,
  useGetAddressesQuery,
  useGetCustomerProfileQuery,
  useGetCustomerReviewsQuery,
  useGetCustomerWishlistQuery,
  useGetMeQuery,
  useGetNotificationPreferencesQuery,
  useGetOrderQuery,
  useGetOrdersQuery,
  useGetReturnRequestsQuery,
  useGetSupportMessagesQuery,
  useLazyExportCustomerDataQuery,
  useLazyGetProductQuery,
  useMarkReturnShippedMutation,
  useRemoveCustomerWishlistItemMutation,
  useUpdateAddressMutation,
  useUpdateCustomerProfileMutation,
  useUpdateCustomerReviewMutation,
  useUpdateNotificationPreferencesMutation,
  useUploadProfileAvatarMutation,
} from '../services/api'
import type {
  CustomerAddress,
  CustomerAddressInput,
  CustomerProfile,
  CustomerReview,
  NotificationPreferences,
  SizeProfile,
} from '../services/api'
import { clearSession, getStoredValue, updateStoredUserName } from '../auth/session'
import { AccountLayout, useAccountToast } from '../components/AccountLayout'

function money(value: number | string) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: homepageContent.currency,
    maximumFractionDigits: 2,
  }).format(Number(value))
}

function getErrorMessage(reason: unknown, fallback: string) {
  if (typeof reason === 'object' && reason && 'data' in reason) {
    const message = (reason as { data?: { error?: { message?: unknown } } }).data?.error?.message
    if (typeof message === 'string' && message.trim()) return message
  }
  return fallback
}

function ErrorNotice({ children }: { children: ReactNode }) {
  return <p className="form-error" role="alert">{children}</p>
}

function LoadingNotice() {
  return <p aria-live="polite" className="account-loading">Loading your account…</p>
}

function EmptyNotice({ children }: { children: ReactNode }) {
  return <div className="account-empty-state">{children}</div>
}

function SectionHeading({ eyebrow, title }: { eyebrow: string; title: string }) {
  return <div className="account-content-heading"><p className="eyebrow">{eyebrow}</p><h2 className="display-heading">{title}</h2></div>
}

function orderStatusLabel(status: string) {
  return status.replaceAll('_', ' ')
}

function productColor(product: { colors: unknown[] }, chosen?: string) {
  const colors = product.colors.map((item) => {
    if (typeof item === 'string') return item
    if (item && typeof item === 'object' && 'name' in item) return String(item.name)
    return ''
  }).filter(Boolean)
  return chosen ? colors.find((color) => color === chosen) ?? '' : colors[0] ?? ''
}

export function AccountOverviewPage() {
  const name = getStoredValue('onyx-user-name')?.split(' ')[0]
  const orders = useGetOrdersQuery(1)
  const latestOrder = orders.data?.data[0]

  return (
    <AccountLayout title="OVERVIEW">
      <section className="account-welcome account-welcome--area">
        <div>
          <p className="eyebrow">ONYX / YOUR SPACE</p>
          <h2 className="display-heading">WELCOME BACK{name ? `, ${name.toUpperCase()}` : ''}</h2>
          <p>Your orders, account details, and next favourites are all here.</p>
        </div>
        <Link className="pill-button pill-button--dark" to="/shop">EXPLORE THE SHOP</Link>
      </section>
      {orders.isError && <ErrorNotice>Your account activity could not be loaded. Refresh and try again.</ErrorNotice>}
      <div className="account-summary-grid account-summary-grid--area">
        <article><span>YOUR ORDERS</span><strong>{orders.isLoading ? '—' : orders.data?.pagination.total ?? 0}</strong><p>Placed with ONYX</p></article>
        <article><span>ACCOUNT</span><strong>01</strong><p>Your details and preferences</p></article>
        <article><span>SUPPORT</span><strong>24/7</strong><p>We’re here when you need us</p></article>
      </div>
      <section className="account-overview-latest">
        <div className="account-section-heading">
          <div><p className="eyebrow">YOUR PURCHASES</p><h2 className="display-heading">LATEST ORDER</h2></div>
          <Link className="text-link" to="/account/orders">ALL ORDERS</Link>
        </div>
        {orders.isLoading ? <LoadingNotice /> : latestOrder ? (
          <Link className="account-order-card" to={`/account/orders/${latestOrder.id}`}>
            <div className="account-order-mark">ON</div>
            <div className="account-order-copy">
              <span>ORDER · {latestOrder.id.slice(0, 8).toUpperCase()}</span>
              <strong>{latestOrder.order_items.length} {latestOrder.order_items.length === 1 ? 'item' : 'items'} · {new Date(latestOrder.created_at).toLocaleDateString()}</strong>
            </div>
            <span className={`account-order-status status-${latestOrder.status}`}>{orderStatusLabel(latestOrder.status)}</span>
            <strong className="account-order-total">{money(latestOrder.total)}</strong>
            <span className="account-order-arrow">VIEW →</span>
          </Link>
        ) : (
          <EmptyNotice><p>No orders yet. Your first ONYX order will show up here.</p><Link className="pill-button pill-button--outline" to="/shop">SHOP THE COLLECTION</Link></EmptyNotice>
        )}
      </section>
      <section className="account-quick-links">
        <SectionHeading eyebrow="QUICK ACCESS" title="YOUR ACCOUNT" />
        <div className="account-quick-link-grid">
          {[
            ['Manage addresses', '/account/addresses'],
            ['Update your profile', '/account/profile'],
            ['Your saved pieces', '/account/wishlist'],
            ['Contact support', '/account/support'],
          ].map(([label, path]) => <Link key={path} to={path}>{label}<span aria-hidden="true">↗</span></Link>)}
        </div>
      </section>
    </AccountLayout>
  )
}

export function AccountOrdersPage() {
  const [page, setPage] = useState(1)
  const query = useGetOrdersQuery(page)
  const orders = query.data?.data ?? []
  const totalPages = query.data?.pagination.totalPages ?? 1

  return (
    <AccountLayout title="ORDERS">
      <SectionHeading eyebrow="ONYX / YOUR PURCHASES" title="ORDER HISTORY" />
      {query.isLoading ? <LoadingNotice /> : query.isError ? <ErrorNotice>Orders could not be loaded. Refresh and try again.</ErrorNotice> : orders.length ? (
        <div className="account-order-list">
          {orders.map((order) => <Link className="account-order-card" key={order.id} to={`/account/orders/${order.id}`}>
            <div className="account-order-mark">ON</div>
            <div className="account-order-copy">
              <span>ORDER · {order.id.slice(0, 8).toUpperCase()}</span>
              <strong>{order.order_items.length} {order.order_items.length === 1 ? 'item' : 'items'} · {new Date(order.created_at).toLocaleDateString()}</strong>
            </div>
            <span className={`account-order-status status-${order.status}`}>{orderStatusLabel(order.status)}</span>
            <strong className="account-order-total">{money(order.total)}</strong>
            <span className="account-order-arrow">VIEW →</span>
          </Link>)}
          {totalPages > 1 && <div className="pagination">
            <button disabled={page <= 1} onClick={() => setPage(page - 1)}>PREVIOUS</button>
            <span>PAGE {page} / {totalPages}</span>
            <button disabled={page >= totalPages} onClick={() => setPage(page + 1)}>NEXT</button>
          </div>}
        </div>
      ) : <EmptyNotice><p>Your orders will appear here after checkout.</p><Link className="pill-button pill-button--outline" to="/shop">SHOP THE COLLECTION</Link></EmptyNotice>}
    </AccountLayout>
  )
}

export function AccountOrderDetailPage() {
  const { id = '' } = useParams()
  const dispatch = useDispatch<AppDispatch>()
  const showToast = useAccountToast()
  const query = useGetOrderQuery(id, { skip: !id })
  const [cancelOrder, cancelState] = useCancelOrderMutation()
  const [loadProduct] = useLazyGetProductQuery()
  const [buyAgainBusy, setBuyAgainBusy] = useState(false)
  const [error, setError] = useState('')
  const order = query.data?.data

  async function buyAgain() {
    if (!order) return
    setError('')
    setBuyAgainBusy(true)
    let added = 0
    let unavailable = 0
    let checkFailed = 0
    for (const item of order.order_items) {
      if (!item.product_id) {
        unavailable += 1
        continue
      }
      try {
        const response = await loadProduct(item.product_id).unwrap()
        const product = response.data
        const color = productColor(product, item.color)
        if (!product.sizes.includes(item.size) || !color || product.stock < item.quantity) {
          unavailable += 1
          continue
        }
        dispatch(addToCart({ product, quantity: item.quantity, size: item.size, color }))
        added += 1
      } catch (reason) {
        const status = typeof reason === 'object' && reason !== null && 'status' in reason
          ? reason.status
          : undefined
        if (status === 404) unavailable += 1
        else checkFailed += 1
      }
    }
    setBuyAgainBusy(false)
    if (added) showToast(`${added} ${added === 1 ? 'item was' : 'items were'} added to your bag.`)
    const messages = []
    if (unavailable) messages.push(`${unavailable} item${unavailable === 1 ? ' is' : 's are'} no longer available in the same size and colour.`)
    if (checkFailed) messages.push(`${checkFailed} item${checkFailed === 1 ? ' could' : 's could'} not be checked. Please try again.`)
    if (messages.length) setError(messages.join(' '))
    if (!added && !unavailable && !checkFailed) setError('This order has no items to buy again.')
  }

  async function cancel() {
    const confirmation = order?.status === 'cancellation_pending'
      ? 'Retry the cancellation and issue the full refund to the original payment method?'
      : 'Cancel this unshipped order and issue a full refund to the original payment method?'
    if (!order || !window.confirm(confirmation)) return
    setError('')
    try {
      await cancelOrder(order.id).unwrap()
      showToast('Order cancelled. Your full refund has been initiated to the original payment method.')
    } catch (reason) {
      setError(getErrorMessage(reason, 'The order could not be cancelled. Please try again or contact support.'))
    }
  }

  return (
    <AccountLayout title="ORDER DETAILS">
      {query.isLoading ? <LoadingNotice /> : query.isError || !order ? (
        <ErrorNotice>This order could not be found. Check your order list and try again.</ErrorNotice>
      ) : (
        <>
          <div className="account-order-detail-heading">
            <div>
              <p className="eyebrow">ORDER · {order.id.slice(0, 8).toUpperCase()}</p>
              <h2 className="display-heading">{new Date(order.created_at).toLocaleDateString()}</h2>
            </div>
            <span className={`account-order-status status-${order.status}`}>{orderStatusLabel(order.status)}</span>
          </div>
          {order.status === 'cancellation_pending' && <p className="account-info-notice" role="status">Your cancellation is still processing. If it does not complete, retry the refund below or contact support.</p>}
          {order.tracking_number && <p className="account-info-notice">TRACKING NUMBER <strong>{order.tracking_number}</strong></p>}
          <div className="account-detail-grid">
            <section className="account-panel">
              <SectionHeading eyebrow="YOUR PURCHASE" title="ITEMS" />
              {order.order_items.map((item) => <article className="account-order-item" key={item.id}>
                <div><strong>{item.title}</strong><p>{item.size} / {item.color} · Qty {item.quantity}</p></div>
                <span>{money(Number(item.unit_price) * item.quantity)}</span>
              </article>)}
              <div className="account-order-grand-total"><span>ORDER TOTAL</span><strong>{money(order.total)}</strong></div>
            </section>
            <section className="account-panel">
              <SectionHeading eyebrow="DELIVERY" title="SHIPPING ADDRESS" />
              <address className="account-address-display">{Object.values(order.shipping_address).filter(Boolean).map((line, index) => <span key={`${line}-${index}`}>{line}</span>)}</address>
            </section>
          </div>
          {error && <ErrorNotice>{error}</ErrorNotice>}
          <div className="account-action-row">
            <button className="pill-button pill-button--outline" disabled={buyAgainBusy} onClick={() => void buyAgain()} type="button">
              {buyAgainBusy ? 'CHECKING ITEMS…' : 'BUY AGAIN'}
            </button>
            <button className="pill-button pill-button--outline" onClick={() => window.print()} type="button">PRINT / SAVE RECEIPT</button>
            {['pending', 'paid', 'cancellation_pending'].includes(order.status) && (
              <button className="pill-button pill-button--dark" disabled={cancelState.isLoading} onClick={() => void cancel()} type="button">
                {cancelState.isLoading ? 'CANCELLING…' : order.status === 'cancellation_pending' ? 'RETRY REFUND' : 'CANCEL & REFUND'}
              </button>
            )}
          </div>
          <p className="account-help-copy">Need help with this order? <Link className="text-link" to="/account/support">Contact support</Link>.</p>
        </>
      )}
    </AccountLayout>
  )
}

export function AccountReturnsPage() {
  const [page, setPage] = useState(1)
  const requests = useGetReturnRequestsQuery(page)
  const [orderPage, setOrderPage] = useState(1)
  const orders = useGetOrdersQuery({ page: orderPage, limit: 100 })
  const [createRequest, createState] = useCreateReturnRequestMutation()
  const [markShipped] = useMarkReturnShippedMutation()
  const showToast = useAccountToast()
  const eligibleOrders = useMemo(
    () => (orders.currentData?.data ?? []).filter((order) => ['shipped', 'delivered'].includes(order.status)),
    [orders.currentData],
  )
  const [orderId, setOrderId] = useState('')
  const [orderItemId, setOrderItemId] = useState('')
  const [requestType, setRequestType] = useState<'return' | 'exchange'>('return')
  const [quantity, setQuantity] = useState(1)
  const [reason, setReason] = useState('')
  const [trackingById, setTrackingById] = useState<Record<string, string>>({})
  const [error, setError] = useState('')

  useEffect(() => {
    if (!eligibleOrders.length) {
      setOrderId('')
      setOrderItemId('')
      return
    }
    if (!eligibleOrders.some((order) => order.id === orderId)) {
      setOrderId(eligibleOrders[0].id)
      setOrderItemId('')
    }
  }, [eligibleOrders, orderId])

  const selectedOrder = eligibleOrders.find((order) => order.id === orderId)
  const selectedItem = selectedOrder?.order_items.find((item) => item.id === orderItemId)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    try {
      await createRequest({ orderId, orderItemId, requestType, quantity, reason }).unwrap()
      setReason('')
      setOrderItemId('')
      setQuantity(1)
      showToast(`${requestType === 'return' ? 'Return' : 'Exchange'} request submitted.`)
    } catch (reason) {
      setError(getErrorMessage(reason, 'Your request could not be submitted. Please try again.'))
    }
  }

  async function confirmShipped(id: string) {
    setError('')
    try {
      await markShipped({ id, trackingNumber: trackingById[id] }).unwrap()
      showToast('Return shipment details saved.')
    } catch (reason) {
      setError(getErrorMessage(reason, 'The return shipment could not be updated.'))
    }
  }

  return (
    <AccountLayout title="RETURNS">
      <SectionHeading eyebrow="ONYX / AFTERCARE" title="RETURNS & EXCHANGES" />
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {orders.isFetching ? <LoadingNotice /> : eligibleOrders.length > 0 && (
        <form className="account-form-card" onSubmit={submit}>
          <h3>START A REQUEST</h3>
          <div className="account-form-grid">
            <label>Order<select required value={orderId} onChange={(event) => { setOrderId(event.target.value); setOrderItemId('') }}>
              {eligibleOrders.map((order) => <option key={order.id} value={order.id}>#{order.id.slice(0, 8).toUpperCase()} · {new Date(order.created_at).toLocaleDateString()}</option>)}
            </select></label>
            <label>Item<select required value={orderItemId} onChange={(event) => setOrderItemId(event.target.value)}>
              <option value="">Choose an item</option>
              {selectedOrder?.order_items.map((item) => <option key={item.id} value={item.id}>{item.title} · {item.size} / {item.color}</option>)}
            </select></label>
            <label>Request type<select value={requestType} onChange={(event) => setRequestType(event.target.value as 'return' | 'exchange')}>
              <option value="return">Return</option><option value="exchange">Exchange</option>
            </select></label>
            <label>Quantity<input max={selectedItem?.quantity ?? 1} min="1" onChange={(event) => setQuantity(Number(event.target.value))} required type="number" value={quantity} /></label>
          </div>
          <label>Reason<textarea maxLength={2000} minLength={10} onChange={(event) => setReason(event.target.value)} required value={reason} /></label>
          <button className="pill-button pill-button--dark" disabled={createState.isLoading || !orderItemId}>{createState.isLoading ? 'SUBMITTING…' : 'SUBMIT REQUEST'}</button>
        </form>
      )}
      {orders.currentData && orders.currentData.pagination.totalPages > 1 && (
        <div className="pagination" aria-label="Order pages for return requests">
          <button disabled={orders.isFetching || orderPage <= 1} onClick={() => setOrderPage(orderPage - 1)} type="button">NEWER ORDERS</button>
          <span>PAGE {orderPage} / {orders.currentData.pagination.totalPages}</span>
          <button disabled={orders.isFetching || orderPage >= orders.currentData.pagination.totalPages} onClick={() => setOrderPage(orderPage + 1)} type="button">OLDER ORDERS</button>
        </div>
      )}
      {orders.isError && <ErrorNotice>Orders could not be loaded to start a return request.</ErrorNotice>}
      {!orders.isFetching && orders.currentData && eligibleOrders.length === 0 && (
        <p className="account-info-notice">
          {orders.currentData.pagination.totalPages > 1
            ? 'No shipped orders on this page. Check another order page to find an eligible purchase.'
            : 'Returns and exchanges can be requested after an order ships.'}
        </p>
      )}
      <section className="account-content-section">
        <SectionHeading eyebrow="REQUEST HISTORY" title="YOUR REQUESTS" />
        {requests.isLoading ? <LoadingNotice /> : requests.isError ? <ErrorNotice>Return requests could not be loaded.</ErrorNotice> : requests.data?.data.length ? (
          <div className="account-request-list">
            {requests.data.data.map((item) => <article className="account-request-card" key={item.id}>
              <div className="account-request-heading">
                <div><span className="eyebrow">{item.request_type.toUpperCase()} · #{item.order_id.slice(0, 8).toUpperCase()}</span><h3>{item.order_items?.title ?? 'Order item'}</h3></div>
                <span className={`account-order-status status-${item.status}`}>{orderStatusLabel(item.status)}</span>
              </div>
              <p>{item.order_items?.size} / {item.order_items?.color} · Qty {item.quantity}</p>
              <p>{item.reason}</p>
              {item.admin_note && <p className="account-info-notice">UPDATE FROM ONYX: {item.admin_note}</p>}
              {item.status === 'approved' && <div className="account-return-shipping">
                <label>Return tracking number<input onChange={(event) => setTrackingById({ ...trackingById, [item.id]: event.target.value })} value={trackingById[item.id] ?? ''} /></label>
                <button className="pill-button pill-button--outline" onClick={() => void confirmShipped(item.id)} type="button">MARK AS SHIPPED</button>
              </div>}
              {item.customer_tracking_number && <p>TRACKING · {item.customer_tracking_number}</p>}
            </article>)}
            {requests.data.pagination.totalPages > 1 && <div className="pagination">
              <button disabled={page <= 1} onClick={() => setPage(page - 1)}>PREVIOUS</button>
              <span>PAGE {page} / {requests.data.pagination.totalPages}</span>
              <button disabled={page >= requests.data.pagination.totalPages} onClick={() => setPage(page + 1)}>NEXT</button>
            </div>}
          </div>
        ) : <EmptyNotice><p>You have no return or exchange requests.</p></EmptyNotice>}
      </section>
    </AccountLayout>
  )
}

export function AccountWishlistPage() {
  const dispatch = useDispatch<AppDispatch>()
  const showToast = useAccountToast()
  const wishlist = useGetCustomerWishlistQuery()
  const localWishlist = useSelector((state: RootState) => state.cart.wishlist)
  const [addItem] = useAddCustomerWishlistItemMutation()
  const [removeItem] = useRemoveCustomerWishlistItemMutation()
  const [error, setError] = useState('')

  useEffect(() => {
    if (!localWishlist.length) return
    let active = true
    const items = [...localWishlist]
    void Promise.allSettled(items.map((product) => addItem(product.id).unwrap())).then((results) => {
      if (!active) return
      let failed = false
      results.forEach((result, index) => {
        if (result.status === 'fulfilled') dispatch(toggleWishlist(items[index]))
        else failed = true
      })
      if (failed) setError('Some saved pieces could not be synced. They are still saved on this device.')
    })
    return () => { active = false }
  }, [addItem, dispatch, localWishlist])

  async function remove(productId: string) {
    setError('')
    try {
      await removeItem(productId).unwrap()
      showToast('Item removed from your wishlist.')
    } catch (reason) {
      setError(getErrorMessage(reason, 'The wishlist item could not be removed.'))
    }
  }

  return (
    <AccountLayout title="WISHLIST">
      <SectionHeading eyebrow="ONYX / SAVED PIECES" title="YOUR WISHLIST" />
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {wishlist.isLoading ? <LoadingNotice /> : wishlist.isError ? <ErrorNotice>Your wishlist could not be loaded.</ErrorNotice> : wishlist.data?.data.length ? (
        <div className="account-wishlist-grid">
          {wishlist.data.data.map((product) => {
            const color = productColor(product)
            const size = product.sizes[0]
            return <article className="account-wishlist-card" key={product.id}>
              <Link to={`/products/${product.id}`}><img alt={product.title} src={product.image_urls[0]} /></Link>
              <div><Link to={`/products/${product.id}`}><strong>{product.title}</strong></Link><p>{money(Number(product.price) * (1 - Number(product.discount) / 100))}</p></div>
              <div className="account-action-row">
                <button className="pill-button pill-button--dark" disabled={!size || !color || product.stock < 1} onClick={() => {
                  dispatch(addToCart({ product, quantity: 1, size, color }))
                  showToast(`${product.title} added to your bag.`)
                }} type="button">ADD TO BAG</button>
                <button className="text-link" onClick={() => void remove(product.id)} type="button">REMOVE</button>
              </div>
            </article>
          })}
        </div>
      ) : localWishlist.length ? (
        <>
          <p className="account-info-notice">These saved pieces are stored on this device and will sync when available.</p>
          <div className="store-product-grid">{localWishlist.map((product) => <ProductCard key={product.id} product={product} />)}</div>
        </>
      ) : <EmptyNotice><p>Your wishlist is empty. Save pieces you love to find them here.</p><Link className="pill-button pill-button--outline" to="/shop">EXPLORE THE SHOP</Link></EmptyNotice>}
      {!wishlist.isError && localWishlist.length > 0 && (wishlist.data?.data.length ?? 0) > 0 && (
        <section className="account-content-section">
          <SectionHeading eyebrow="ON THIS DEVICE" title="UNSYNCED SAVED PIECES" />
          <div className="store-product-grid">{localWishlist.map((product) => <ProductCard key={product.id} product={product} />)}</div>
        </section>
      )}
    </AccountLayout>
  )
}

const emptyAddress: CustomerAddressInput = {
  label: '',
  name: '',
  line1: '',
  line2: '',
  city: '',
  state: '',
  postal_code: '',
  country: 'US',
  is_default: false,
}

export function AccountAddressesPage() {
  const addresses = useGetAddressesQuery()
  const [createAddress, createState] = useCreateAddressMutation()
  const [updateAddress, updateState] = useUpdateAddressMutation()
  const [deleteAddress] = useDeleteAddressMutation()
  const showToast = useAccountToast()
  const [form, setForm] = useState<CustomerAddressInput>(emptyAddress)
  const [editingId, setEditingId] = useState('')
  const [error, setError] = useState('')
  const saving = createState.isLoading || updateState.isLoading

  function editAddress(address: CustomerAddress) {
    setEditingId(address.id)
    setForm({
      label: address.label,
      name: address.name,
      line1: address.line1,
      line2: address.line2 ?? '',
      city: address.city,
      state: address.state ?? '',
      postal_code: address.postal_code,
      country: address.country,
      is_default: address.is_default,
    })
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    try {
      if (editingId) {
        await updateAddress({ id: editingId, patch: form }).unwrap()
        showToast('Address updated.')
      } else {
        await createAddress(form).unwrap()
        showToast('Address saved.')
      }
      setForm(emptyAddress)
      setEditingId('')
    } catch (reason) {
      setError(getErrorMessage(reason, 'The address could not be saved. Please check the details.'))
    }
  }

  async function remove(address: CustomerAddress) {
    if (!window.confirm(`Delete the ${address.label || 'saved'} address?`)) return
    setError('')
    try {
      await deleteAddress(address.id).unwrap()
      showToast('Address deleted.')
      if (editingId === address.id) {
        setEditingId('')
        setForm(emptyAddress)
      }
    } catch (reason) {
      setError(getErrorMessage(reason, 'The address could not be deleted.'))
    }
  }

  return (
    <AccountLayout title="ADDRESSES">
      <SectionHeading eyebrow="ONYX / DELIVERY" title="SAVED ADDRESSES" />
      {addresses.isLoading ? <LoadingNotice /> : addresses.isError ? <ErrorNotice>Your saved addresses could not be loaded.</ErrorNotice> : addresses.data?.data.length ? (
        <div className="account-address-grid">
          {addresses.data.data.map((address) => <article className="account-address-card" key={address.id}>
            <div className="account-request-heading">
              <h3>{address.label || 'SAVED ADDRESS'}</h3>
              {address.is_default && <span className="account-default-label">DEFAULT</span>}
            </div>
            <address className="account-address-display">
              <span>{address.name}</span><span>{address.line1}</span>{address.line2 && <span>{address.line2}</span>}
              <span>{address.city}{address.state ? `, ${address.state}` : ''} {address.postal_code}</span><span>{address.country}</span>
            </address>
            <div className="account-action-row">
              <button className="text-link" onClick={() => editAddress(address)} type="button">EDIT</button>
              <button className="text-link" onClick={() => void remove(address)} type="button">DELETE</button>
            </div>
          </article>)}
        </div>
      ) : !addresses.isLoading && <EmptyNotice><p>Save an address to make checkout faster next time.</p></EmptyNotice>}
      {error && <ErrorNotice>{error}</ErrorNotice>}
      <form className="account-form-card" onSubmit={submit}>
        <h3>{editingId ? 'EDIT ADDRESS' : 'ADD AN ADDRESS'}</h3>
        <div className="account-form-grid">
          <label>Address label<input maxLength={40} onChange={(event) => setForm({ ...form, label: event.target.value })} placeholder="Home, work…" value={form.label} /></label>
          <label>Recipient name<input autoComplete="name" maxLength={120} onChange={(event) => setForm({ ...form, name: event.target.value })} required value={form.name} /></label>
          <label className="account-field-full">Address line 1<input autoComplete="address-line1" maxLength={200} onChange={(event) => setForm({ ...form, line1: event.target.value })} required value={form.line1} /></label>
          <label className="account-field-full">Address line 2<input autoComplete="address-line2" maxLength={200} onChange={(event) => setForm({ ...form, line2: event.target.value })} value={form.line2 ?? ''} /></label>
          <label>City<input autoComplete="address-level2" maxLength={100} onChange={(event) => setForm({ ...form, city: event.target.value })} required value={form.city} /></label>
          <label>State / region<input autoComplete="address-level1" maxLength={100} onChange={(event) => setForm({ ...form, state: event.target.value })} value={form.state ?? ''} /></label>
          <label>Postal code<input autoComplete="postal-code" maxLength={30} onChange={(event) => setForm({ ...form, postal_code: event.target.value })} required value={form.postal_code} /></label>
          <label>Country code<input autoComplete="country" maxLength={2} onChange={(event) => setForm({ ...form, country: event.target.value.toUpperCase() })} required value={form.country} /></label>
        </div>
        <label className="account-checkbox-label"><input checked={form.is_default} onChange={(event) => setForm({ ...form, is_default: event.target.checked })} type="checkbox" /> Set as default address</label>
        <div className="account-action-row">
          <button className="pill-button pill-button--dark" disabled={saving}>{saving ? 'SAVING…' : editingId ? 'SAVE ADDRESS' : 'ADD ADDRESS'}</button>
          {editingId && <button className="pill-button pill-button--outline" onClick={() => { setEditingId(''); setForm(emptyAddress) }} type="button">CANCEL</button>}
        </div>
      </form>
    </AccountLayout>
  )
}

export function AccountReviewsPage() {
  const reviews = useGetCustomerReviewsQuery()
  return (
    <AccountLayout title="REVIEWS">
      <SectionHeading eyebrow="ONYX / YOUR FEEDBACK" title="MY REVIEWS" />
      {reviews.isLoading ? <LoadingNotice /> : reviews.isError ? <ErrorNotice>Your reviews could not be loaded.</ErrorNotice> : reviews.data?.data.length ? (
        <div className="account-review-list">{reviews.data.data.map((review) => <ReviewEditor key={review.id} review={review} />)}</div>
      ) : <EmptyNotice><p>You have not reviewed a purchase yet. Reviews are available after you buy a product.</p><Link className="pill-button pill-button--outline" to="/account/orders">VIEW ORDERS</Link></EmptyNotice>}
    </AccountLayout>
  )
}

function ReviewEditor({ review }: { review: CustomerReview }) {
  const [updateReview, state] = useUpdateCustomerReviewMutation()
  const showToast = useAccountToast()
  const [rating, setRating] = useState(review.rating)
  const [comment, setComment] = useState(review.comment)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    try {
      await updateReview({ id: review.id, rating, comment }).unwrap()
      showToast('Review updated.')
    } catch (reason) {
      setError(getErrorMessage(reason, 'The review could not be updated.'))
    }
  }

  return (
    <form className="account-review-card" onSubmit={submit}>
      <div className="account-review-product">
        {review.products?.image_urls[0] && <img alt="" src={review.products.image_urls[0]} />}
        <div><h3>{review.products?.title ?? 'Purchased product'}</h3><p>Last updated {new Date(review.updated_at ?? review.created_at).toLocaleDateString()}</p></div>
      </div>
      <label>Rating<select onChange={(event) => setRating(Number(event.target.value))} value={rating}>{[5, 4, 3, 2, 1].map((value) => <option key={value} value={value}>{value} / 5</option>)}</select></label>
      <label>Your review<textarea maxLength={2000} onChange={(event) => setComment(event.target.value)} value={comment} /></label>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      <button className="pill-button pill-button--outline" disabled={state.isLoading}>{state.isLoading ? 'SAVING…' : 'SAVE REVIEW'}</button>
    </form>
  )
}

const emptyProfile: CustomerProfile = { name: '', phone: '', birthday: '' }

export function AccountProfilePage() {
  const profile = useGetCustomerProfileQuery()
  const currentUser = useGetMeQuery()
  const [updateProfile, updateState] = useUpdateCustomerProfileMutation()
  const [uploadAvatar, avatarState] = useUploadProfileAvatarMutation()
  const showToast = useAccountToast()
  const [form, setForm] = useState(emptyProfile)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!profile.data?.data) return
    setForm({
      name: profile.data.data.name ?? '',
      phone: profile.data.data.phone ?? '',
      birthday: profile.data.data.birthday ?? '',
    })
  }, [profile.data])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    try {
      const response = await updateProfile({
        name: form.name?.trim(),
        phone: form.phone?.trim() || null,
        birthday: form.birthday || null,
      }).unwrap()
      updateStoredUserName(response.data.name ?? '')
      showToast('Profile details saved.')
    } catch (reason) {
      setError(getErrorMessage(reason, 'Profile details could not be saved.'))
    }
  }

  async function uploadPicture(file?: File) {
    if (!file) return
    setError('')
    const body = new FormData()
    body.append('image', file)
    try {
      await uploadAvatar(body).unwrap()
      showToast('Profile picture updated.')
    } catch (reason) {
      setError(getErrorMessage(reason, 'Profile picture could not be uploaded. Use a JPG or PNG up to 5 MB.'))
    }
  }

  return (
    <AccountLayout title="PROFILE">
      <SectionHeading eyebrow="ONYX / YOUR DETAILS" title="PROFILE" />
      {profile.isLoading ? <LoadingNotice /> : profile.isError ? <ErrorNotice>Your profile could not be loaded.</ErrorNotice> : (
        <>
          {error && <ErrorNotice>{error}</ErrorNotice>}
          <section className="account-form-card">
            <h3>PROFILE PICTURE</h3>
            <div className="account-avatar-editor">
              {profile.data?.data.avatar_url ? <img alt="Your profile" className="account-profile-image" src={profile.data.data.avatar_url} /> : <div aria-hidden="true" className="account-profile-image account-profile-image--empty">{(form.name || '?').slice(0, 1).toUpperCase()}</div>}
              <label className="pill-button pill-button--outline account-file-button">UPLOAD PHOTO<input accept="image/png,image/jpeg" onChange={(event) => void uploadPicture(event.target.files?.[0])} type="file" /></label>
            </div>
            {avatarState.isLoading && <p aria-live="polite">Uploading picture…</p>}
          </section>
          <form className="account-form-card" onSubmit={submit}>
            <h3>PERSONAL DETAILS</h3>
            <div className="account-form-grid">
              <label>Name<input autoComplete="name" maxLength={120} onChange={(event) => setForm({ ...form, name: event.target.value })} required value={form.name ?? ''} /></label>
              <label>Phone<input autoComplete="tel" maxLength={40} onChange={(event) => setForm({ ...form, phone: event.target.value })} type="tel" value={form.phone ?? ''} /></label>
              <label>Birthday<input autoComplete="bday" onChange={(event) => setForm({ ...form, birthday: event.target.value })} type="date" value={form.birthday ?? ''} /></label>
              <label>Email<input disabled value={currentUser.data?.data.user.email ?? 'Email unavailable'} /></label>
            </div>
            <button className="pill-button pill-button--dark" disabled={updateState.isLoading}>{updateState.isLoading ? 'SAVING…' : 'SAVE PROFILE'}</button>
          </form>
          <section className="account-form-card">
            <h3>SECURITY</h3>
            <p>Update your email address or password from account security settings.</p>
            <Link className="pill-button pill-button--outline" to="/account/security">SECURITY SETTINGS</Link>
          </section>
        </>
      )}
    </AccountLayout>
  )
}

export function AccountSecurityPage() {
  return (
    <AccountLayout title="SECURITY">
      <SectionHeading eyebrow="ONYX / ACCOUNT ACCESS" title="SECURITY SETTINGS" />
      <AccountSecurity />
    </AccountLayout>
  )
}

export function AccountSizeProfilePage() {
  const profile = useGetCustomerProfileQuery()
  const [updateProfile, updateState] = useUpdateCustomerProfileMutation()
  const showToast = useAccountToast()
  const [form, setForm] = useState<SizeProfile>({ tops: '', bottoms: '', shoes: '', notes: '' })
  const [error, setError] = useState('')

  useEffect(() => {
    if (profile.data?.data.size_profile) setForm(profile.data.data.size_profile)
  }, [profile.data])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    try {
      await updateProfile({ size_profile: form }).unwrap()
      showToast('Size profile saved.')
    } catch (reason) {
      setError(getErrorMessage(reason, 'Your size profile could not be saved.'))
    }
  }

  return (
    <AccountLayout title="SIZE PROFILE">
      <SectionHeading eyebrow="ONYX / YOUR FIT" title="SIZE PROFILE" />
      <p className="account-help-copy">Save your preferred sizes for quick reference. These details are private to your account.</p>
      {profile.isLoading ? <LoadingNotice /> : profile.isError ? <ErrorNotice>Your size profile could not be loaded.</ErrorNotice> : (
        <form className="account-form-card" onSubmit={submit}>
          <div className="account-form-grid">
            <label>Preferred top size<input maxLength={20} onChange={(event) => setForm({ ...form, tops: event.target.value })} value={form.tops} /></label>
            <label>Preferred bottom size<input maxLength={20} onChange={(event) => setForm({ ...form, bottoms: event.target.value })} value={form.bottoms} /></label>
            <label>Shoe size<input maxLength={20} onChange={(event) => setForm({ ...form, shoes: event.target.value })} value={form.shoes} /></label>
          </div>
          <label>Fit notes<textarea maxLength={500} onChange={(event) => setForm({ ...form, notes: event.target.value })} value={form.notes} /></label>
          {error && <ErrorNotice>{error}</ErrorNotice>}
          <button className="pill-button pill-button--dark" disabled={updateState.isLoading}>{updateState.isLoading ? 'SAVING…' : 'SAVE SIZE PROFILE'}</button>
        </form>
      )}
    </AccountLayout>
  )
}

export function AccountNotificationsPage() {
  const preferences = useGetNotificationPreferencesQuery()
  const [updatePreferences, updateState] = useUpdateNotificationPreferencesMutation()
  const showToast = useAccountToast()
  const [error, setError] = useState('')
  const data = preferences.data?.data

  async function save(field: keyof NotificationPreferences, value: boolean) {
    setError('')
    try {
      await updatePreferences({ [field]: value }).unwrap()
      showToast('Notification preferences saved.')
    } catch (reason) {
      setError(getErrorMessage(reason, 'Your preferences could not be saved.'))
    }
  }

  return (
    <AccountLayout title="NOTIFICATIONS">
      <SectionHeading eyebrow="ONYX / YOUR PREFERENCES" title="NOTIFICATIONS" />
      <p className="account-help-copy">Choose which updates ONYX may send you. You can change these preferences at any time.</p>
      {preferences.isLoading ? <LoadingNotice /> : preferences.isError ? <ErrorNotice>Notification preferences could not be loaded.</ErrorNotice> : data && (
        <section className="account-preference-list">
          {([
            ['order_updates', 'Order updates', 'Messages about confirmations, shipping, and order changes.'],
            ['promotions', 'Promotions', 'Occasional offers and product announcements.'],
            ['newsletter', 'Newsletter', 'New releases and updates from the ONYX list.'],
          ] as const).map(([key, label, description]) => <label className="account-preference-row" key={key}>
            <span><strong>{label}</strong><small>{description}</small></span>
            <input checked={data[key]} disabled={updateState.isLoading} onChange={(event) => void save(key, event.target.checked)} type="checkbox" />
          </label>)}
          {error && <ErrorNotice>{error}</ErrorNotice>}
        </section>
      )}
    </AccountLayout>
  )
}

export function AccountSupportPage() {
  const messages = useGetSupportMessagesQuery()
  const [createMessage, state] = useCreateSupportMessageMutation()
  const showToast = useAccountToast()
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    try {
      await createMessage({ subject, message }).unwrap()
      setSubject('')
      setMessage('')
      showToast('Your message was sent to ONYX support.')
    } catch (reason) {
      setError(getErrorMessage(reason, 'Your message could not be sent. Please try again.'))
    }
  }

  return (
    <AccountLayout title="SUPPORT">
      <SectionHeading eyebrow="ONYX / WE’RE HERE TO HELP" title="SUPPORT" />
      <form className="account-form-card" onSubmit={submit}>
        <h3>SEND A MESSAGE</h3>
        <label>Subject<input maxLength={160} onChange={(event) => setSubject(event.target.value)} required value={subject} /></label>
        <label>Message<textarea maxLength={5000} onChange={(event) => setMessage(event.target.value)} required value={message} /></label>
        {error && <ErrorNotice>{error}</ErrorNotice>}
        <button className="pill-button pill-button--dark" disabled={state.isLoading}>{state.isLoading ? 'SENDING…' : 'SEND MESSAGE'}</button>
      </form>
      <section className="account-content-section">
        <SectionHeading eyebrow="YOUR CONVERSATIONS" title="PAST MESSAGES" />
        {messages.isLoading ? <LoadingNotice /> : messages.isError ? <ErrorNotice>Your messages could not be loaded.</ErrorNotice> : messages.data?.data.length ? (
          <div className="account-message-list">{messages.data.data.map((item) => <article className="account-message-card" key={item.id}>
            <div className="account-request-heading"><h3>{item.subject}</h3><span className={`account-order-status status-${item.status}`}>{orderStatusLabel(item.status)}</span></div>
            <p className="account-message-date">{new Date(item.created_at).toLocaleString()}</p>
            <p>{item.message}</p>
            {item.admin_reply && <blockquote><strong>ONYX SUPPORT</strong><p>{item.admin_reply}</p></blockquote>}
          </article>)}</div>
        ) : <EmptyNotice><p>You have no support messages yet.</p></EmptyNotice>}
      </section>
    </AccountLayout>
  )
}

export function AccountPrivacyPage() {
  const dispatch = useDispatch<AppDispatch>()
  const navigate = useNavigate()
  const [exportData, exportState] = useLazyExportCustomerDataQuery()
  const [deleteAccount, deleteState] = useDeleteCustomerAccountMutation()
  const showToast = useAccountToast()
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState('')

  async function downloadData() {
    setError('')
    try {
      const response = await exportData().unwrap()
      const blob = new Blob([JSON.stringify(response.data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'onyx-account-data.json'
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 0)
      showToast('Your account data download is ready.')
    } catch (reason) {
      setError(getErrorMessage(reason, 'Your data could not be downloaded. Please try again.'))
    }
  }

  async function submitDelete(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (confirmation !== 'DELETE') {
      setError('Type DELETE exactly to confirm account deletion.')
      return
    }
    if (!window.confirm('Permanently delete your ONYX account and account data? This cannot be undone.')) return
    try {
      await deleteAccount({ confirmation: 'DELETE' }).unwrap()
      clearSession()
      dispatch(clearWishlist())
      dispatch(clearCart())
      dispatch(api.util.resetApiState())
      navigate('/', { replace: true })
    } catch (reason) {
      setError(getErrorMessage(reason, 'Your account could not be deleted. Please contact support.'))
    }
  }

  return (
    <AccountLayout title="PRIVACY">
      <SectionHeading eyebrow="ONYX / YOUR DATA" title="PRIVACY" />
      <section className="account-form-card">
        <h3>DOWNLOAD YOUR DATA</h3>
        <p>Download a copy of the profile, addresses, orders, reviews, preferences, wishlist, and messages stored for your account.</p>
        <button className="pill-button pill-button--outline" disabled={exportState.isLoading} onClick={() => void downloadData()} type="button">
          {exportState.isLoading ? 'PREPARING…' : 'DOWNLOAD MY DATA'}
        </button>
      </section>
      <form className="account-form-card account-danger-card" onSubmit={submitDelete}>
        <h3>DELETE YOUR ACCOUNT</h3>
        <p>This permanently deletes your account and associated ONYX account data. Type DELETE and confirm to continue.</p>
        <label>Confirmation<input autoComplete="off" onChange={(event) => setConfirmation(event.target.value)} required value={confirmation} /></label>
        {error && <ErrorNotice>{error}</ErrorNotice>}
        <button className="pill-button pill-button--dark" disabled={deleteState.isLoading || confirmation !== 'DELETE'}>
          {deleteState.isLoading ? 'DELETING…' : 'DELETE ACCOUNT'}
        </button>
      </form>
    </AccountLayout>
  )
}
