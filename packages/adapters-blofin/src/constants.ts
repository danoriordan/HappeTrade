export const BLOFIN_ENDPOINTS = {
  demo: {
    rest: 'https://demo-api.blofin.com',
    ws: 'wss://demo-ws.blofin.com/ws'
  },
  prod: {
    rest: 'https://api.blofin.com',
    ws: 'wss://ws.blofin.com/ws'
  }
};

export const BLOFIN_API_VERSION = '/api/v1';

export const BLOFIN_REST_ENDPOINTS = {
  // Account (Private)
  balance: '/account/balance',
  positions: '/account/positions',
  
  // Trading (Private)
  placeOrder: '/trade/order',
  cancelOrder: '/trade/cancel-order',
  cancelAllOrders: '/trade/cancel-all-orders',
  batchOrders: '/trade/batch-orders',
  
  // Market Data (Public)
  ticker: '/market/ticker',
  orderbook: '/market/orderbook',
  trades: '/market/trades',
  klines: '/market/klines',
  fundingRate: '/market/funding-rate',
  symbols: '/market/symbols',
  
  // Public endpoints (corrected URLs)
  instruments: '/market/instruments',
  
  // Orders (Private)
  openOrders: '/orders/open',
  orderHistory: '/orders/history',
  orderDetail: '/orders/detail',
  
  // Trades (Private)
  tradeHistory: '/trades/history'
};

// Define which endpoints are public (don't require authentication)
export const BLOFIN_PUBLIC_ENDPOINTS = [
  '/market/instruments',
  '/market/ticker',
  '/market/tickers',
  '/market/orderbook',
  '/market/trades',
  '/market/klines',
  '/market/funding-rate',
  '/market/symbols'
];

export const BLOFIN_WS_CHANNELS = {
  ticker: 'ticker',
  orderbook: 'orderbook',
  trades: 'trades',
  kline: 'kline',
  account: 'account',
  orders: 'orders',
  positions: 'positions'
};

export const BLOFIN_RATE_LIMITS = {
  placeOrder: 60, // per minute
  cancelOrder: 60,
  publicData: 120,
  accountData: 60
};

export const BLOFIN_ORDER_TYPES = {
  LIMIT: 'limit',
  MARKET: 'market',
  STOP: 'stop',
  STOP_LIMIT: 'stop_limit',
  TAKE_PROFIT: 'take_profit',
  TAKE_PROFIT_LIMIT: 'take_profit_limit'
} as const;

export const BLOFIN_TIME_IN_FORCE = {
  GTC: 'GTC', // Good Till Cancel
  IOC: 'IOC', // Immediate or Cancel
  FOK: 'FOK', // Fill or Kill
  POST_ONLY: 'POST_ONLY' // Maker only
} as const;

export const BLOFIN_POSITION_SIDE = {
  LONG: 'long',
  SHORT: 'short'
} as const;

export const BLOFIN_MARGIN_MODE = {
  ISOLATED: 'isolated',
  CROSS: 'cross'
} as const;

export const BLOFIN_ERRORS = {
  INVALID_API_KEY: '50000',
  INVALID_SIGNATURE: '50001',
  RATE_LIMIT: '50002',
  INSUFFICIENT_BALANCE: '51000',
  ORDER_NOT_FOUND: '51001',
  INVALID_SYMBOL: '51002',
  INVALID_QUANTITY: '51003',
  INVALID_PRICE: '51004',
  POSITION_NOT_FOUND: '51005',
  SYSTEM_ERROR: '99999'
} as const;

export const BLOFIN_DEFAULT_SETTINGS = {
  recvWindow: 5000,
  maxRetries: 3,
  retryDelay: 1000,
  requestTimeout: 10000,
  wsReconnectDelay: 5000,
  wsPingInterval: 30000,
  maxOrdersPerBatch: 10
};