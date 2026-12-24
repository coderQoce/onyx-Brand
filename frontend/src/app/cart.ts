import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { Product } from '../types/catalog'

export interface CartItem { product: Product; quantity: number; size: string; color: string }
interface CartState { items: CartItem[]; wishlist: Product[]; notification?: { title: string; at: number } | null }
const saved = (() => { try { return JSON.parse(localStorage.getItem('onyx-cart') || '{}') } catch { return {} } })()
const initialState: CartState = { items: Array.isArray(saved.items) ? saved.items : [], wishlist: Array.isArray(saved.wishlist) ? saved.wishlist : [] }
const slice = createSlice({
  name: 'cart', initialState,
  reducers: {
    addToCart(state, action: PayloadAction<CartItem>) { const item = state.items.find((entry) => entry.product.id === action.payload.product.id && entry.size === action.payload.size && entry.color === action.payload.color); if (item) item.quantity = Math.min(20, item.quantity + action.payload.quantity); else state.items.push(action.payload); state.notification = { title: action.payload.product.title, at: Date.now() }; localStorage.setItem('onyx-cart', JSON.stringify(state)) },
    clearCartNotice(state) { state.notification = null; localStorage.setItem('onyx-cart', JSON.stringify({ items: state.items, wishlist: state.wishlist })) },
    setQuantity(state, action: PayloadAction<{ id: string; size: string; color: string; quantity: number }>) { const item = state.items.find((entry) => entry.product.id === action.payload.id && entry.size === action.payload.size && entry.color === action.payload.color); if (item) { if (action.payload.quantity < 1) state.items = state.items.filter((entry) => entry !== item); else item.quantity = Math.min(20, action.payload.quantity) }; localStorage.setItem('onyx-cart', JSON.stringify(state)) },
    removeFromCart(state, action: PayloadAction<{ id: string; size: string; color: string }>) { state.items = state.items.filter((entry) => !(entry.product.id === action.payload.id && entry.size === action.payload.size && entry.color === action.payload.color)); localStorage.setItem('onyx-cart', JSON.stringify(state)) },
    toggleWishlist(state, action: PayloadAction<Product>) { const exists = state.wishlist.some((product) => product.id === action.payload.id); state.wishlist = exists ? state.wishlist.filter((product) => product.id !== action.payload.id) : [...state.wishlist, action.payload]; localStorage.setItem('onyx-cart', JSON.stringify(state)) },
    clearCart(state) { state.items = []; localStorage.setItem('onyx-cart', JSON.stringify(state)) },
    clearWishlist(state) { state.wishlist = []; localStorage.setItem('onyx-cart', JSON.stringify(state)) },
  },
})
export const { addToCart, clearCartNotice, setQuantity, removeFromCart, toggleWishlist, clearCart, clearWishlist } = slice.actions
export const cartReducer = slice.reducer
