import crypto from 'crypto';
import { logger } from '@happetrade/shared-utils';

export interface DuplicateCheckResult {
  isDuplicate: boolean;
  similarityScore: number;
  originalId?: string;
}

export class DeduplicationService {
  private seenUrls: Set<string> = new Set();
  private titleHashes: Map<string, string> = new Map(); // hash -> newsId
  private contentHashes: Map<string, string> = new Map(); // hash -> newsId
  
  /**
   * Generate hash for text
   */
  private generateHash(text: string): string {
    return crypto.createHash('sha256').update(text.toLowerCase().trim()).digest('hex');
  }
  
  /**
   * Calculate similarity between two strings (Jaccard similarity)
   */
  private calculateSimilarity(text1: string, text2: string): number {
    const words1 = new Set(text1.toLowerCase().split(/\s+/));
    const words2 = new Set(text2.toLowerCase().split(/\s+/));
    
    const intersection = new Set([...words1].filter(x => words2.has(x)));
    const union = new Set([...words1, ...words2]);
    
    return intersection.size / union.size;
  }
  
  /**
   * Normalize text for comparison
   */
  private normalizeText(text: string): string {
    return text
      .toLowerCase()
      .replace(/[^\w\s]/g, ' ') // Remove punctuation
      .replace(/\s+/g, ' ')      // Normalize whitespace
      .trim();
  }
  
  /**
   * Check if a news item is a duplicate
   */
  checkDuplicate(
    id: string,
    url: string,
    title: string,
    content?: string
  ): DuplicateCheckResult {
    // Check URL first (exact match)
    if (this.seenUrls.has(url)) {
      return {
        isDuplicate: true,
        similarityScore: 1.0,
        originalId: id
      };
    }
    
    // Check title hash (exact match after normalization)
    const normalizedTitle = this.normalizeText(title);
    const titleHash = this.generateHash(normalizedTitle);
    
    if (this.titleHashes.has(titleHash)) {
      return {
        isDuplicate: true,
        similarityScore: 0.95,
        originalId: this.titleHashes.get(titleHash)
      };
    }
    
    // Check content hash if available
    if (content) {
      const normalizedContent = this.normalizeText(content);
      const contentHash = this.generateHash(normalizedContent);
      
      if (this.contentHashes.has(contentHash)) {
        return {
          isDuplicate: true,
          similarityScore: 0.9,
          originalId: this.contentHashes.get(contentHash)
        };
      }
    }
    
    // Check for similar titles (fuzzy matching)
    for (const [hash, originalId] of this.titleHashes.entries()) {
      const similarity = this.calculateTitleSimilarity(normalizedTitle, hash);
      if (similarity > 0.85) { // 85% similarity threshold
        return {
          isDuplicate: true,
          similarityScore: similarity,
          originalId
        };
      }
    }
    
    // Not a duplicate - register it
    this.registerItem(id, url, normalizedTitle, content);
    
    return {
      isDuplicate: false,
      similarityScore: 0
    };
  }
  
  /**
   * Calculate similarity between a title and a hash
   */
  private calculateTitleSimilarity(title: string, hash: string): number {
    // Since we only have the hash, we can't do direct comparison
    // This is a placeholder - in production, we'd store the original titles
    // For now, return 0 to indicate no similarity
    return 0;
  }
  
  /**
   * Register a new item
   */
  private registerItem(
    id: string,
    url: string,
    normalizedTitle: string,
    content?: string
  ): void {
    this.seenUrls.add(url);
    
    const titleHash = this.generateHash(normalizedTitle);
    this.titleHashes.set(titleHash, id);
    
    if (content) {
      const normalizedContent = this.normalizeText(content);
      const contentHash = this.generateHash(normalizedContent);
      this.contentHashes.set(contentHash, id);
    }
    
    // Cleanup old entries if cache gets too large
    this.cleanupIfNeeded();
  }
  
  /**
   * Cleanup old entries to prevent memory bloat
   */
  private cleanupIfNeeded(): void {
    const MAX_CACHE_SIZE = 10000;
    
    if (this.seenUrls.size > MAX_CACHE_SIZE) {
      logger.warn('Deduplication cache exceeded limit, clearing oldest entries');
      
      // Clear oldest 20% of entries
      const urlsToKeep = Array.from(this.seenUrls).slice(-MAX_CACHE_SIZE * 0.8);
      this.seenUrls = new Set(urlsToKeep);
      
      // For simplicity, clear hash maps entirely
      // In production, we'd track timestamps and clear oldest
      this.titleHashes.clear();
      this.contentHashes.clear();
    }
  }
  
  /**
   * Clear all cached data
   */
  clear(): void {
    this.seenUrls.clear();
    this.titleHashes.clear();
    this.contentHashes.clear();
  }
  
  /**
   * Get cache statistics
   */
  getStats(): {
    urlsCached: number;
    titlesCached: number;
    contentCached: number;
  } {
    return {
      urlsCached: this.seenUrls.size,
      titlesCached: this.titleHashes.size,
      contentCached: this.contentHashes.size
    };
  }
}

// Singleton instance
export const deduplicationService = new DeduplicationService();