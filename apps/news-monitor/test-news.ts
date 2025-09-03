#!/usr/bin/env tsx

/**
 * Test script for news monitoring service
 * Run with: tsx apps/news-monitor/test-news.ts
 */

import { RSSAggregator } from './src/aggregators/rss-aggregator';
import { SentimentAnalyzer } from './src/analyzers/sentiment-analyzer';
import { EntityExtractor } from './src/analyzers/entity-extractor';
import { deduplicationService } from './src/services/deduplication';

async function testRSSAggregator() {
  console.log('\n📰 Testing RSS Aggregator...\n');
  
  const aggregator = new RSSAggregator();
  const news = await aggregator.fetchAllSources();
  
  console.log(`✅ Fetched ${news.length} news items`);
  
  if (news.length > 0) {
    console.log('\n📋 Sample news items:');
    news.slice(0, 3).forEach((item, i) => {
      console.log(`\n${i + 1}. ${item.title}`);
      console.log(`   Source: ${item.source}`);
      console.log(`   Date: ${item.publishedAt.toISOString()}`);
      console.log(`   URL: ${item.url}`);
    });
  }
  
  return news;
}

async function testSentimentAnalyzer(news: any[]) {
  console.log('\n🎭 Testing Sentiment Analyzer...\n');
  
  const analyzer = new SentimentAnalyzer();
  
  if (news.length > 0) {
    const testItems = news.slice(0, 5);
    
    for (const item of testItems) {
      const sentiment = analyzer.analyze(item.title, item.content);
      
      console.log(`\n📊 "${item.title.substring(0, 60)}..."`);
      console.log(`   Sentiment: ${sentiment.score > 0 ? '😊' : sentiment.score < 0 ? '😟' : '😐'} ${(sentiment.score * 100).toFixed(1)}%`);
      console.log(`   Confidence: ${(sentiment.confidence * 100).toFixed(1)}%`);
      
      if (sentiment.keywords.positive.length > 0) {
        console.log(`   Positive keywords: ${sentiment.keywords.positive.slice(0, 3).join(', ')}`);
      }
      if (sentiment.keywords.negative.length > 0) {
        console.log(`   Negative keywords: ${sentiment.keywords.negative.slice(0, 3).join(', ')}`);
      }
    }
    
    // Test aggregate sentiment
    const aggregate = analyzer.analyzeMultiple(testItems);
    console.log(`\n📈 Aggregate sentiment for ${testItems.length} items:`);
    console.log(`   Overall: ${(aggregate.aggregate.score * 100).toFixed(1)}%`);
    console.log(`   Magnitude: ${(aggregate.aggregate.magnitude * 100).toFixed(1)}%`);
  }
}

async function testEntityExtractor(news: any[]) {
  console.log('\n🔍 Testing Entity Extractor...\n');
  
  const extractor = new EntityExtractor();
  
  if (news.length > 0) {
    const testItems = news.slice(0, 5);
    const allSymbols = new Set<string>();
    const allExchanges = new Set<string>();
    const allEvents = new Set<string>();
    
    for (const item of testItems) {
      const entities = extractor.extract(item.title, item.content);
      
      entities.symbols.forEach(s => allSymbols.add(s));
      entities.exchanges.forEach(e => allExchanges.add(e));
      entities.events.forEach(e => allEvents.add(e));
      
      if (entities.symbols.length > 0 || entities.exchanges.length > 0) {
        console.log(`\n📌 "${item.title.substring(0, 60)}..."`);
        
        if (entities.symbols.length > 0) {
          console.log(`   Symbols: ${entities.symbols.join(', ')}`);
        }
        if (entities.exchanges.length > 0) {
          console.log(`   Exchanges: ${entities.exchanges.join(', ')}`);
        }
        if (entities.events.length > 0) {
          console.log(`   Events: ${entities.events.join(', ')}`);
        }
      }
    }
    
    console.log('\n📊 Summary of extracted entities:');
    console.log(`   Unique symbols: ${Array.from(allSymbols).join(', ') || 'None'}`);
    console.log(`   Unique exchanges: ${Array.from(allExchanges).join(', ') || 'None'}`);
    console.log(`   Event types: ${Array.from(allEvents).join(', ') || 'None'}`);
  }
}

async function testDeduplication(news: any[]) {
  console.log('\n🔁 Testing Deduplication Service...\n');
  
  if (news.length > 0) {
    // Test with first item
    const item = news[0];
    
    // First check should not be duplicate
    const check1 = deduplicationService.checkDuplicate(
      item.id,
      item.url,
      item.title,
      item.content
    );
    console.log(`✅ First check - isDuplicate: ${check1.isDuplicate}`);
    
    // Second check with same URL should be duplicate
    const check2 = deduplicationService.checkDuplicate(
      item.id,
      item.url,
      item.title,
      item.content
    );
    console.log(`✅ Second check (same URL) - isDuplicate: ${check2.isDuplicate}`);
    
    // Check with similar title
    const check3 = deduplicationService.checkDuplicate(
      'different-id',
      'https://different-url.com',
      item.title,
      'different content'
    );
    console.log(`✅ Third check (same title) - isDuplicate: ${check3.isDuplicate}`);
    
    // Get stats
    const stats = deduplicationService.getStats();
    console.log(`\n📊 Cache stats:`);
    console.log(`   URLs cached: ${stats.urlsCached}`);
    console.log(`   Titles cached: ${stats.titlesCached}`);
    console.log(`   Content cached: ${stats.contentCached}`);
  }
}

async function main() {
  console.log('🚀 Starting News Monitor Tests\n');
  console.log('================================\n');
  
  try {
    // Test RSS Aggregator
    const news = await testRSSAggregator();
    
    // Test Sentiment Analyzer
    await testSentimentAnalyzer(news);
    
    // Test Entity Extractor
    await testEntityExtractor(news);
    
    // Test Deduplication
    await testDeduplication(news);
    
    console.log('\n================================');
    console.log('\n✅ All tests completed successfully!\n');
    
  } catch (error) {
    console.error('\n❌ Test failed:', error);
    process.exit(1);
  }
}

// Run tests
main().catch(console.error);