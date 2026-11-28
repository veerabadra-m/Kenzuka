import axios from 'axios'

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
  headers: {
    'Content-Type': 'application/json',
  },
})

api.interceptors.request.use((config) => {
  const token = sessionStorage.getItem('kenzukaToken')

  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }

  return config
})

export interface ApiProduct {
  _id: string
  name: string
  description: string
  price: number
  category: string
  images: string[]
  sizes: string[]
  stock: number
  isFeatured: boolean
  isActive: boolean
  showIn3D?: boolean
  showInNewArrivals?: boolean
}

export const getProducts = async (): Promise<ApiProduct[]> => {
  const response = await api.get('/products')
  return response.data.products
}

export default api

export interface WooCommerceProduct {
  id: number
  name: string
  slug: string
  description: string
  short_description: string
  price: string
  regular_price: string
  sale_price: string
  permalink: string
  featured: boolean
  purchasable: boolean
  stock_status: string
  stock_quantity: number | null
  categories: {
    id: number
    name: string
    slug: string
  }[]
  images: {
    id: number
    src: string
    alt: string
  }[]
  attributes: {
    name: string
    options: string[]
  }[]
}

export const getWooCommerceProducts = async (): Promise<WooCommerceProduct[]> => {
  const response = await api.get('/woocommerce/products')
  return response.data.products
}

