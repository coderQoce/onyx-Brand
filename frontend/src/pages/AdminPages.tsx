import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { AccountSecurity } from '../components/AccountSecurity'
import { useAdminOutletContext } from '../components/AdminLayout'
import {
  useGetCustomerProfileQuery,
  useUpdateCustomerProfileMutation,
  useDeleteCategoryMutation,
  useSaveCategoryMutation,
  useUploadAdminImageMutation,
} from '../services/api'
import {
  useBulkUpdateAdminProductsMutation,
  useCancelAdminOrderMutation,
  useDeleteAdminCatalogProductMutation,
  useDeleteAdminDiscountMutation,
  useDuplicateAdminProductMutation,
  useGetAdminCatalogProductsQuery,
  useGetAdminCategoriesForCatalogQuery,
  useGetAdminCustomerQuery,
  useGetAdminCustomersQuery,
  useGetAdminDashboardQuery,
  useGetAdminDiscountsQuery,
  useGetAdminHomepageContentQuery,
  useGetAdminInventoryQuery,
  useGetAdminNewsletterQuery,
  useGetAdminOrdersPageQuery,
  useGetAdminReportsQuery,
  useGetAdminReturnsQuery,
  useGetAdminReviewsQuery,
  useLazyExportAdminNewsletterQuery,
  useLazyExportAdminReportsQuery,
  useMarkAdminOrderRefundMutation,
  useSaveAdminCatalogProductMutation,
  useSaveAdminDiscountMutation,
  useSetAdminCustomerBlockedMutation,
  useUpdateAdminHomepageContentMutation,
  useUpdateAdminOrderMutation,
  useUpdateAdminReturnMutation,
  useUpdateAdminReviewMutation,
  type AdminDiscount,
  type AdminDiscountInput,
  type AdminOrder,
  type AdminProduct,
  type AdminReview,
} from '../services/admin-operations-api'
import { useGetAdminCategoriesQuery } from '../services/api'
import type { Category, CategoryGroup } from '../types/catalog'
import { updateStoredUserName } from '../auth/session'
import './AdminPages.css'

function messageFromError(reason: unknown, fallback: string) {
  if (typeof reason === 'object' && reason !== null && 'data' in reason) {
    const data = reason.data
    if (typeof data === 'object' && data !== null && 'error' in data) {
      const error = data.error
      if (typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string') {
        return error.message
      }
    }
  }
  return fallback
}

function money(value: number | string) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(value) || 0)
}

function PageHeading({ eyebrow, title, description }: { eyebrow: string; title: string; description?: string }) {
  return (
    <div className="admin-page-heading">
      <p className="eyebrow">{eyebrow}</p>
      <h2 className="display-heading">{title}</h2>
      {description && <p>{description}</p>}
    </div>
  )
}

function LoadingState() {
  return <p className="admin-page-state" aria-live="polite">LOADING…</p>
}

function ErrorState({ children }: { children: string }) {
  return <p className="admin-page-state admin-page-state--error" role="alert">{children}</p>
}

function EmptyState({ children }: { children: string }) {
  return <p className="admin-page-state">{children}</p>
}

function Pager({ page, totalPages, onChange }: { page: number; totalPages: number; onChange: (page: number) => void }) {
  if (totalPages <= 1) return null
  return (
    <div className="admin-pager">
      <button disabled={page <= 1} onClick={() => onChange(page - 1)} type="button">PREVIOUS</button>
      <span>PAGE {page} / {totalPages}</span>
      <button disabled={page >= totalPages} onClick={() => onChange(page + 1)} type="button">NEXT</button>
    </div>
  )
}

export function AdminDashboardPage() {
  const query = useGetAdminDashboardQuery()
  const data = query.data?.data
  const maximumRevenue = Math.max(1, ...(data?.dailyRevenue.map((entry) => entry.amount) ?? []))

  return (
    <div className="admin-page">
      <PageHeading eyebrow="ONYX / OPERATIONS" title="DASHBOARD" description="Revenue, fulfilment, and store performance at a glance." />
      {query.isLoading ? <LoadingState /> : query.isError || !data ? <ErrorState>Dashboard metrics could not be loaded. Refresh and try again.</ErrorState> : (
        <>
          <div className="admin-kpi-grid">
            <article><span>REVENUE TODAY</span><strong>{money(data.revenue.today)}</strong></article>
            <article><span>REVENUE THIS WEEK</span><strong>{money(data.revenue.week)}</strong></article>
            <article><span>REVENUE THIS MONTH</span><strong>{money(data.revenue.month)}</strong></article>
            <article><span>ORDERS</span><strong>{data.orderCount}</strong></article>
            <article><span>NEW CUSTOMERS</span><strong>{data.newCustomers}</strong></article>
            <article><span>AVERAGE ORDER VALUE</span><strong>{money(data.averageOrderValue)}</strong></article>
            <article className={data.grossProductProfit.month.missingCostItems ? 'admin-kpi-incomplete' : ''}><span>GROSS PRODUCT PROFIT / MONTH</span><strong>{data.grossProductProfit.month.value == null ? 'ADD COSTS' : money(data.grossProductProfit.month.value)}</strong><small>{data.grossProductProfit.month.missingCostItems ? `${data.grossProductProfit.month.missingCostItems} sold units need a cost to complete this figure.` : 'Product sales minus recorded unit costs; before fees and tax.'}</small></article>
          </div>
          <div className="admin-dashboard-grid">
            <section className="admin-panel-card admin-revenue-chart">
              <div className="admin-card-heading"><div><p className="eyebrow">LAST 7 DAYS</p><h3>REVENUE</h3></div><strong>{money(data.revenue.week)}</strong></div>
              <div aria-label="Daily revenue chart" className="admin-chart-bars" role="img">
                {data.dailyRevenue.map(({ date, amount }) => (
                  <div className="admin-chart-column" key={date}>
                    <span className="admin-chart-value">{money(amount)}</span>
                    <div className="admin-chart-track"><span style={{ height: `${Math.max(3, amount / maximumRevenue * 100)}%` }} /></div>
                    <small>{new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short' })}</small>
                  </div>
                ))}
              </div>
            </section>
            <section className="admin-panel-card">
              <div className="admin-card-heading"><div><p className="eyebrow">PRODUCT PERFORMANCE</p><h3>BEST SELLERS</h3></div></div>
              {data.bestSellers.length ? <div className="admin-simple-list">{data.bestSellers.map((product) => (
                <div key={`${product.product_id}-${product.title}`}><span>{product.title}</span><strong>{product.quantity} sold</strong></div>
              ))}</div> : <EmptyState>No sales recorded yet.</EmptyState>}
            </section>
            <section className="admin-panel-card">
              <div className="admin-card-heading"><div><p className="eyebrow">STOCK ALERTS</p><h3>LOW INVENTORY</h3></div><Link className="text-link" to="/admin/inventory">VIEW ALL</Link></div>
              {data.lowStock.length ? <div className="admin-simple-list">{data.lowStock.map((product) => (
                <div key={product.id}><span>{product.title}</span><strong className="admin-stock-alert">{product.stock} left</strong></div>
              ))}</div> : <EmptyState>No low-stock products.</EmptyState>}
            </section>
            <section className="admin-panel-card admin-dashboard-recent">
              <div className="admin-card-heading"><div><p className="eyebrow">LATEST ACTIVITY</p><h3>RECENT ORDERS</h3></div><Link className="text-link" to="/admin/orders">ALL ORDERS</Link></div>
              {data.recentOrders.length ? <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>ORDER</th><th>CUSTOMER</th><th>DATE</th><th>TOTAL</th><th>STATUS</th></tr></thead><tbody>
                {data.recentOrders.map((order) => <tr key={order.id}><td>#{order.id.slice(0, 8).toUpperCase()}</td><td>{order.customer_email ?? order.customer_name ?? 'Customer'}</td><td>{new Date(order.created_at).toLocaleDateString()}</td><td>{money(order.total)}</td><td>{order.status.replaceAll('_', ' ')}</td></tr>)}
              </tbody></table></div> : <EmptyState>No recent orders.</EmptyState>}
            </section>
          </div>
        </>
      )}
    </div>
  )
}

interface ProductFormState {
  title: string
  price: string
  cost: string
  discount: string
  stock: string
  category_id: string
  colors: string
  sizes: string
  description: string
  image_urls: string[]
  is_bestseller: boolean
  is_featured: boolean
  is_published: boolean
  variant_stock: Record<string, string>
}

const emptyProduct: ProductFormState = {
  title: '',
  price: '',
  cost: '',
  discount: '0',
  stock: '0',
  category_id: '',
  colors: '',
  sizes: '',
  description: '',
  image_urls: ['', '', ''],
  is_bestseller: false,
  is_featured: false,
  is_published: false,
  variant_stock: {},
}

const csvValues = (value: string) => value.split(',').map((item) => item.trim()).filter(Boolean)
const variantKey = (size: string, color: string) => `${size}::${color}`

export function AdminProductsPage() {
  const { searchTerm } = useAdminOutletContext()
  const [page, setPage] = useState(1)
  const [visibility, setVisibility] = useState<'all' | 'published' | 'draft'>('all')
  const query = useGetAdminCatalogProductsQuery({ page, q: searchTerm || undefined, published: visibility })
  const categories = useGetAdminCategoriesForCatalogQuery()
  const [saveProduct, saveState] = useSaveAdminCatalogProductMutation()
  const [deleteProduct] = useDeleteAdminCatalogProductMutation()
  const [duplicateProduct] = useDuplicateAdminProductMutation()
  const [bulkUpdate, bulkState] = useBulkUpdateAdminProductsMutation()
  const [uploadImage] = useUploadAdminImageMutation()
  const [editing, setEditing] = useState<AdminProduct | null>(null)
  const [form, setForm] = useState<ProductFormState>(emptyProduct)
  const [trackVariants, setTrackVariants] = useState(false)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const products = query.data?.data ?? []
  const sizes = csvValues(form.sizes)
  const colors = csvValues(form.colors)
  const variants = useMemo(() => sizes.flatMap((size) => colors.map((color) => ({ size, color, key: variantKey(size, color) }))), [sizes.join('|'), colors.join('|')])

  function startEdit(product: AdminProduct) {
    setEditing(product)
    setTrackVariants(Object.keys(product.variant_stock ?? {}).length > 0)
    setForm({
      title: product.title,
      price: String(product.price),
      cost: product.cost == null ? '' : String(product.cost),
      discount: String(product.discount),
      stock: String(product.stock),
      category_id: product.category_id,
      colors: product.colors.map((item) => typeof item === 'string' ? item : String((item as Record<string, unknown>).name ?? '')).join(', '),
      sizes: product.sizes.join(', '),
      description: product.description,
      image_urls: [...product.image_urls],
      is_bestseller: product.is_bestseller,
      is_featured: product.is_featured,
      is_published: product.is_published,
      variant_stock: Object.fromEntries(Object.entries(product.variant_stock ?? {}).map(([key, count]) => [key, String(count)])),
    })
    setError('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setNotice('')
    const stockByVariant = trackVariants
      ? Object.fromEntries(variants.map(({ key }) => [key, Number(form.variant_stock[key] ?? 0)]))
      : {}
    try {
      await saveProduct({
        ...(editing ? { id: editing.id } : {}),
        title: form.title,
        price: Number(form.price),
        cost: form.cost.trim() === '' ? null : Number(form.cost),
        discount: Number(form.discount),
        stock: trackVariants ? Object.values(stockByVariant).reduce((sum, count) => sum + count, 0) : Number(form.stock),
        category_id: form.category_id,
        colors,
        sizes,
        description: form.description,
        image_urls: form.image_urls,
        is_bestseller: form.is_bestseller,
        is_featured: form.is_featured,
        is_published: form.is_published,
        variant_stock: stockByVariant,
      }).unwrap()
      setNotice(editing ? 'Product updated.' : 'Product created.')
      setForm(emptyProduct)
      setEditing(null)
      setTrackVariants(false)
    } catch (reason) {
      setError(messageFromError(reason, 'Product could not be saved. Check the required fields and all three image URLs.'))
    }
  }

  async function upload(index: number, file?: File) {
    if (!file) return
    setError('')
    const body = new FormData()
    body.append('image', file)
    try {
      const result = await uploadImage(body).unwrap()
      setForm((current) => {
        const imageUrls = [...current.image_urls]
        imageUrls[index] = result.data.url
        return { ...current, image_urls: imageUrls }
      })
    } catch (reason) {
      setError(messageFromError(reason, 'Image upload failed. Use a JPG or PNG no larger than 5 MB.'))
    }
  }

  async function runBulk(action: 'publish' | 'unpublish' | 'delete') {
    if (!selectedIds.length) return
    if (action === 'delete' && !window.confirm(`Delete ${selectedIds.length} selected products?`)) return
    setError('')
    try {
      await bulkUpdate({ ids: selectedIds, action }).unwrap()
      setNotice(`${selectedIds.length} product${selectedIds.length === 1 ? '' : 's'} updated.`)
      setSelectedIds([])
    } catch (reason) {
      setError(messageFromError(reason, 'The bulk action could not be completed.'))
    }
  }

  return (
    <div className="admin-page">
      <PageHeading eyebrow="ONYX / CATALOG" title="PRODUCTS" description="Create and maintain product listings, variants, pricing, and visibility." />
      {error && <ErrorState>{error}</ErrorState>}
      {notice && <p className="admin-page-state" role="status">{notice}</p>}
      <form className="admin-editor admin-product-editor" onSubmit={(event) => void submit(event)}>
        <h3>{editing ? `EDIT ${editing.title.toUpperCase()}` : 'CREATE PRODUCT'}</h3>
        <div className="admin-form-grid">
          <label>Product title<input maxLength={200} onChange={(event) => setForm({ ...form, title: event.target.value })} required value={form.title} /></label>
          <label>Category<select onChange={(event) => setForm({ ...form, category_id: event.target.value })} required value={form.category_id}>
            <option value="">Select category</option>
            {categories.data?.data.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select></label>
          <label>Price<input min="0" onChange={(event) => setForm({ ...form, price: event.target.value })} required step="0.01" type="number" value={form.price} /></label>
          <label>Unit cost<input aria-describedby="product-cost-help" min="0" onChange={(event) => setForm({ ...form, cost: event.target.value })} step="0.01" type="number" value={form.cost} /><small id="product-cost-help">Required for gross profit reports. Leave blank when unknown.</small></label>
          <label>Sale discount (%)<input max="100" min="0" onChange={(event) => setForm({ ...form, discount: event.target.value })} required step="0.01" type="number" value={form.discount} /></label>
          <label>Colours, comma separated<input onChange={(event) => setForm({ ...form, colors: event.target.value })} required value={form.colors} /></label>
          <label>Sizes, comma separated<input onChange={(event) => setForm({ ...form, sizes: event.target.value })} required value={form.sizes} /></label>
        </div>
        {!trackVariants && <label className="admin-field">Total stock<input min="0" onChange={(event) => setForm({ ...form, stock: event.target.value })} required type="number" value={form.stock} /></label>}
        <label className="admin-field">Description<textarea maxLength={50000} onChange={(event) => setForm({ ...form, description: event.target.value })} value={form.description} /></label>
        <div className="admin-image-grid">
          {form.image_urls.map((url, index) => (
            <label key={index}>IMAGE {index + 1}
              {url && <img alt={`${form.title || 'Product'} image ${index + 1} preview`} src={url} />}
              <input accept="image/png,image/jpeg" onChange={(event) => void upload(index, event.target.files?.[0])} type="file" />
              <input aria-label={`Image ${index + 1} URL`} onChange={(event) => setForm((current) => {
                const imageUrls = [...current.image_urls]
                imageUrls[index] = event.target.value
                return { ...current, image_urls: imageUrls }
              })} placeholder="or paste image URL" required type="url" value={url} />
            </label>
          ))}
        </div>
        <label className="admin-check"><input checked={trackVariants} onChange={(event) => {
          const enabled = event.target.checked
          setTrackVariants(enabled)
          if (enabled && Object.keys(form.variant_stock).length === 0) {
            setForm((current) => ({ ...current, variant_stock: Object.fromEntries(variants.map(({ key }) => [key, '0'])) }))
          } else if (!enabled && trackVariants) {
            setForm((current) => ({
              ...current,
              stock: String(Object.values(current.variant_stock).reduce((sum, count) => sum + Number(count || 0), 0)),
            }))
          }
        }} type="checkbox" /> TRACK STOCK PER SIZE AND COLOUR</label>
        {trackVariants && (
          <div className="admin-variant-stock">
            {!variants.length && <p className="admin-page-state">Add at least one size and colour to configure variant stock.</p>}
            {variants.map(({ size, color, key }) => <label key={key}>{size} / {color}
              <input min="0" onChange={(event) => setForm((current) => ({ ...current, variant_stock: { ...current.variant_stock, [key]: event.target.value } }))} type="number" value={form.variant_stock[key] ?? '0'} />
            </label>)}
          </div>
        )}
        <div className="admin-product-toggles">
          <label className="admin-check"><input checked={form.is_published} onChange={(event) => setForm({ ...form, is_published: event.target.checked })} type="checkbox" /> PUBLISHED</label>
          <label className="admin-check"><input checked={form.is_bestseller} onChange={(event) => setForm({ ...form, is_bestseller: event.target.checked })} type="checkbox" /> BESTSELLER</label>
          <label className="admin-check"><input checked={form.is_featured} onChange={(event) => setForm({ ...form, is_featured: event.target.checked })} type="checkbox" /> FEATURED</label>
        </div>
        <div className="admin-button-row">
          <button className="pill-button pill-button--dark" disabled={saveState.isLoading}>{saveState.isLoading ? 'SAVING…' : editing ? 'SAVE CHANGES' : 'CREATE PRODUCT'}</button>
          {editing && <button className="pill-button pill-button--outline" onClick={() => { setEditing(null); setForm(emptyProduct); setTrackVariants(false) }} type="button">CANCEL EDIT</button>}
        </div>
      </form>
      <div className="admin-toolbar">
        <label>VISIBILITY<select onChange={(event) => { setVisibility(event.target.value as typeof visibility); setPage(1) }} value={visibility}>
          <option value="all">All products</option><option value="published">Published</option><option value="draft">Drafts</option>
        </select></label>
        <div className="admin-button-row">
          <button disabled={!selectedIds.length || bulkState.isLoading} onClick={() => void runBulk('publish')} type="button">PUBLISH SELECTED</button>
          <button disabled={!selectedIds.length || bulkState.isLoading} onClick={() => void runBulk('unpublish')} type="button">UNPUBLISH</button>
          <button disabled={!selectedIds.length || bulkState.isLoading} onClick={() => void runBulk('delete')} type="button">DELETE</button>
        </div>
      </div>
      {query.isLoading ? <LoadingState /> : query.isError ? <ErrorState>Products could not be loaded.</ErrorState> : products.length ? (
        <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th><input aria-label="Select all products on this page" checked={products.length > 0 && products.every((product) => selectedIds.includes(product.id))} onChange={(event) => setSelectedIds(event.target.checked ? products.map((product) => product.id) : selectedIds.filter((id) => !products.some((product) => product.id === id)))} type="checkbox" /></th><th>PRODUCT</th><th>PRICE</th><th>STOCK</th><th>VISIBILITY</th><th>ACTIONS</th></tr></thead><tbody>
          {products.map((product) => <tr key={product.id}>
            <td><input aria-label={`Select ${product.title}`} checked={selectedIds.includes(product.id)} onChange={(event) => setSelectedIds(event.target.checked ? [...selectedIds, product.id] : selectedIds.filter((id) => id !== product.id))} type="checkbox" /></td>
            <td><div className="admin-product-cell"><img alt="" src={product.image_urls[0]} /><span><strong>{product.title}</strong><small>{product.category_id}</small></span></div></td>
            <td>{money(Number(product.price) * (1 - Number(product.discount) / 100))}</td>
            <td className={product.stock <= 5 ? 'admin-stock-alert' : ''}>{product.stock}</td>
            <td>{product.is_published ? 'PUBLISHED' : 'DRAFT'}{product.is_featured && ' · FEATURED'}</td>
            <td><div className="admin-row-actions">
              <button onClick={() => startEdit(product)} type="button">EDIT</button>
              <button onClick={async () => { try { await duplicateProduct(product.id).unwrap(); setNotice('Draft copy created.') } catch (reason) { setError(messageFromError(reason, 'Product could not be duplicated.')) } }} type="button">DUPLICATE</button>
              <button onClick={async () => { if (!window.confirm(`Delete ${product.title}?`)) return; try { await deleteProduct(product.id).unwrap(); setNotice('Product deleted.') } catch (reason) { setError(messageFromError(reason, 'Product could not be deleted.')) } }} type="button">DELETE</button>
            </div></td>
          </tr>)}
        </tbody></table></div>
      ) : <EmptyState>No products match this filter.</EmptyState>}
      {query.data && <Pager page={page} totalPages={query.data.pagination.totalPages} onChange={setPage} />}
    </div>
  )
}

export function AdminCategoriesPage() {
  const { searchTerm } = useAdminOutletContext()
  const query = useGetAdminCategoriesQuery()
  const [saveCategory, saveState] = useSaveCategoryMutation()
  const [deleteCategory] = useDeleteCategoryMutation()
  const [editing, setEditing] = useState<Category | null>(null)
  const [name, setName] = useState('')
  const [group, setGroup] = useState<CategoryGroup>('tops')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const categories = (query.data?.data ?? []).filter((category) =>
    `${category.name} ${category.group}`.toLowerCase().includes(searchTerm.toLowerCase()),
  )

  function edit(category: Category) {
    setEditing(category)
    setName(category.name)
    setGroup(category.group)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    try {
      await saveCategory({ ...(editing ? { id: editing.id } : {}), name, group }).unwrap()
      setNotice(editing ? 'Category updated.' : 'Category created.')
      setEditing(null)
      setName('')
      setGroup('tops')
    } catch (reason) {
      setError(messageFromError(reason, 'Category could not be saved. Names must be unique.'))
    }
  }

  return (
    <div className="admin-page">
      <PageHeading eyebrow="ONYX / CATALOG" title="CATEGORIES" description="Organise product collections into tops and bottoms." />
      {error && <ErrorState>{error}</ErrorState>}{notice && <p className="admin-page-state" role="status">{notice}</p>}
      <form className="admin-inline-form" onSubmit={(event) => void submit(event)}>
        <label>Category name<input maxLength={100} onChange={(event) => setName(event.target.value)} required value={name} /></label>
        <label>Group<select onChange={(event) => setGroup(event.target.value as CategoryGroup)} value={group}><option value="tops">Tops</option><option value="bottoms">Bottoms</option></select></label>
        <button className="pill-button pill-button--dark" disabled={saveState.isLoading}>{editing ? 'SAVE CATEGORY' : 'ADD CATEGORY'}</button>
        {editing && <button className="pill-button pill-button--outline" onClick={() => { setEditing(null); setName('') }} type="button">CANCEL</button>}
      </form>
      {query.isLoading ? <LoadingState /> : query.isError ? <ErrorState>Categories could not be loaded.</ErrorState> : categories.length ? (
        <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>NAME</th><th>GROUP</th><th>ACTIONS</th></tr></thead><tbody>
          {categories.map((category) => <tr key={category.id}><td>{category.name}</td><td>{category.group}</td><td><div className="admin-row-actions"><button onClick={() => edit(category)} type="button">EDIT</button><button onClick={async () => { if (!window.confirm(`Delete ${category.name}?`)) return; try { await deleteCategory(category.id).unwrap(); setNotice('Category deleted.') } catch (reason) { setError(messageFromError(reason, 'Category is still assigned to products.')) } }} type="button">DELETE</button></div></td></tr>)}
        </tbody></table></div>
      ) : <EmptyState>{searchTerm ? 'No categories match this search.' : 'No categories have been created.'}</EmptyState>}
    </div>
  )
}

export function AdminInventoryPage() {
  const { searchTerm } = useAdminOutletContext()
  const query = useGetAdminInventoryQuery({ q: searchTerm || undefined })
  return (
    <div className="admin-page">
      <PageHeading eyebrow="ONYX / OPERATIONS" title="INVENTORY" description="Review stock levels and per-variant availability." />
      {query.isLoading ? <LoadingState /> : query.isError ? <ErrorState>Inventory could not be loaded.</ErrorState> : query.data?.data.length ? (
        <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>PRODUCT</th><th>TOTAL</th><th>VARIANT STOCK</th><th>ALERT</th></tr></thead><tbody>
          {query.data.data.map((product) => {
            const variants = Object.entries(product.variant_stock ?? {})
            return <tr key={product.id}><td>{product.title}</td><td>{product.stock}</td><td>{variants.length ? variants.map(([variant, stock]) => `${variant.replace('::', ' / ')}: ${stock}`).join(' · ') : 'Legacy total stock'}</td><td className={product.stock <= 5 ? 'admin-stock-alert' : ''}>{product.stock <= 5 ? 'LOW STOCK' : 'HEALTHY'}</td></tr>
          })}
        </tbody></table></div>
      ) : <EmptyState>No inventory matches the current search.</EmptyState>}
    </div>
  )
}

function AdminOrderCard({ order, onError, onNotice }: { order: AdminOrder; onError: (value: string) => void; onNotice: (value: string) => void }) {
  const [status, setStatus] = useState(order.status)
  const [tracking, setTracking] = useState(order.tracking_number ?? '')
  const [note, setNote] = useState(order.internal_note ?? '')
  const [updateOrder, updateState] = useUpdateAdminOrderMutation()
  const [cancelOrder, cancelState] = useCancelAdminOrderMutation()
  const [markRefund, refundState] = useMarkAdminOrderRefundMutation()

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onError('')
    try {
      await updateOrder({ id: order.id, patch: { status, tracking_number: tracking || null, internal_note: note } }).unwrap()
      onNotice('Order details saved.')
    } catch (reason) {
      onError(messageFromError(reason, 'Order details could not be saved.'))
    }
  }

  return (
    <details className="admin-order-card">
      <summary><span>#{order.id.slice(0, 8).toUpperCase()}</span><span>{order.customer_email ?? 'Customer'}</span><span>{money(order.total)}</span><span>{order.status.replaceAll('_', ' ')}</span></summary>
      <div className="admin-order-detail">
        <p>{order.order_items.map((item) => `${item.title} · ${item.size}/${item.color} × ${item.quantity}`).join(' | ')}</p>
        <form className="admin-form-grid" onSubmit={(event) => void save(event)}>
          <label>Status<select disabled={['cancelled', 'cancellation_pending'].includes(order.status)} onChange={(event) => setStatus(event.target.value)} value={status}>
            {['pending', 'paid', 'shipped', 'delivered'].map((value) => <option key={value}>{value}</option>)}
          </select></label>
          <label>Tracking number<input maxLength={160} onChange={(event) => setTracking(event.target.value)} value={tracking} /></label>
          <label className="admin-span-two">Internal notes<textarea maxLength={4000} onChange={(event) => setNote(event.target.value)} value={note} /></label>
          <button className="pill-button pill-button--dark" disabled={updateState.isLoading}>{updateState.isLoading ? 'SAVING…' : 'SAVE ORDER'}</button>
          <button className="pill-button pill-button--outline" onClick={() => window.print()} type="button">PRINT PACKING SLIP</button>
        </form>
        <p className="admin-manual-note">Stripe is not connected here. Refunds must be processed separately before marking them complete.</p>
        <div className="admin-button-row">
          {!['cancelled', 'cancellation_pending'].includes(order.status) && <button disabled={cancelState.isLoading} onClick={async () => {
            if (!window.confirm('Cancel this order? This does not issue a Stripe refund.')) return
            onError('')
            try { await cancelOrder(order.id).unwrap(); onNotice('Order cancelled. Process any required refund separately.') }
            catch (reason) { onError(messageFromError(reason, 'Order could not be cancelled.')) }
          }} type="button">CANCEL ORDER</button>}
          {order.refund_status !== 'manual_complete' && <button disabled={refundState.isLoading} onClick={async () => {
            if (!window.confirm('Record that this order refund was processed outside ONYX?')) return
            onError('')
            try { await markRefund(order.id).unwrap(); onNotice('Manual refund recorded.') }
            catch (reason) { onError(messageFromError(reason, 'Refund status could not be updated.')) }
          }} type="button">MARK MANUAL REFUND COMPLETE</button>}
          {order.refund_status === 'manual_complete' && <span>MANUAL REFUND RECORDED</span>}
        </div>
      </div>
    </details>
  )
}

export function AdminOrdersPage() {
  const { searchTerm } = useAdminOutletContext()
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('')
  const query = useGetAdminOrdersPageQuery({ page, q: searchTerm || undefined, status: status || undefined })
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  return (
    <div className="admin-page">
      <PageHeading eyebrow="ONYX / FULFILMENT" title="ORDERS" description="Search, update shipment details, and print packing slips." />
      {error && <ErrorState>{error}</ErrorState>}{notice && <p className="admin-page-state" role="status">{notice}</p>}
      <div className="admin-toolbar"><label>STATUS<select onChange={(event) => { setStatus(event.target.value); setPage(1) }} value={status}>
        <option value="">All statuses</option>{['pending', 'paid', 'shipped', 'delivered', 'cancellation_pending', 'cancelled'].map((item) => <option key={item}>{item}</option>)}
      </select></label></div>
      {query.isLoading ? <LoadingState /> : query.isError ? <ErrorState>Orders could not be loaded.</ErrorState> : query.data?.data.length ? (
        <div className="admin-order-list">{query.data.data.map((order) => <AdminOrderCard key={order.id} onError={setError} onNotice={setNotice} order={order} />)}</div>
      ) : <EmptyState>No orders match this search and filter.</EmptyState>}
      {query.data && <Pager page={page} totalPages={query.data.pagination.totalPages} onChange={setPage} />}
    </div>
  )
}

export function AdminReturnsPage() {
  const { searchTerm } = useAdminOutletContext()
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('')
  const query = useGetAdminReturnsQuery({ page, q: searchTerm || undefined, status: status || undefined })
  const [updateReturn, updateState] = useUpdateAdminReturnMutation()
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function setReturnStatus(id: string, nextStatus: string) {
    setError('')
    try {
      await updateReturn({ id, status: nextStatus, admin_note: notes[id] ?? '' }).unwrap()
      setNotice(nextStatus === 'refunded' ? 'Return marked refunded. Process the refund outside ONYX.' : `Return marked ${nextStatus}.`)
    } catch (reason) {
      setError(messageFromError(reason, 'Return request could not be updated.'))
    }
  }

  return (
    <div className="admin-page">
      <PageHeading eyebrow="ONYX / AFTERCARE" title="RETURNS" description="Review customer requests and record each return decision." />
      {error && <ErrorState>{error}</ErrorState>}{notice && <p className="admin-page-state" role="status">{notice}</p>}
      <div className="admin-toolbar"><label>STATUS<select onChange={(event) => { setStatus(event.target.value); setPage(1) }} value={status}>
        <option value="">All requests</option>{['requested', 'approved', 'rejected', 'shipped', 'received', 'refunded', 'exchanged'].map((item) => <option key={item}>{item}</option>)}
      </select></label></div>
      {query.isLoading ? <LoadingState /> : query.isError ? <ErrorState>Return requests could not be loaded.</ErrorState> : query.data?.data.length ? (
        <div className="admin-return-list">{query.data.data.map((item) => <article className="admin-return-card" key={item.id}>
          <div className="admin-return-heading"><div><p className="eyebrow">{item.request_type.toUpperCase()} · ORDER #{item.order_id.slice(0, 8).toUpperCase()}</p><h3>{item.order_items?.title ?? 'Order item'}</h3></div><strong>{item.status.toUpperCase()}</strong></div>
          <p>{item.customer_email ?? 'Customer'} · {item.order_items?.size} / {item.order_items?.color} · Qty {item.quantity}</p>
          <p>{item.reason}</p>
          {item.customer_tracking_number && <p>RETURN TRACKING: {item.customer_tracking_number}</p>}
          <label>Customer note<textarea maxLength={2000} onChange={(event) => setNotes({ ...notes, [item.id]: event.target.value })} value={notes[item.id] ?? item.admin_note ?? ''} /></label>
          <div className="admin-button-row">
            {item.status === 'requested' && <>
              <button disabled={updateState.isLoading} onClick={() => void setReturnStatus(item.id, 'approved')} type="button">APPROVE</button>
              <button disabled={updateState.isLoading} onClick={() => void setReturnStatus(item.id, 'rejected')} type="button">REJECT</button>
            </>}
            {item.status === 'shipped' && <button disabled={updateState.isLoading} onClick={() => void setReturnStatus(item.id, 'received')} type="button">MARK RECEIVED & RESTOCK</button>}
            {item.status === 'received' && <>
              <button disabled={updateState.isLoading} onClick={() => void setReturnStatus(item.id, 'refunded')} type="button">RECORD MANUAL REFUND</button>
              <button disabled={updateState.isLoading} onClick={() => void setReturnStatus(item.id, 'exchanged')} type="button">MARK EXCHANGED</button>
            </>}
          </div>
          {item.status === 'received' && <p className="admin-manual-note">Refund processing is outside ONYX while Stripe is disconnected.</p>}
        </article>)}</div>
      ) : <EmptyState>No return requests match this filter.</EmptyState>}
      {query.data && <Pager page={page} totalPages={query.data.pagination.totalPages} onChange={setPage} />}
    </div>
  )
}

export function AdminCustomersPage() {
  const { searchTerm } = useAdminOutletContext()
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState('')
  const query = useGetAdminCustomersQuery({ page, q: searchTerm || undefined })
  const detail = useGetAdminCustomerQuery(selected, { skip: !selected })
  const [setBlocked, blockState] = useSetAdminCustomerBlockedMutation()
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  return (
    <div className="admin-page">
      <PageHeading eyebrow="ONYX / PEOPLE" title="CUSTOMERS" description="Review account activity, order history, and access status." />
      {error && <ErrorState>{error}</ErrorState>}{notice && <p className="admin-page-state" role="status">{notice}</p>}
      {query.isLoading ? <LoadingState /> : query.isError ? <ErrorState>Customers could not be loaded.</ErrorState> : query.data?.data.length ? (
        <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>CUSTOMER</th><th>ORDERS</th><th>TOTAL SPENT</th><th>ACCESS</th><th>ACTION</th></tr></thead><tbody>
          {query.data.data.map((customer) => <tr key={customer.id}>
            <td><button className="admin-table-link" onClick={() => setSelected(selected === customer.id ? '' : customer.id)} type="button">{customer.name || customer.email || customer.id}</button><small>{customer.email}</small></td>
            <td>{customer.order_count}</td><td>{money(customer.total_spent)}</td><td>{customer.is_blocked ? 'BLOCKED' : 'ACTIVE'}</td>
            <td><button className="admin-text-button" disabled={blockState.isLoading} onClick={async () => {
              setError('')
              try { await setBlocked({ id: customer.id, blocked: !customer.is_blocked }).unwrap(); setNotice(customer.is_blocked ? 'Customer unblocked.' : 'Customer blocked.') }
              catch (reason) { setError(messageFromError(reason, 'Customer access could not be changed.')) }
            }} type="button">{customer.is_blocked ? 'UNBLOCK' : 'BLOCK'}</button></td>
          </tr>)}
        </tbody></table></div>
      ) : <EmptyState>No customers match this search.</EmptyState>}
      {query.data && <Pager page={page} totalPages={query.data.pagination.totalPages} onChange={setPage} />}
      {selected && <section className="admin-panel-card admin-customer-detail">
        <div className="admin-card-heading"><div><p className="eyebrow">CUSTOMER HISTORY</p><h3>{detail.data?.data.name || detail.data?.data.email || 'CUSTOMER'}</h3></div><button onClick={() => setSelected('')} type="button">CLOSE</button></div>
        {detail.isLoading ? <LoadingState /> : detail.isError ? <ErrorState>Customer history could not be loaded.</ErrorState> : detail.data?.data.orders.length ? (
          <div className="admin-simple-list">{detail.data.data.orders.map((order) => <div key={order.id}><span>#{order.id.slice(0, 8).toUpperCase()} · {order.status}</span><strong>{money(order.total)}</strong></div>)}</div>
        ) : <EmptyState>This customer has no orders.</EmptyState>}
      </section>}
    </div>
  )
}

function ReviewCard({ review, onError, onNotice }: { review: AdminReview; onError: (value: string) => void; onNotice: (value: string) => void }) {
  const [reply, setReply] = useState(review.admin_reply ?? '')
  const [update, state] = useUpdateAdminReviewMutation()
  async function save(patch: { status?: AdminReview['status']; admin_reply?: string }) {
    onError('')
    try { await update({ id: review.id, ...patch }).unwrap(); onNotice('Review updated.') }
    catch (reason) { onError(messageFromError(reason, 'Review could not be updated.')) }
  }
  return (
    <article className="admin-review-card">
      <div className="admin-return-heading"><div><p className="eyebrow">{review.product_title ?? 'PRODUCT'} · {review.rating}/5</p><h3>{review.customer_name ?? 'CUSTOMER'}</h3></div><strong>{review.status.toUpperCase()}</strong></div>
      <p>{review.comment || 'No written comment.'}</p>
      <label>Reply<textarea maxLength={2000} onChange={(event) => setReply(event.target.value)} value={reply} /></label>
      <div className="admin-button-row">
        <button disabled={state.isLoading} onClick={() => void save({ status: 'approved' })} type="button">APPROVE</button>
        <button disabled={state.isLoading} onClick={() => void save({ status: 'hidden' })} type="button">HIDE</button>
        <button disabled={state.isLoading} onClick={() => void save({ admin_reply: reply })} type="button">SAVE REPLY</button>
      </div>
    </article>
  )
}

export function AdminReviewsPage() {
  const { searchTerm } = useAdminOutletContext()
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('')
  const query = useGetAdminReviewsQuery({ page, q: searchTerm || undefined, status: status || undefined })
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  return (
    <div className="admin-page">
      <PageHeading eyebrow="ONYX / COMMUNITY" title="REVIEWS" description="Moderate product reviews and reply to customers." />
      {error && <ErrorState>{error}</ErrorState>}{notice && <p className="admin-page-state" role="status">{notice}</p>}
      <div className="admin-toolbar"><label>STATUS<select onChange={(event) => { setStatus(event.target.value); setPage(1) }} value={status}><option value="">All reviews</option>{['pending', 'approved', 'hidden'].map((item) => <option key={item}>{item}</option>)}</select></label></div>
      {query.isLoading ? <LoadingState /> : query.isError ? <ErrorState>Reviews could not be loaded.</ErrorState> : query.data?.data.length ? (
        <div className="admin-review-list">{query.data.data.map((review) => <ReviewCard key={review.id} onError={setError} onNotice={setNotice} review={review} />)}</div>
      ) : <EmptyState>No reviews match this filter.</EmptyState>}
      {query.data && <Pager page={page} totalPages={query.data.pagination.totalPages} onChange={setPage} />}
    </div>
  )
}

const emptyDiscount: AdminDiscountInput = {
  code: '',
  discount_type: 'percent',
  amount: 10,
  minimum_spend: 0,
  usage_limit: null,
  expires_at: null,
  active: true,
}

export function AdminDiscountsPage() {
  const query = useGetAdminDiscountsQuery()
  const [saveDiscount, saveState] = useSaveAdminDiscountMutation()
  const [deleteDiscount] = useDeleteAdminDiscountMutation()
  const [editing, setEditing] = useState<AdminDiscount | null>(null)
  const [form, setForm] = useState<AdminDiscountInput>(emptyDiscount)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    try {
      await saveDiscount({ ...(editing ? { id: editing.id } : {}), ...form }).unwrap()
      setNotice(editing ? 'Discount updated.' : 'Discount created.')
      setEditing(null)
      setForm(emptyDiscount)
    } catch (reason) {
      setError(messageFromError(reason, 'Discount could not be saved.'))
    }
  }
  function edit(discount: AdminDiscount) {
    setEditing(discount)
    setForm({
      code: discount.code,
      discount_type: discount.discount_type,
      amount: discount.amount,
      minimum_spend: discount.minimum_spend,
      usage_limit: discount.usage_limit,
      expires_at: discount.expires_at,
      active: discount.active,
    })
  }
  return (
    <div className="admin-page">
      <PageHeading eyebrow="ONYX / PROMOTIONS" title="DISCOUNTS" description="Manage percent, fixed-amount, and free-shipping offers." />
      {error && <ErrorState>{error}</ErrorState>}{notice && <p className="admin-page-state" role="status">{notice}</p>}
      <form className="admin-editor" onSubmit={(event) => void submit(event)}>
        <h3>{editing ? 'EDIT DISCOUNT' : 'CREATE DISCOUNT'}</h3>
        <div className="admin-form-grid">
          <label>Code<input maxLength={40} onChange={(event) => setForm({ ...form, code: event.target.value.toUpperCase() })} required value={form.code} /></label>
          <label>Type<select onChange={(event) => setForm({ ...form, discount_type: event.target.value as AdminDiscountInput['discount_type'] })} value={form.discount_type}><option value="percent">Percent</option><option value="fixed">Fixed amount</option><option value="free_shipping">Free shipping</option></select></label>
          <label>Amount<input disabled={form.discount_type === 'free_shipping'} min="0" onChange={(event) => setForm({ ...form, amount: Number(event.target.value) })} required={form.discount_type !== 'free_shipping'} type="number" value={form.amount} /></label>
          <label>Minimum spend<input min="0" onChange={(event) => setForm({ ...form, minimum_spend: Number(event.target.value) })} type="number" value={form.minimum_spend} /></label>
          <label>Usage limit<input min="1" onChange={(event) => setForm({ ...form, usage_limit: event.target.value ? Number(event.target.value) : null })} type="number" value={form.usage_limit ?? ''} /></label>
          <label>Expiry<input onChange={(event) => setForm({ ...form, expires_at: event.target.value ? new Date(event.target.value).toISOString() : null })} type="datetime-local" value={form.expires_at ? form.expires_at.slice(0, 16) : ''} /></label>
        </div>
        <label className="admin-check"><input checked={form.active} onChange={(event) => setForm({ ...form, active: event.target.checked })} type="checkbox" /> ACTIVE</label>
        <div className="admin-button-row"><button className="pill-button pill-button--dark" disabled={saveState.isLoading}>{editing ? 'SAVE DISCOUNT' : 'CREATE CODE'}</button>{editing && <button className="pill-button pill-button--outline" onClick={() => { setEditing(null); setForm(emptyDiscount) }} type="button">CANCEL</button>}</div>
      </form>
      {query.isLoading ? <LoadingState /> : query.isError ? <ErrorState>Discount codes could not be loaded.</ErrorState> : query.data?.data.length ? (
        <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>CODE</th><th>TYPE</th><th>VALUE</th><th>USAGE</th><th>EXPIRES</th><th>ACTIONS</th></tr></thead><tbody>
          {query.data.data.map((discount) => <tr key={discount.id}><td>{discount.code} {!discount.active && '· INACTIVE'}</td><td>{discount.discount_type}</td><td>{discount.discount_type === 'percent' ? `${discount.amount}%` : discount.discount_type === 'fixed' ? money(discount.amount) : 'FREE SHIPPING'}</td><td>{discount.used_count}{discount.usage_limit === null ? '' : ` / ${discount.usage_limit}`}</td><td>{discount.expires_at ? new Date(discount.expires_at).toLocaleDateString() : '—'}</td><td><div className="admin-row-actions"><button onClick={() => edit(discount)} type="button">EDIT</button><button onClick={async () => { if (!window.confirm(`Delete discount ${discount.code}?`)) return; try { await deleteDiscount(discount.id).unwrap(); setNotice('Discount deleted.') } catch (reason) { setError(messageFromError(reason, 'Discount could not be deleted.')) } }} type="button">DELETE</button></div></td></tr>)}
        </tbody></table></div>
      ) : <EmptyState>No discount codes created.</EmptyState>}
    </div>
  )
}

function downloadCsv(csv: string, filename: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}

export function AdminNewsletterPage() {
  const [page, setPage] = useState(1)
  const query = useGetAdminNewsletterQuery(page)
  const [exportCsv, exportState] = useLazyExportAdminNewsletterQuery()
  const [error, setError] = useState('')
  async function exportSubscribers() {
    setError('')
    try { downloadCsv(await exportCsv().unwrap(), 'onyx-newsletter-subscribers.csv') }
    catch (reason) { setError(messageFromError(reason, 'Subscriber export failed.')) }
  }
  return (
    <div className="admin-page">
      <PageHeading eyebrow="ONYX / COMMUNITY" title="NEWSLETTER" description="View newsletter subscribers and export a CSV for your email platform." />
      {error && <ErrorState>{error}</ErrorState>}
      <button className="pill-button pill-button--dark" disabled={exportState.isLoading} onClick={() => void exportSubscribers()} type="button">{exportState.isLoading ? 'EXPORTING…' : 'EXPORT SUBSCRIBERS CSV'}</button>
      {query.isLoading ? <LoadingState /> : query.isError ? <ErrorState>Subscribers could not be loaded.</ErrorState> : query.data?.data.length ? (
        <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>EMAIL</th><th>SUBSCRIBED</th></tr></thead><tbody>{query.data.data.map((item) => <tr key={item.id}><td>{item.email}</td><td>{new Date(item.created_at).toLocaleDateString()}</td></tr>)}</tbody></table></div>
      ) : <EmptyState>No newsletter subscribers yet.</EmptyState>}
      {query.data && <Pager page={page} totalPages={query.data.pagination.totalPages} onChange={setPage} />}
    </div>
  )
}

const emptyContent: Record<string, string> = {
  hero_title: '',
  hero_tagline: '',
  hero_action: '',
  split_banner_title: '',
  promo_headline: '',
  promo_action: '',
}

export function AdminContentPage() {
  const query = useGetAdminHomepageContentQuery()
  const [update, state] = useUpdateAdminHomepageContentMutation()
  const [form, setForm] = useState(emptyContent)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  useEffect(() => {
    if (query.data?.data) {
      setForm(Object.fromEntries(Object.keys(emptyContent).map((key) => [key, query.data?.data[key] ?? ''])))
    }
  }, [query.data])
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    try { await update(form).unwrap(); setNotice('Homepage content saved.') }
    catch (reason) { setError(messageFromError(reason, 'Homepage content could not be saved.')) }
  }
  return (
    <div className="admin-page">
      <PageHeading eyebrow="ONYX / STOREFRONT" title="HOMEPAGE CONTENT" description="Edit hero text, the split collection title, and promotional banner without changing code." />
      {error && <ErrorState>{error}</ErrorState>}{notice && <p className="admin-page-state" role="status">{notice}</p>}
      <p className="admin-page-state">Use the | character in the hero title or tagline to place the second line.</p>
      {query.isLoading ? <LoadingState /> : query.isError ? <ErrorState>Homepage content could not be loaded.</ErrorState> : (
        <form className="admin-editor" onSubmit={(event) => void submit(event)}>
          <label className="admin-field">Hero title<input maxLength={100} onChange={(event) => setForm({ ...form, hero_title: event.target.value })} value={form.hero_title} /></label>
          <label className="admin-field">Hero tagline<input maxLength={200} onChange={(event) => setForm({ ...form, hero_tagline: event.target.value })} value={form.hero_tagline} /></label>
          <label className="admin-field">Hero button<input maxLength={40} onChange={(event) => setForm({ ...form, hero_action: event.target.value })} value={form.hero_action} /></label>
          <label className="admin-field">Split banner title<input maxLength={100} onChange={(event) => setForm({ ...form, split_banner_title: event.target.value })} value={form.split_banner_title} /></label>
          <label className="admin-field">Promotional banner title<input maxLength={140} onChange={(event) => setForm({ ...form, promo_headline: event.target.value })} value={form.promo_headline} /></label>
          <label className="admin-field">Promotional button<input maxLength={40} onChange={(event) => setForm({ ...form, promo_action: event.target.value })} value={form.promo_action} /></label>
          <button className="pill-button pill-button--dark" disabled={state.isLoading}>{state.isLoading ? 'SAVING…' : 'SAVE HOMEPAGE CONTENT'}</button>
        </form>
      )}
    </div>
  )
}

export function AdminReportsPage() {
  const today = new Date()
  const [to, setTo] = useState(today.toISOString().slice(0, 10))
  const [from, setFrom] = useState(new Date(today.getTime() - 29 * 86400000).toISOString().slice(0, 10))
  const query = useGetAdminReportsQuery({ from, to })
  const [exportCsv, exportState] = useLazyExportAdminReportsQuery()
  const [error, setError] = useState('')
  const data = query.data?.data
  async function exportReport() {
    setError('')
    try { downloadCsv(await exportCsv({ from, to }).unwrap(), `onyx-report-${from}-${to}.csv`) }
    catch (reason) { setError(messageFromError(reason, 'Report export failed.')) }
  }
  return (
    <div className="admin-page">
      <PageHeading eyebrow="ONYX / ANALYTICS" title="REPORTS" description="Review revenue and order performance for a selected period." />
      {error && <ErrorState>{error}</ErrorState>}
      <div className="admin-toolbar"><label>FROM<input max={to} onChange={(event) => setFrom(event.target.value)} type="date" value={from} /></label><label>TO<input min={from} onChange={(event) => setTo(event.target.value)} type="date" value={to} /></label><button className="pill-button pill-button--outline" disabled={exportState.isLoading} onClick={() => void exportReport()} type="button">{exportState.isLoading ? 'EXPORTING…' : 'EXPORT CSV'}</button></div>
      {query.isLoading ? <LoadingState /> : query.isError || !data ? <ErrorState>Report could not be loaded.</ErrorState> : <>
        <div className="admin-kpi-grid admin-kpi-grid--reports"><article><span>REVENUE</span><strong>{money(data.revenue)}</strong></article><article><span>GROSS PRODUCT PROFIT</span><strong>{data.grossProductProfit.value == null ? 'ADD COSTS' : money(data.grossProductProfit.value)}</strong><small>{data.grossProductProfit.missingCostItems ? `${data.grossProductProfit.missingCostItems} units missing cost; known profit ${money(data.grossProductProfit.knownValue)}.` : 'Before fees and tax.'}</small></article><article><span>ORDERS</span><strong>{data.orders}</strong></article><article><span>AVERAGE ORDER</span><strong>{money(data.averageOrderValue)}</strong></article><article><span>NEW CUSTOMERS</span><strong>{data.newCustomers}</strong></article></div>
        <section className="admin-panel-card"><div className="admin-card-heading"><div><p className="eyebrow">PRODUCT PERFORMANCE</p><h3>TOP PRODUCTS</h3></div></div>{data.topProducts.length ? <div className="admin-simple-list">{data.topProducts.map((product) => <div key={product.title}><span>{product.title}</span><strong>{product.quantity} · {money(product.revenue)}</strong></div>)}</div> : <EmptyState>No sales in this date range.</EmptyState>}</section>
      </>}
    </div>
  )
}

export function AdminProfilePage() {
  const profile = useGetCustomerProfileQuery()
  const [updateProfile, updateState] = useUpdateCustomerProfileMutation()
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  useEffect(() => {
    if (profile.data?.data.name) setName(profile.data.data.name)
  }, [profile.data])
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    try {
      const result = await updateProfile({ name: name.trim() }).unwrap()
      updateStoredUserName(result.data.name ?? '')
      setNotice('Profile name saved.')
    } catch (reason) {
      setError(messageFromError(reason, 'Profile name could not be saved.'))
    }
  }
  return (
    <div className="admin-page">
      <PageHeading eyebrow="ONYX / SETTINGS" title="ADMIN PROFILE" description="Update the administrator’s name, email, and password." />
      {error && <ErrorState>{error}</ErrorState>}{notice && <p className="admin-page-state" role="status">{notice}</p>}
      {profile.isLoading ? <LoadingState /> : profile.isError ? <ErrorState>Admin profile could not be loaded.</ErrorState> : (
        <form className="admin-inline-form" onSubmit={(event) => void submit(event)}>
          <label>Name<input maxLength={120} onChange={(event) => setName(event.target.value)} required value={name} /></label>
          <button className="pill-button pill-button--dark" disabled={updateState.isLoading}>{updateState.isLoading ? 'SAVING…' : 'SAVE NAME'}</button>
        </form>
      )}
      <AccountSecurity />
    </div>
  )
}
