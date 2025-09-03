import nlp from 'compromise';
import { logger } from '@happetrade/shared-utils';

export interface NewsEntities {
  symbols: string[];
  exchanges: string[];
  people: string[];
  events: string[];
  organizations: string[];
}

// Common crypto symbols and their variations
const CRYPTO_SYMBOLS = {
  'BTC': ['bitcoin', 'btc'],
  'ETH': ['ethereum', 'ether', 'eth'],
  'BNB': ['binance coin', 'bnb'],
  'SOL': ['solana', 'sol'],
  'ADA': ['cardano', 'ada'],
  'AVAX': ['avalanche', 'avax'],
  'DOT': ['polkadot', 'dot'],
  'MATIC': ['polygon', 'matic'],
  'LINK': ['chainlink', 'link'],
  'UNI': ['uniswap', 'uni'],
  'ATOM': ['cosmos', 'atom'],
  'FTM': ['fantom', 'ftm'],
  'NEAR': ['near protocol', 'near'],
  'ALGO': ['algorand', 'algo'],
  'VET': ['vechain', 'vet'],
  'JUP': ['jupiter', 'jup'],
  'XRP': ['ripple', 'xrp'],
  'DOGE': ['dogecoin', 'doge'],
  'SHIB': ['shiba inu', 'shib'],
  'USDT': ['tether', 'usdt'],
  'USDC': ['usd coin', 'usdc']
};

// Common exchanges
const EXCHANGES = [
  'binance', 'coinbase', 'kraken', 'bitfinex', 'huobi', 'okx', 'kucoin',
  'bybit', 'gate.io', 'bitget', 'mexc', 'crypto.com', 'gemini', 'bitstamp',
  'blofin', 'deribit', 'bitmex', 'ftx', 'celsius', 'blockfi'
];

// Event types
const EVENT_KEYWORDS = {
  'hack': ['hack', 'hacked', 'exploit', 'exploited', 'breach', 'stolen'],
  'listing': ['listing', 'listed', 'launch', 'launching', 'debut'],
  'partnership': ['partnership', 'partners', 'collaboration', 'integrate', 'integration'],
  'regulation': ['regulation', 'regulatory', 'sec', 'cftc', 'lawsuit', 'legal', 'compliance'],
  'upgrade': ['upgrade', 'update', 'mainnet', 'testnet', 'fork', 'halving'],
  'acquisition': ['acquire', 'acquisition', 'merger', 'buyout', 'purchase'],
  'funding': ['funding', 'investment', 'raised', 'valuation', 'series'],
  'liquidation': ['liquidation', 'liquidated', 'margin call', 'forced closure']
};

// Notable people in crypto
const CRYPTO_PEOPLE = [
  'satoshi nakamoto', 'vitalik buterin', 'changpeng zhao', 'cz', 'sam bankman-fried',
  'sbf', 'brian armstrong', 'michael saylor', 'elon musk', 'jack dorsey',
  'cathie wood', 'gary gensler', 'jerome powell', 'do kwon', 'andre cronje'
];

export class EntityExtractor {
  /**
   * Extract all entities from text
   */
  extract(title: string, content?: string): NewsEntities {
    try {
      const fullText = `${title} ${content || ''}`;
      const lowerText = fullText.toLowerCase();
      
      // Extract using NLP
      const doc = nlp(fullText);
      
      const entities: NewsEntities = {
        symbols: this.extractSymbols(lowerText),
        exchanges: this.extractExchanges(lowerText),
        people: this.extractPeople(doc, lowerText),
        events: this.extractEvents(lowerText),
        organizations: this.extractOrganizations(doc)
      };
      
      return entities;
    } catch (error) {
      logger.error('Error extracting entities:', error);
      return {
        symbols: [],
        exchanges: [],
        people: [],
        events: [],
        organizations: []
      };
    }
  }

  /**
   * Extract cryptocurrency symbols
   */
  private extractSymbols(text: string): string[] {
    const found = new Set<string>();
    
    // Check for each known symbol
    for (const [symbol, variations] of Object.entries(CRYPTO_SYMBOLS)) {
      for (const variation of variations) {
        if (text.includes(variation)) {
          found.add(symbol);
          break;
        }
      }
    }
    
    // Also look for ticker symbols in uppercase (e.g., "BTC", "ETH")
    const upperMatches = text.toUpperCase().match(/\b[A-Z]{2,5}\b/g) || [];
    for (const match of upperMatches) {
      if (CRYPTO_SYMBOLS[match]) {
        found.add(match);
      }
    }
    
    // Look for USDT pairs (e.g., "BTCUSDT", "ETHUSDT")
    const pairMatches = text.toUpperCase().match(/\b([A-Z]{2,5})USDT\b/g) || [];
    for (const match of pairMatches) {
      const symbol = match.replace('USDT', '');
      if (CRYPTO_SYMBOLS[symbol]) {
        found.add(symbol);
      }
    }
    
    return Array.from(found);
  }

  /**
   * Extract exchange names
   */
  private extractExchanges(text: string): string[] {
    const found = new Set<string>();
    
    for (const exchange of EXCHANGES) {
      if (text.includes(exchange)) {
        found.add(exchange.charAt(0).toUpperCase() + exchange.slice(1));
      }
    }
    
    return Array.from(found);
  }

  /**
   * Extract people names
   */
  private extractPeople(doc: any, text: string): string[] {
    const found = new Set<string>();
    
    // Use NLP to find person names
    const people = doc.people().out('array');
    people.forEach((person: string) => {
      if (person.length > 2) { // Filter out single letters
        found.add(person);
      }
    });
    
    // Check for known crypto personalities
    for (const person of CRYPTO_PEOPLE) {
      if (text.includes(person)) {
        // Capitalize properly
        const capitalized = person.split(' ')
          .map(word => word.charAt(0).toUpperCase() + word.slice(1))
          .join(' ');
        found.add(capitalized);
      }
    }
    
    return Array.from(found);
  }

  /**
   * Extract event types
   */
  private extractEvents(text: string): string[] {
    const found = new Set<string>();
    
    for (const [eventType, keywords] of Object.entries(EVENT_KEYWORDS)) {
      for (const keyword of keywords) {
        if (text.includes(keyword)) {
          found.add(eventType);
          break;
        }
      }
    }
    
    return Array.from(found);
  }

  /**
   * Extract organization names
   */
  private extractOrganizations(doc: any): string[] {
    const found = new Set<string>();
    
    // Use NLP to find organizations
    const orgs = doc.organizations().out('array');
    orgs.forEach((org: string) => {
      if (org.length > 2 && !org.match(/^(the|a|an)$/i)) {
        found.add(org);
      }
    });
    
    // Common crypto organizations
    const cryptoOrgs = ['SEC', 'CFTC', 'Federal Reserve', 'IMF', 'World Bank', 'EU', 'ECB'];
    const upperText = doc.text().toUpperCase();
    
    for (const org of cryptoOrgs) {
      if (upperText.includes(org.toUpperCase())) {
        found.add(org);
      }
    }
    
    return Array.from(found);
  }

  /**
   * Check if news is relevant to specific symbols
   */
  isRelevantToSymbols(entities: NewsEntities, targetSymbols: string[]): boolean {
    const newsSymbols = new Set(entities.symbols.map(s => s.toUpperCase()));
    return targetSymbols.some(symbol => newsSymbols.has(symbol.toUpperCase()));
  }

  /**
   * Calculate relevance score for a symbol
   */
  calculateRelevance(entities: NewsEntities, symbol: string): number {
    let score = 0;
    
    // Direct symbol mention
    if (entities.symbols.includes(symbol.toUpperCase())) {
      score += 1.0;
    }
    
    // High-impact events
    const highImpactEvents = ['hack', 'liquidation', 'regulation', 'listing'];
    const hasHighImpact = entities.events.some(e => highImpactEvents.includes(e));
    if (hasHighImpact && entities.symbols.includes(symbol.toUpperCase())) {
      score += 0.5;
    }
    
    // Exchange mentions (indirect relevance)
    if (entities.exchanges.length > 0) {
      score += 0.2;
    }
    
    return Math.min(score, 1.0);
  }
}