import { getSession } from "next-auth/react";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000/api/v1';

export async function fetchWithAuth(url: string, options: RequestInit & { token?: string } = {}) {
  // Try to get token from options first, then from session
  let accessToken = options.token;
  
  if (!accessToken) {
    const session = await getSession();
    accessToken = session?.accessToken as string;
  }
  
  if (!accessToken) {
    throw new Error('No access token available');
  }

  // Remove token from options before passing to fetch
  const { token, ...fetchOptions } = options;

  // Ensure the URL starts with / and prepend the base URL
  const fullUrl = url.startsWith('http') ? url : `${API_BASE_URL}${url}`;
  
  console.log('Fetching from:', fullUrl); // Debug log
  
  const response = await fetch(fullUrl, {
    ...fetchOptions,
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${accessToken}`,
      ...fetchOptions.headers,
    },
  });

  if (!response.ok) {
    throw new Error(`API request failed: ${response.statusText}`);
  }

  return response.json();
}

export { API_BASE_URL };