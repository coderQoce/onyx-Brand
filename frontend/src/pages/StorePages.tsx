import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useDispatch, useSelector } from 'react-redux'
import type { RootState, AppDispatch } from '../app/store'
import { addToCart, clearCart, removeFromCart, setQuantity, toggleWishlist } from '../app/cart'
import { useAddReviewMutation, useCheckoutMutation, useDeleteProductMutation, useForgotPasswordMutation, useGetAdminOrdersQuery, useGetAdminProductsQuery, useGetOrderQuery, useGetOrdersQuery, useGetProductQuery, useLoginMutation, useRegisterMutation, useResetPasswordMutation, useSaveProductMutation, useUpdateOrderMutation, useVerifyPaymentQuery } from '../services/api'
import { SiteHeader } from '../components/SiteHeader'
import { CartDrawer } from '../components/CartDrawer'
import { SiteFooter } from '../components/SiteFooter'
import { ProductCard } from '../components/ProductCard'
import { Icon } from '../components/Icon'
import { homepageContent, demoProducts } from '../config/homepage'
import { getAccessToken, saveSession } from '../auth/session'
import { AccountSecurity } from '../components/AccountSecurity'
import { SignOutButton } from '../components/SignOutButton'

function money(value: number | string) { return new Intl.NumberFormat('en-US', { style: 'currency', currency: homepageContent.currency, maximumFractionDigits: 2 }).format(Number(value)) }
function Frame({ children }: { children: React.ReactNode }) { const [open, setOpen] = useState(false); const count = useSelector((state: RootState) => state.cart.items.reduce((sum, item) => sum + item.quantity, 0)); return <><SiteHeader cartCount={count} onOpenCart={() => setOpen(true)} /><CartDrawer open={open} onClose={() => setOpen(false)} />{children}<SiteFooter /></> }
function Page({ title, children }: { title: string; children: React.ReactNode }) { return <Frame><main className="store-page content-shell"><p className="eyebrow">ONYX / STORE</p><h1 className="display-heading store-title">{title}</h1>{children}</main></Frame> }
function ErrorText({ children }: { children: React.ReactNode }) { return <p className="form-error" role="alert">{children}</p> }
export function ShopPage() { const [params] = useSearchParams(); const q = params.get('q') ?? undefined; const categoryId = params.get('category') ?? undefined; const [page, setPage] = useState(1); const [sort, setSort] = useState<'newest'|'price_asc'|'price_desc'>('newest'); const { data, isLoading, isError } = useGetProductsPage(page, categoryId, q, sort); const products = data?.data ?? []; return <Page title={q ? `SEARCH: ${q}` : 'CATALOG'}><div className="store-tools"><label>Sort products <select value={sort} onChange={(event) => { setPage(1); setSort(event.target.value as typeof sort) }}><option value="newest">Newest</option><option value="price_asc">Price: low to high</option><option value="price_desc">Price: high to low</option></select></label><Link className="pill-button pill-button--outline" to="/wishlist">WISHLIST</Link></div>{isLoading ? <p>Loading products…</p> : isError ? <ErrorText>Products could not be loaded. Connect the API and try again.</ErrorText> : products.length ? <div className="store-product-grid">{products.map((product) => <ProductCard key={product.id} product={product} />)}</div> : <p>No products match this search.</p>}<div className="pagination"><button disabled={page <= 1} onClick={() => setPage(page - 1)}>PREVIOUS</button><span>PAGE {page} / {data?.pagination.totalPages || 1}</span><button disabled={page >= (data?.pagination.totalPages || 1)} onClick={() => setPage(page + 1)}>NEXT</button></div></Page> }
import { useGetProductsQuery } from '../services/api'
const demoMode = import.meta.env.VITE_USE_DEMO_CATALOG === 'true'
function useGetProductsPage(page: number, categoryId?: string, q?: string, sort: 'newest'|'price_asc'|'price_desc' = 'newest') {
  const query = useGetProductsQuery({ page, limit: 12, categoryId, q, sort }, { skip: demoMode })
  if (!demoMode) return query
  const filtered = demoProducts.filter((product) => (!categoryId || product.category_id === categoryId) && (!q || product.title.toLowerCase().includes(q.toLowerCase())))
  if (sort === 'price_asc') filtered.sort((a, b) => Number(a.price) - Number(b.price))
  if (sort === 'price_desc') filtered.sort((a, b) => Number(b.price) - Number(a.price))
  return { ...query, data: { data: filtered.slice((page - 1) * 12, page * 12), pagination: { page, limit: 12, total: filtered.length, totalPages: Math.max(1, Math.ceil(filtered.length / 12)) } } }
}

export function ProductPageView() { const { id = '' } = useParams(); const dispatch = useDispatch<AppDispatch>(); const query = useGetProductQuery(id, { skip: !id.startsWith('demo-') ? false : true }); const product = query.data?.data ?? demoProducts.find((item) => item.id === id); const [size, setSize] = useState(''); const [color, setColor] = useState(''); const [quantity, setQuantity] = useState(1); const [image, setImage] = useState(0); const [review, setReview] = useState(''); const [rating, setRating] = useState(5); const [sendReview, reviewResult] = useAddReviewMutation(); if (!product) return <Page title="PRODUCT"><p>{query.isLoading ? 'Loading product…' : 'Product could not be found.'}</p></Page>; return <Frame><main className="product-detail content-shell"><div className="product-gallery"><img className="product-main-image" alt={product.title} src={product.image_urls[image]} /><div className="product-thumbs">{product.image_urls.map((url, i) => <button aria-label={`Show image ${i + 1}`} key={url} onClick={() => setImage(i)}><img src={url} alt="" /></button>)}</div></div><div className="product-info"><p className="eyebrow">ONYX / PRODUCT</p><h1 className="display-heading">{product.title}</h1><p className="detail-price">{money(Number(product.price) * (1 - Number(product.discount) / 100))} {Number(product.discount) > 0 && <del>{money(product.price)}</del>}</p><p>{Number(product.stock) > 0 ? `${product.stock} IN STOCK` : 'OUT OF STOCK'}</p><p className="product-description">{product.description || 'Functional everyday clothing, designed for movement and made for repeat wear.'}</p><fieldset className="variant-field"><legend>SIZE</legend><div className="variant-options">{product.sizes.map((option) => <button className={size === option ? 'selected' : ''} key={option} onClick={() => setSize(option)}>{option}</button>)}</div></fieldset><fieldset className="variant-field"><legend>COLOUR</legend><div className="variant-options">{product.colors.map((option) => { const label = typeof option === 'string' ? option : String((option as Record<string, unknown>).name ?? 'Colour'); return <button className={color === label ? 'selected' : ''} key={label} onClick={() => setColor(label)}>{label}</button> })}</div></fieldset><label className="quantity-label">QUANTITY <input min="1" max={product.stock} type="number" value={quantity} onChange={(event) => setQuantity(Number(event.target.value))} /></label><button className="pill-button pill-button--dark wide-button cart-buy-button" disabled={!size || !color || product.stock < 1} onClick={() => dispatch(addToCart({ product, size, color, quantity }))}><Icon name="bag" className="h-4 w-4" />ADD TO CART</button><button className="text-link" onClick={() => dispatch(toggleWishlist(product))}>SAVE TO WISHLIST</button><section className="review-section"><h2 className="display-heading">CUSTOMER REVIEWS</h2><p>{query.data?.data.averageRating ? `${query.data.data.averageRating} / 5 · ${query.data.data.reviewCount} reviews` : 'No reviews yet.'}</p>{query.data?.data.reviews?.map((item) => <blockquote key={item.id}><strong>{'★'.repeat(item.rating)}</strong><p>{item.comment}</p></blockquote>)}<form onSubmit={(event) => { event.preventDefault(); void sendReview({ id, rating, comment: review }) }}><label>Rating <select value={rating} onChange={(event) => setRating(Number(event.target.value))}>{[5, 4, 3, 2, 1].map((value) => <option key={value}>{value}</option>)}</select></label><label>Your review <textarea value={review} onChange={(event) => setReview(event.target.value)} maxLength={2000} /></label><button className="pill-button pill-button--outline">SUBMIT REVIEW</button>{reviewResult.isSuccess && <p>Review added.</p>}{reviewResult.isError && <ErrorText>A verified purchase is required to review this product.</ErrorText>}</form></section></div></main></Frame> }

export function CartPage() {
  const dispatch = useDispatch<AppDispatch>()
  const navigate = useNavigate()
  const items = useSelector((state: RootState) => state.cart.items)
  const total = items.reduce((sum, item) => sum + Number(item.product.price) * (1 - Number(item.product.discount) / 100) * item.quantity, 0)
  const [checkout, result] = useCheckoutMutation()
  const [error, setError] = useState('')
  const [address, setAddress] = useState({ name: '', line1: '', city: '', state: '', postal_code: '', country: 'US' })
  const signedIn = Boolean(getAccessToken())
  const goToRegistration = () => navigate('/login?register=1&returnTo=%2Fcart')

  async function submitCheckout(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!signedIn) {
      goToRegistration()
      return
    }
    setError('')
    try {
      const response = await checkout({ items: items.map((item) => ({ productId: item.product.id, quantity: item.quantity, size: item.size, color: item.color })), shippingAddress: address }).unwrap()
      window.location.assign(response.data.url)
    } catch (reason) {
      setError(typeof reason === 'object' && reason && 'data' in reason ? String((reason as { data?: { error?: { message?: string } } }).data?.error?.message ?? 'Checkout could not start.') : 'Checkout could not start.')
    }
  }

  return <Page title="YOUR BAG">{items.length ? <>
    <div className="cart-list">{items.map((item) => <article className="cart-row" key={`${item.product.id}-${item.size}-${item.color}`}><img src={item.product.image_urls[0]} alt={item.product.title} /><div><Link to={`/products/${item.product.id}`}><strong>{item.product.title}</strong></Link><p>{item.size} / {item.color} · {money(item.product.price)}</p><label>Qty <input type="number" min="1" max={item.product.stock} value={item.quantity} onChange={(event) => dispatch(setQuantity({ id: item.product.id, size: item.size, color: item.color, quantity: Number(event.target.value) }))} /></label><button className="text-link" onClick={() => dispatch(removeFromCart({ id: item.product.id, size: item.size, color: item.color }))}>REMOVE</button></div><strong>{money(Number(item.product.price) * (1 - Number(item.product.discount) / 100) * item.quantity)}</strong></article>)}</div>
    <div className="checkout-panel"><h2>SHIPPING</h2>{!signedIn && <p className="checkout-signin-note">Sign in or create your account to continue to secure checkout. Your bag will be saved.</p>}<form onSubmit={submitCheckout}><div className="form-grid">{[['name','Full name'],['line1','Address'],['city','City'],['state','State / region'],['postal_code','Postal code'],['country','Country code']].map(([key,label]) => <label key={key}>{label}<input required value={address[key as keyof typeof address]} onChange={(event) => setAddress({ ...address, [key]: event.target.value })} /></label>)}</div><p className="cart-total">Total <strong>{money(total)}</strong></p><button className="pill-button pill-button--dark wide-button" disabled={result.isLoading} onClick={(event) => { if (!signedIn) { event.preventDefault(); goToRegistration() } }}>{signedIn ? 'CONTINUE TO SECURE PAYMENT' : 'REGISTER TO CHECK OUT'}</button>{error && <ErrorText>{error}</ErrorText>}</form></div>
  </> : <div className="cart-empty"><p>Your cart is empty.</p><Link className="pill-button pill-button--dark shop-action" to="/shop">SHOP NOW</Link></div>}</Page>
}

export function WishlistPage() { const items = useSelector((state: RootState) => state.cart.wishlist); return <Page title="WISHLIST">{items.length ? <div className="store-product-grid">{items.map((item) => <ProductCard product={item} key={item.id} />)}</div> : <p>Your wishlist is empty. Explore the <Link className="text-link" to="/shop">catalog</Link>.</p>}</Page> }

export function StoryPage() {
  const story = homepageContent.storyPage
  return <Frame><main className="story-page">
    <section className="story-hero content-shell">
      <div className="story-hero-copy">
        <p className="eyebrow">{story.eyebrow}</p>
        <h1 className="display-heading">{story.title}</h1>
        <p className="story-intro">{story.intro}</p>
      </div>
      <img alt={story.imageAlt} src={story.image} />
    </section>
    <section className="story-editorial content-shell" id="design">
      {story.sections.map((section, index) => <article className="story-editorial-block" key={section.title}>
        <span className="story-index">0{index + 1}</span>
        <div><h2 className="display-heading">{section.title}</h2>{section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}</div>
      </article>)}
    </section>
    <section aria-label="ONYX design principles" className="story-principles content-shell">
      {story.principles.map((principle) => <article key={principle.number}>
        <span>{principle.number}</span>
        <h2 className="display-heading">{principle.title}</h2>
        <p>{principle.text}</p>
      </article>)}
    </section>
    <section className="story-closing">
      <div className="content-shell">
        <p className="eyebrow">ONYX / EVERYDAY ESSENTIALS</p>
        <h2 className="display-heading">{story.closingTitle}</h2>
        <p>{story.closingText}</p>
        <Link className="pill-button pill-button--dark shop-action" to="/shop">{story.action}</Link>
      </div>
    </section>
  </main></Frame>
}

export function AuthPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [register, setRegister] = useState(params.get('register') === '1')
  const requestedReturnTo = params.get('returnTo')
  const returnTo = requestedReturnTo?.startsWith('/') && !requestedReturnTo.startsWith('//') ? requestedReturnTo : null
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [remember, setRemember] = useState(true)
  const [success, setSuccess] = useState('')
  const [error, setError] = useState('')
  const [cartOpen, setCartOpen] = useState(false)
  const cartCount = useSelector((state: RootState) => state.cart.items.reduce((sum, item) => sum + item.quantity, 0))
  const [login, loginState] = useLoginMutation()
  const [signUp, registerState] = useRegisterMutation()

  useEffect(() => {
    if (params.get('verified') === '1') setSuccess('Your email is confirmed. You can sign in now.')
  }, [params])

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setSuccess('')
    try {
      const result = register
        ? await signUp({ name, email, password }).unwrap()
        : await login({ email, password }).unwrap()
      if (register && !result.data.session) {
        setSuccess('Your account is registered. Check your email to confirm it, then sign in.')
        setPassword('')
        return
      }
      const customerName = result.data.user.profile?.name || (register ? name.trim() : '')
      if (result.data.session) saveSession(result.data.session, {
        remember,
        isAdmin: Boolean(result.data.user.profile?.is_admin),
        adminRole: result.data.user.profile?.staff_role ?? undefined,
        name: customerName,
      })
      navigate(result.data.user.profile?.is_admin ? '/admin' : returnTo ?? '/account')
    } catch (reason) {
      const responseMessage = typeof reason === 'object' && reason && 'data' in reason
        ? (reason as { data?: { error?: { message?: unknown } } }).data?.error?.message
        : undefined
      const status = typeof reason === 'object' && reason && 'status' in reason
        ? (reason as { status?: unknown }).status
        : undefined
      if (typeof responseMessage === 'string' && responseMessage.trim()) {
        setError(responseMessage)
      } else if (status === 'FETCH_ERROR' || status === 'TIMEOUT_ERROR') {
        setError('Could not reach the sign-in service. Make sure both ONYX servers are running, then try again.')
      } else {
        setError(register ? 'We could not create your account. Check your details and try again.' : 'Please check your email and password, then try again.')
      }
    }
  }

  return <>
    <SiteHeader cartCount={cartCount} onOpenCart={() => setCartOpen(true)} />
    <CartDrawer open={cartOpen} onClose={() => setCartOpen(false)} />
    <main className="auth-page">
      <section aria-label="ONYX brand" className="auth-brand-panel">
        <img alt="ONYX" src="/images/footer-branding.png" />
        <p>EVERYDAY ESSENTIALS. MADE TO MOVE.</p>
      </section>
      <section className="auth-form-panel">
        <p className="eyebrow">ONYX / ACCOUNT</p>
        <h1 className="display-heading">{register ? 'CREATE ACCOUNT' : 'SIGN IN'}</h1>
        <form className="auth-form" onSubmit={submit}>
          {register && <label>Name<input autoComplete="name" required value={name} onChange={(event) => setName(event.target.value)} /></label>}
          <label>Email<input autoComplete="email" required type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
          <label>Password<span className="password-input-wrap"><input autoComplete={register ? 'new-password' : 'current-password'} minLength={8} required type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} /><button aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} className="password-visibility" onClick={() => setShowPassword((visible) => !visible)} type="button">{showPassword ? 'HIDE' : 'SHOW'}</button></span></label>
          {!register && <label className="remember-me"><input checked={remember} onChange={(event) => setRemember(event.target.checked)} type="checkbox" /> Remember me</label>}
          {error && <ErrorText>{error}</ErrorText>}
          {success && <p className="auth-success" role="status">{success}</p>}
          <button className="pill-button pill-button--dark wide-button" disabled={loginState.isLoading || registerState.isLoading}>
            {register ? 'CREATE ACCOUNT' : 'SIGN IN'}
          </button>
          <button className="text-link" onClick={() => { setRegister(!register); setError(''); setSuccess('') }} type="button">
            {register ? 'ALREADY HAVE AN ACCOUNT? SIGN IN' : 'NEW TO ONYX? CREATE AN ACCOUNT'}
          </button>
          {!register && <Link className="text-link auth-forgot-link" to="/forgot-password">FORGOT PASSWORD?</Link>}
        </form>
      </section>
    </main>
  </>
}

export function ForgotPasswordPage() {
  const [sendReset, requestState] = useForgotPasswordMutation()
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  return <><SiteHeader cartCount={0} onOpenCart={() => {}} /><main className="auth-page auth-page--single"><section className="auth-form-panel"><p className="eyebrow">ONYX / ACCOUNT</p><h1 className="display-heading">RESET PASSWORD</h1><p className="auth-help-copy">Enter your account email and we’ll send a reset link if an account matches it.</p><form className="auth-form" onSubmit={async (event) => { event.preventDefault(); setMessage(''); setError(''); try { const response = await sendReset({ email }).unwrap(); setMessage(response.data.message) } catch (reason) { setError(typeof reason === 'object' && reason && 'data' in reason ? String((reason as { data?: { error?: { message?: string } } }).data?.error?.message ?? 'The request could not be sent.') : 'The request could not be sent.') } }}><label>Email<input autoComplete="email" onChange={(event) => setEmail(event.target.value)} required type="email" value={email} /></label>{message && <p className="auth-success" role="status">{message}</p>}{error && <ErrorText>{error}</ErrorText>}<button className="pill-button pill-button--dark wide-button" disabled={requestState.isLoading}>{requestState.isLoading ? 'SENDING…' : 'SEND RESET LINK'}</button><Link className="text-link" to="/login">BACK TO SIGN IN</Link></form></section></main><SiteFooter /></>
}

export function ResetPasswordPage() {
  const [resetPassword, resetState] = useResetPasswordMutation()
  const [showPassword, setShowPassword] = useState(false)
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const tokenParams = new URLSearchParams(window.location.search)
  const tokenHash = tokenParams.get('token_hash')
  const isRecovery = tokenParams.get('type') === 'recovery'
  return <><SiteHeader cartCount={0} onOpenCart={() => {}} /><main className="auth-page auth-page--single"><section className="auth-form-panel"><p className="eyebrow">ONYX / ACCOUNT</p><h1 className="display-heading">CHOOSE A NEW PASSWORD</h1>{!tokenHash || !isRecovery ? <><p className="auth-help-copy">This reset link is missing or has expired. Request a new one to continue.</p><Link className="pill-button pill-button--dark" to="/forgot-password">REQUEST A NEW LINK</Link></> : <form className="auth-form" onSubmit={async (event) => { event.preventDefault(); setError(''); setMessage(''); try { await resetPassword({ tokenHash, password }).unwrap(); window.history.replaceState(null, '', window.location.pathname); setMessage('Your password is updated. Sign in with your new password.'); setPassword('') } catch (reason) { setError(typeof reason === 'object' && reason && 'data' in reason ? String((reason as { data?: { error?: { message?: string } } }).data?.error?.message ?? 'This reset link is invalid or expired.') : 'This reset link is invalid or expired.') } }}><label>New password<span className="password-input-wrap"><input autoComplete="new-password" minLength={8} onChange={(event) => setPassword(event.target.value)} required type={showPassword ? 'text' : 'password'} value={password} /><button aria-label={showPassword ? 'Hide password' : 'Show password'} className="password-visibility" onClick={() => setShowPassword((visible) => !visible)} type="button">{showPassword ? 'HIDE' : 'SHOW'}</button></span></label>{error && <ErrorText>{error}</ErrorText>}{message && <p className="auth-success" role="status">{message}</p>}<button className="pill-button pill-button--dark wide-button" disabled={resetState.isLoading}>{resetState.isLoading ? 'UPDATING…' : 'UPDATE PASSWORD'}</button>{message && <Link className="text-link" to="/login">GO TO SIGN IN</Link>}</form>}</section></main><SiteFooter /></>
}

export function AccountPage() {
  const token = getAccessToken()
  const name = localStorage.getItem('onyx-user-name')?.split(' ')[0]
  const [page, setPage] = useState(1)
  const query = useGetOrdersQuery(page, { skip: !token })
  const orders = query.data?.data ?? []
  const totalOrders = query.data?.pagination.total ?? orders.length
  const totalSpent = orders.reduce((sum, order) => sum + Number(order.total), 0)
  const inProgress = orders.filter((order) => ['pending', 'paid', 'shipped'].includes(order.status)).length
  if (!token) return <Page title="MY ACCOUNT"><p><Link className="text-link" to="/login">SIGN IN</Link> to view your orders.</p></Page>

  return <Frame><main className="account-dashboard content-shell">
    <section className="account-welcome">
      <div><p className="eyebrow">ONYX / YOUR SPACE</p><h1 className="display-heading">WELCOME BACK{name ? `, ${name.toUpperCase()}` : ''}</h1><p>Your orders, account details, and next favourites are all here.</p></div>
      <Link className="pill-button pill-button--dark" to="/shop">EXPLORE THE SHOP</Link>
    </section>
    {query.isError && <ErrorText>We couldn’t load your account activity. Please refresh and try again.</ErrorText>}
    <section aria-label="Account summary" className="account-summary-grid">
      <article><span>YOUR ORDERS</span><strong>{query.isLoading ? '—' : totalOrders}</strong><p>Placed with ONYX</p></article>
      <article><span>IN PROGRESS</span><strong>{query.isLoading ? '—' : inProgress}</strong><p>Paid or preparing to ship</p></article>
      <article><span>TOTAL SPENT</span><strong>{query.isLoading ? '—' : money(totalSpent)}</strong><p>Across recent orders</p></article>
    </section>
    <section className="account-orders-panel">
      <div className="account-section-heading"><div><p className="eyebrow">YOUR PURCHASES</p><h2 className="display-heading">ORDER HISTORY</h2></div><SignOutButton className="text-link" /></div>
      {query.isLoading ? <p className="account-empty">Loading your orders…</p> : orders.length ? <div className="account-order-list">{orders.map((order) => <Link className="account-order-card" key={order.id} to={`/account/orders/${order.id}`}><div className="account-order-mark">ON</div><div className="account-order-copy"><span>ORDER · {order.id.slice(0, 8).toUpperCase()}</span><strong>{order.order_items.length} {order.order_items.length === 1 ? 'item' : 'items'} · {new Date(order.created_at).toLocaleDateString()}</strong></div><span className={`account-order-status status-${order.status}`}>{order.status}</span><strong className="account-order-total">{money(order.total)}</strong><span className="account-order-arrow">VIEW →</span></Link>)}</div> : <div className="account-empty"><div className="account-empty-icon">✦</div><h3>Your ONYX story starts here.</h3><p>Your orders will appear here after your first checkout.</p><Link className="pill-button pill-button--outline" to="/shop">FIND YOUR EVERYDAY PIECE</Link></div>}
      {totalOrders > 12 && <div className="pagination"><button disabled={page <= 1} onClick={() => setPage(page - 1)}>PREVIOUS</button><span>PAGE {page}</span><button disabled={orders.length < 12} onClick={() => setPage(page + 1)}>NEXT</button></div>}
      <div className="account-security-section"><div className="account-section-heading"><div><p className="eyebrow">PROFILE ACCESS</p><h2 className="display-heading">SECURITY SETTINGS</h2></div></div><AccountSecurity /></div>
    </section>
  </main><SiteFooter /></Frame>
}

export function OrderPage() { const { id = '' } = useParams(); const query = useGetOrderQuery(id); const order = query.data?.data; return <Page title="ORDER DETAILS">{query.isLoading ? <p>Loading…</p> : !order ? <p>Order could not be found.</p> : <><p>#{order.id} · {order.status.toUpperCase()} · {new Date(order.created_at).toLocaleDateString()}</p>{order.order_items.map((item, index) => <p key={index}>{item.title} · {item.size} / {item.color} · {item.quantity} × {money(item.unit_price)}</p>)}<h2>TOTAL {money(order.total)}</h2><address>{Object.values(order.shipping_address).filter(Boolean).join(', ')}</address><button className="pill-button pill-button--outline" onClick={() => window.print()}>PRINT RECEIPT</button></>}</Page> }

export function PaymentSuccessPage() { const [params] = useSearchParams(); const sessionId = params.get('session_id') ?? ''; const query = useVerifyPaymentQuery(sessionId, { skip: !sessionId }); const dispatch = useDispatch<AppDispatch>(); useEffect(() => { if (query.data?.data.paid) dispatch(clearCart()) }, [dispatch, query.data?.data.paid]); return <Page title="ORDER CONFIRMATION">{!sessionId ? <p>No payment session was provided.</p> : query.isLoading ? <p>Confirming your payment…</p> : query.data?.data.paid ? <><p>Your payment is confirmed. Thank you for choosing ONYX.</p>{query.data.data.order && <Link className="pill-button pill-button--dark" to={`/account/orders/${query.data.data.order.id}`}>VIEW ORDER</Link>}</> : <p>We are still waiting for Stripe to confirm this payment. Refresh this page in a moment or check your orders.</p>}</Page> }

export function AdminPage() { const [tab, setTab] = useState<'products'|'orders'>('products'); const products = useGetAdminProductsQuery(1); const orders = useGetAdminOrdersQuery(1, { skip: tab !== 'orders' }); const [remove] = useDeleteProductMutation(); const [update] = useUpdateOrderMutation(); const [save] = useSaveProductMutation(); const [notice, setNotice] = useState(''); const [newTitle, setNewTitle] = useState(''); const [adminError, setAdminError] = useState(''); if (!localStorage.getItem('onyx-access-token')) return <Page title="ADMIN"><p>Please <Link to="/login">sign in</Link> first.</p></Page>; return <Page title="ADMIN DASHBOARD"><div className="store-tools"><button className="text-link" onClick={() => setTab('products')}>PRODUCTS</button><button className="text-link" onClick={() => setTab('orders')}>ORDERS</button></div>{notice && <p role="status">{notice}</p>}{tab === 'products' ? <><form className="admin-add" onSubmit={async (event) => { event.preventDefault(); setAdminError(''); try { const fallback = demoProducts[0]; await save({ title: newTitle, price: Number(fallback.price), discount: 0, stock: 0, category_id: fallback.category_id, colors: ['Black'], sizes: ['S','M','L','XL'], description: '', image_urls: fallback.image_urls, is_bestseller: false }).unwrap(); setNewTitle(''); setNotice('Product created.') } catch { setAdminError('Could not create product. Choose a category and add three image URLs in the product editor/API.') } }}><label>New product title<input required value={newTitle} onChange={(event) => setNewTitle(event.target.value)} /></label><button className="pill-button pill-button--dark">ADD PRODUCT</button></form>{adminError && <ErrorText>{adminError}</ErrorText>}{products.data?.data.map((product) => <div className="order-row" key={product.id}><span>{product.title}</span><span>{money(product.price)}</span><span>{product.stock} IN STOCK</span><button className="text-link" onClick={async () => { if (window.confirm(`Delete ${product.title}?`)) { await remove(product.id); setNotice('Product deleted.') } }}>DELETE</button></div>)}</> : orders.data?.data.map((order) => <div className="order-row" key={order.id}><span>#{order.id.slice(0,8)}</span><span>{money(order.total)}</span><select value={order.status} onChange={async (event) => { await update({ id: order.id, status: event.target.value }); setNotice('Order status updated.') }}><option>pending</option><option>paid</option><option>shipped</option><option>delivered</option></select><button className="text-link" onClick={() => window.print()}>PRINT</button></div>)}</Page> }
