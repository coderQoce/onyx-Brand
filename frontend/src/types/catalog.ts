export type CategoryGroup = 'tops' | 'bottoms'

export interface Category {
  id: string
  name: string
  group: CategoryGroup
  created_at?: string
}

export interface Product {
  id: string
  title: string
  price: number | string
  cost?: number | string | null
  discount: number | string
  stock: number
  category_id: string
  colors: unknown[]
  sizes: string[]
  description: string
  image_urls: string[]
  is_bestseller: boolean
  created_at?: string
}

export interface PageMetadata {
  page: number
  limit: number
  total: number
  totalPages: number
}

export interface ProductPage {
  data: Product[]
  pagination: PageMetadata
}
