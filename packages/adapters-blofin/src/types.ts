export interface BlofinConfig {
  apiKey: string;
  secretKey: string;
  passphrase: string;
  environment: 'demo' | 'prod';
  baseUrl?: string;
  wsUrl?: string;
}

export interface BlofinSymbolFilter {
  symbol: string;
  baseCurrency: string;
  quoteCurrency: string;
  minOrderSize: number;
  maxOrderSize: number;
  tickSize: number;
  stepSize: number;
  minNotional: number;
  maxLeverage: number;
  isActive: boolean;
}

export interface BlofinOrder {
  orderId: string;
  clientOrderId: string;
  symbol: string;
  side: 'buy' | 'sell';
  type: 'limit' | 'market' | 'stop' | 'stop_limit';
  price?: number;
  quantity: number;
  filledQuantity: number;
  status: 'new' | 'partially_filled' | 'filled' | 'canceled' | 'rejected';
  timeInForce?: 'GTC' | 'IOC' | 'FOK' | 'POST_ONLY';
  postOnly?: boolean;
  reduceOnly?: boolean;
  closePosition?: boolean;
  stopPrice?: number;
  workingType?: 'mark_price' | 'contract_price';
  createdAt: number;
  updatedAt: number;
}

export interface BlofinPosition {
  symbol: string;
  side: 'long' | 'short';
  quantity: number;
  entryPrice: number;
  markPrice: number;
  liquidationPrice: number;
  unrealizedPnL: number;
  realizedPnL: number;
  marginUsed: number;
  leverage: number;
  marginMode: 'isolated' | 'cross';
}

export interface BlofinBalance {
  currency: string;
  available: number;
  locked: number;
  total: number;
  unrealizedPnL: number;
  marginBalance: number;
  maintMargin: number;
}

export interface BlofinTicker {
  symbol: string;
  lastPrice: number;
  bidPrice: number;
  askPrice: number;
  bidSize: number;
  askSize: number;
  volume24h: number;
  high24h: number;
  low24h: number;
  priceChange24h: number;
  priceChangePercent24h: number;
  fundingRate: number;
  nextFundingTime: number;
  markPrice: number;
  indexPrice: number;
  openInterest: number;
  timestamp: number;
}

export interface BlofinOrderBook {
  symbol: string;
  bids: Array<[price: number, quantity: number]>;
  asks: Array<[price: number, quantity: number]>;
  timestamp: number;
}

export interface BlofinTrade {
  id: string;
  orderId: string;
  symbol: string;
  side: 'buy' | 'sell';
  price: number;
  quantity: number;
  fee: number;
  feeCurrency: string;
  isMaker: boolean;
  timestamp: number;
}

export interface BlofinKline {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  turnover: number;
}

export interface BlofinFundingRate {
  symbol: string;
  fundingRate: number;
  fundingTime: number;
  nextFundingRate: number;
  nextFundingTime: number;
}

export interface BlofinApiResponse<T> {
  code: string;
  msg: string;
  data: T;
}

export interface BlofinWebSocketMessage {
  channel: string;
  event: 'subscribe' | 'unsubscribe' | 'update' | 'error';
  data: any;
  timestamp: number;
}

export interface BlofinOrderRequest {
  symbol: string;
  side: 'buy' | 'sell';
  type: 'limit' | 'market' | 'stop' | 'stop_limit';
  quantity: number;
  price?: number;
  stopPrice?: number;
  clientOrderId: string;
  timeInForce?: 'GTC' | 'IOC' | 'FOK' | 'POST_ONLY';
  postOnly?: boolean;
  reduceOnly?: boolean;
  closePosition?: boolean;
  workingType?: 'mark_price' | 'contract_price';
}