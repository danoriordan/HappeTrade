#!/usr/bin/env node

/**
 * Infrastructure connectivity test script
 * Tests Redis and PostgreSQL connections
 */

const Redis = require('ioredis');
const { Client } = require('pg');

async function testRedis() {
  console.log('\n🔍 Testing Redis Connection...');
  const redis = new Redis({
    host: 'localhost',
    port: 6379,
    maxRetriesPerRequest: 1,
    retryStrategy: () => null // Don't retry for this test
  });

  try {
    // Test basic operations
    const pingResult = await redis.ping();
    console.log('✅ Redis PING:', pingResult);
    
    // Test set/get
    await redis.set('test:key', 'test-value', 'EX', 10);
    const value = await redis.get('test:key');
    console.log('✅ Redis SET/GET:', value);
    
    // Test increment (for rate limiting)
    await redis.incr('test:counter');
    const counter = await redis.get('test:counter');
    console.log('✅ Redis INCR:', counter);
    
    // Test sorted sets (for rate limiting)
    await redis.zadd('test:zset', Date.now(), 'member1');
    const zcard = await redis.zcard('test:zset');
    console.log('✅ Redis ZADD/ZCARD:', zcard);
    
    // Clean up
    await redis.del('test:key', 'test:counter', 'test:zset');
    
    // Get memory info
    const info = await redis.info('memory');
    const memoryUsed = info.split('\n').find(line => line.startsWith('used_memory_human:'));
    console.log('✅ Redis Memory:', memoryUsed?.split(':')[1]?.trim() || 'N/A');
    
    await redis.quit();
    return true;
  } catch (error) {
    console.error('❌ Redis Error:', error.message);
    await redis.quit();
    return false;
  }
}

async function testPostgres() {
  console.log('\n🔍 Testing PostgreSQL Connection...');
  const client = new Client({
    host: 'localhost',
    port: 5433,
    database: 'happetrade_dev',
    user: 'happetrade',
    password: 'happetrade123'
  });

  try {
    await client.connect();
    console.log('✅ PostgreSQL connected');
    
    // Test query
    const result = await client.query('SELECT version()');
    console.log('✅ PostgreSQL version:', result.rows[0].version.split(' ')[1]);
    
    // Check if database exists
    const dbResult = await client.query("SELECT current_database()");
    console.log('✅ Current database:', dbResult.rows[0].current_database);
    
    // List tables (if any)
    const tablesResult = await client.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public'
      ORDER BY table_name
    `);
    console.log('✅ Tables found:', tablesResult.rows.length);
    if (tablesResult.rows.length > 0) {
      console.log('   Tables:', tablesResult.rows.map(r => r.table_name).join(', '));
    }
    
    await client.end();
    return true;
  } catch (error) {
    console.error('❌ PostgreSQL Error:', error.message);
    return false;
  }
}

async function testBullMQ() {
  console.log('\n🔍 Testing BullMQ (Redis Job Queue)...');
  const redis = new Redis({
    host: 'localhost',
    port: 6379,
    maxRetriesPerRequest: null
  });

  try {
    // Simulate BullMQ key patterns
    const queueKey = 'bull:test-queue:id';
    await redis.set(queueKey, '1');
    const queueId = await redis.get(queueKey);
    console.log('✅ BullMQ queue key test:', queueId);
    
    // Test list operations (used by BullMQ)
    await redis.lpush('bull:test-queue:wait', 'job1');
    const jobCount = await redis.llen('bull:test-queue:wait');
    console.log('✅ BullMQ list operations:', jobCount, 'job(s) in queue');
    
    // Clean up
    await redis.del(queueKey, 'bull:test-queue:wait');
    
    await redis.quit();
    return true;
  } catch (error) {
    console.error('❌ BullMQ Error:', error.message);
    await redis.quit();
    return false;
  }
}

async function main() {
  console.log('=================================');
  console.log('HappeTrade Infrastructure Test');
  console.log('=================================');
  
  const results = {
    redis: await testRedis(),
    postgres: await testPostgres(),
    bullmq: await testBullMQ()
  };
  
  console.log('\n=================================');
  console.log('Test Results Summary:');
  console.log('=================================');
  console.log(`Redis:      ${results.redis ? '✅ PASS' : '❌ FAIL'}`);
  console.log(`PostgreSQL: ${results.postgres ? '✅ PASS' : '❌ FAIL'}`);
  console.log(`BullMQ:     ${results.bullmq ? '✅ PASS' : '❌ FAIL'}`);
  
  const allPassed = Object.values(results).every(r => r);
  if (allPassed) {
    console.log('\n🎉 All infrastructure tests passed!');
    console.log('\nYou can now run the API with:');
    console.log('  cd apps/api && pnpm dev');
  } else {
    console.log('\n⚠️  Some tests failed. Please check the errors above.');
  }
  
  process.exit(allPassed ? 0 : 1);
}

main().catch(console.error);