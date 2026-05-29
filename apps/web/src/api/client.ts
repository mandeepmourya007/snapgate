import axios from 'axios'

export const apiClient = axios.create({
  baseURL: '/api/v1',
  headers: { 'X-Request-Id': () => Math.random().toString(36).slice(2) },
})
