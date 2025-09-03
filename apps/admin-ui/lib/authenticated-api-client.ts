"use client"

import { useSession, signOut } from "next-auth/react"

export class AuthenticatedApiClient {
  private baseUrl: string
  private refreshPromise: Promise<any> | null = null

  constructor() {
    this.baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000/api/v1"
  }

  private async getHeaders(session: any): Promise<HeadersInit> {
    const headers: HeadersInit = {
      "Content-Type": "application/json",
    }

    if (session?.accessToken) {
      headers["Authorization"] = `Bearer ${session.accessToken}`
      console.log('Adding Authorization header with token:', session.accessToken.substring(0, 50) + '...')
    } else {
      console.log('No accessToken in session:', session)
    }

    return headers
  }

  private async handleResponse<T>(response: Response, path: string, options: RequestInit, session: any): Promise<T> {
    if (response.status === 401) {
      // Try to refresh the token once
      if (!this.refreshPromise) {
        this.refreshPromise = this.refreshToken(session)
      }
      
      try {
        await this.refreshPromise
        this.refreshPromise = null
        
        // Retry the original request with new token
        const newResponse = await fetch(`${this.baseUrl}${path}`, {
          ...options,
          headers: await this.getHeaders(session),
        })
        
        if (!newResponse.ok) {
          if (newResponse.status === 401) {
            // Refresh failed, sign out
            await signOut({ redirect: true, callbackUrl: '/auth/signin' })
          }
          throw new Error(`API Error: ${newResponse.status} ${newResponse.statusText}`)
        }
        
        return newResponse.json()
      } catch (error) {
        this.refreshPromise = null
        throw error
      }
    }

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      throw new Error(errorData.message || `API Error: ${response.status} ${response.statusText}`)
    }

    return response.json()
  }

  private async refreshToken(session: any): Promise<void> {
    if (!session?.refreshToken) {
      throw new Error('No refresh token available')
    }

    const response = await fetch(`${this.baseUrl}/auth/refresh`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        refreshToken: session.refreshToken,
      }),
    })

    if (!response.ok) {
      throw new Error('Failed to refresh token')
    }

    const data = await response.json()
    // Update the session with new tokens
    // Note: This requires server-side session update in production
    // For now, the new token will be used on next page refresh
  }

  async get<T>(path: string, session: any): Promise<T> {
    const options: RequestInit = {
      method: "GET",
      headers: await this.getHeaders(session),
    }
    
    const response = await fetch(`${this.baseUrl}${path}`, options)
    return this.handleResponse<T>(response, path, options, session)
  }

  async post<T>(path: string, data: any, session: any): Promise<T> {
    const options: RequestInit = {
      method: "POST",
      headers: await this.getHeaders(session),
      body: data ? JSON.stringify(data) : undefined,
    }
    
    const response = await fetch(`${this.baseUrl}${path}`, options)
    return this.handleResponse<T>(response, path, options, session)
  }

  async put<T>(path: string, data: any, session: any): Promise<T> {
    const options: RequestInit = {
      method: "PUT",
      headers: await this.getHeaders(session),
      body: data ? JSON.stringify(data) : undefined,
    }
    
    const response = await fetch(`${this.baseUrl}${path}`, options)
    return this.handleResponse<T>(response, path, options, session)
  }

  async patch<T>(path: string, data: any, session: any): Promise<T> {
    const options: RequestInit = {
      method: "PATCH",
      headers: await this.getHeaders(session),
      body: data ? JSON.stringify(data) : undefined,
    }
    
    const response = await fetch(`${this.baseUrl}${path}`, options)
    return this.handleResponse<T>(response, path, options, session)
  }

  async delete<T>(path: string, session: any): Promise<T> {
    const options: RequestInit = {
      method: "DELETE",
      headers: await this.getHeaders(session),
    }
    
    const response = await fetch(`${this.baseUrl}${path}`, options)
    return this.handleResponse<T>(response, path, options, session)
  }
}

export const authenticatedApiClient = new AuthenticatedApiClient()

// Hook to get an API client with session
export function useApiClient() {
  const { data: session, status } = useSession()
  
  console.log('useApiClient - Session status:', status)
  console.log('useApiClient - Session data:', session)
  console.log('useApiClient - Has accessToken:', !!session?.accessToken)
  
  return {
    get: <T>(path: string) => authenticatedApiClient.get<T>(path, session),
    post: <T>(path: string, data?: any) => authenticatedApiClient.post<T>(path, data, session),
    put: <T>(path: string, data?: any) => authenticatedApiClient.put<T>(path, data, session),
    patch: <T>(path: string, data?: any) => authenticatedApiClient.patch<T>(path, data, session),
    delete: <T>(path: string) => authenticatedApiClient.delete<T>(path, session),
    isAuthenticated: !!session?.accessToken,
    session,
  }
}