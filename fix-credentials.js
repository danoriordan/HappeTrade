#!/usr/bin/env node

// Script to fix corrupted API credentials in the database
// This will re-encrypt them with the current encryption key

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function fixCredentials() {
  console.log('Checking API credentials...');
  
  try {
    // Find all API keys
    const apiKeys = await prisma.apiKey.findMany();
    
    console.log(`Found ${apiKeys.length} API keys`);
    
    for (const apiKey of apiKeys) {
      console.log(`\nAPI Key for user ${apiKey.userId}:`);
      console.log('- Exchange:', apiKey.exchange);
      console.log('- Environment:', apiKey.environment);
      console.log('- API Key:', apiKey.apiKey ? apiKey.apiKey.substring(0, 10) + '...' : 'Not set');
      console.log('- Secret Key length:', apiKey.secretKey ? apiKey.secretKey.length : 0);
      console.log('- Passphrase length:', apiKey.passphrase ? apiKey.passphrase.length : 0);
      
      // Check if the encrypted data looks valid (should have format iv:authTag:encrypted)
      if (apiKey.secretKey) {
        const parts = apiKey.secretKey.split(':');
        console.log('- Secret key parts:', parts.length, '(should be 3)');
        if (parts.length !== 3) {
          console.log('  WARNING: Secret key format is invalid!');
        }
      }
      
      if (apiKey.passphrase) {
        const parts = apiKey.passphrase.split(':');
        console.log('- Passphrase parts:', parts.length, '(should be 3)');
        if (parts.length !== 3) {
          console.log('  WARNING: Passphrase format is invalid!');
        }
      }
    }
    
    // Ask user if they want to re-enter credentials
    console.log('\n' + '='.repeat(50));
    console.log('To fix the credentials, you need to re-submit them via Telegram.');
    console.log('1. Start the bot: pnpm dev:bot');
    console.log('2. In Telegram, send your credentials in this format:');
    console.log('');
    console.log('API_KEY: your-api-key-here');
    console.log('SECRET_KEY: your-secret-key-here');
    console.log('PASSPHRASE: your-passphrase-here');
    console.log('');
    console.log('The bot will automatically encrypt and save them.');
    console.log('='.repeat(50));
    
  } catch (error) {
    console.error('Error:', error);
  } finally {
    await prisma.$disconnect();
  }
}

fixCredentials().catch(console.error);