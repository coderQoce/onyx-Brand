import { supabase } from './config/supabase.js'
import { env } from './config/env.js'

const categoryRows = [
  { name: 'T-shirts', group: 'tops' }, { name: 'Hoodies', group: 'tops' },
  { name: 'Zip hoodies', group: 'tops' }, { name: 'Sweatshirts', group: 'tops' },
  { name: 'Bombers', group: 'tops' }, { name: 'Windbreakers', group: 'tops' },
  { name: 'Anoraks', group: 'tops' }, { name: 'Joggers', group: 'bottoms' },
  { name: 'Shorts', group: 'bottoms' }, { name: 'Underwear', group: 'bottoms' },
  { name: 'Socks', group: 'bottoms' }, { name: 'Caps', group: 'bottoms' },
]
const image = (name) => `${env.FRONTEND_URL}/images/${name}.jpg`
const productRows = [
  ['Heavyweight Hoodie', 88, 0, 18, 'Hoodies', ['Charcoal'], true, ['product1','product2','product3']],
  ['Everyday Box Tee', 42, 10, 24, 'T-shirts', ['Washed black'], true, ['product2','product3','product4']],
  ['Relaxed Fit Joggers', 76, 0, 14, 'Joggers', ['Grey'], true, ['product3','product4','product5']],
  ['Washed Utility Shorts', 58, 0, 21, 'Shorts', ['Graphite'], true, ['product4','product5','product1']],
  ['Core Crew Sweatshirt', 72, 0, 16, 'Sweatshirts', ['Stone'], true, ['product5','product1','product2']],
  ['Lightweight Shell', 112, 15, 9, 'Windbreakers', ['Black'], true, ['product1','product3','product5']],
  ['Everyday Bomber', 138, 0, 7, 'Bombers', ['Washed black'], false, ['product2','product4','product1']],
  ['Structured Cotton Cap', 36, 0, 32, 'Caps', ['Black'], false, ['product3','product5','product2']],
]

const { data: categories, error: categoryError } = await supabase.from('categories').upsert(categoryRows, { onConflict: 'name' }).select()
if (categoryError) throw categoryError
const categoryIds = new Map(categories.map((category) => [category.name, category.id]))
for (const [title, price, discount, stock, category, colors, bestseller, images] of productRows) {
  const row = {
    title, price, discount, stock, category_id: categoryIds.get(category), colors,
    sizes: ['S', 'M', 'L', 'XL'],
    description: 'Functional everyday clothing, designed for movement and made for repeat wear.',
    image_urls: images.map(image), is_bestseller: bestseller,
  }
  const { data: existing, error: findError } = await supabase.from('products').select('id').eq('title', title).maybeSingle()
  if (findError) throw findError
  const { error } = existing
    ? await supabase.from('products').update(row).eq('id', existing.id)
    : await supabase.from('products').insert(row)
  if (error) throw error
}

if (env.SEED_ADMIN_EMAIL && env.SEED_ADMIN_PASSWORD) {
  const { data: listed, error: listError } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 })
  if (listError) throw listError
  let user = listed.users.find((entry) => entry.email?.toLowerCase() === env.SEED_ADMIN_EMAIL.toLowerCase())
  if (!user) {
    const { data, error } = await supabase.auth.admin.createUser({ email: env.SEED_ADMIN_EMAIL, password: env.SEED_ADMIN_PASSWORD, email_confirm: true, user_metadata: { name: env.SEED_ADMIN_NAME || 'ONYX Admin' } })
    if (error) throw error
    user = data.user
  }
  const { error } = await supabase.from('profiles').upsert({ id: user.id, name: env.SEED_ADMIN_NAME || 'ONYX Admin', is_admin: true })
  if (error) throw error
  const { error: staffError } = await supabase.from('staff_members').upsert({
    user_id: user.id,
    email: env.SEED_ADMIN_EMAIL.toLowerCase(),
    role: 'owner',
    status: 'active',
  }, { onConflict: 'user_id' })
  if (staffError) throw staffError
  console.log(`Admin user seeded: ${env.SEED_ADMIN_EMAIL}`)
} else {
  console.log('Sample catalog seeded. Add SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD to create the admin user.')
}
