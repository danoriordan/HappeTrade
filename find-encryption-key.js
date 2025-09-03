#!/usr/bin/env node

// Find which encryption key was used to encrypt the credentials
const crypto = require('crypto');
const { PrismaClient } = require('@prisma/client');

class DataEncryption {
  constructor(encryptionKey) {
    this.algorithm = 'aes-256-gcm';
    this.key = crypto.scryptSync(encryptionKey, 'salt', 32);
  }

  decrypt(encryptedData) {
    try {
      const parts = encryptedData.split(':');
      if (parts.length !== 3) {
        throw new Error('Invalid encrypted data format');
      }

      const [ivHex, authTagHex, encrypted] = parts;
      const iv = Buffer.from(ivHex, 'hex');
      const authTag = Buffer.from(authTagHex, 'hex');

      const decipher = crypto.createDecipheriv(this.algorithm, this.key, iv);
      decipher.setAuthTag(authTag);

      let decrypted = decipher.update(encrypted, 'hex', 'utf8');
      decrypted += decipher.final('utf8');

      return decrypted;
    } catch (error) {
      return null;
    }
  }

  encrypt(text) {
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv(this.algorithm, this.key, iv);

    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');

    const authTag = cipher.getAuthTag();

    // Combine iv, authTag, and encrypted data
    return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted}`;
  }
}

async function findKey() {
  const prisma = new PrismaClient();
  
  // Test with a variety of possible keys
  const possibleKeys = [
    'default-encryption-key-for-dev',
    'your_32_char_encryption_key_here',
    'happetrade-encryption-key-dev',
    'test-encryption-key',
    process.env.ENCRYPTION_KEY,
    // Generate some test data to verify encryption/decryption works
  ];

  console.log('Testing encryption keys...\n');

  try {
    const apiKey = await prisma.apiKey.findFirst();
    
    if (!apiKey) {
      console.log('No API keys found in database');
      return;
    }

    console.log('Found API key record:');
    console.log('- User ID:', apiKey.userId);
    console.log('- Exchange:', apiKey.exchange);
    console.log('- Environment:', apiKey.environment);
    console.log('- Secret key encrypted length:', apiKey.secretKey?.length);
    console.log('- Passphrase encrypted length:', apiKey.passphrase?.length);
    console.log('');

    let foundKey = null;

    // Try to decrypt with each possible key
    for (const key of possibleKeys) {
      if (!key) continue;
      
      const encryption = new DataEncryption(key);
      
      // Test decryption
      const decryptedSecret = encryption.decrypt(apiKey.secretKey);
      const decryptedPassphrase = apiKey.passphrase ? encryption.decrypt(apiKey.passphrase) : null;
      
      if (decryptedSecret) {
        console.log(`✅ SUCCESS! Key "${key}" can decrypt the credentials`);
        console.log('   - Decrypted secret length:', decryptedSecret.length);
        if (decryptedPassphrase) {
          console.log('   - Decrypted passphrase length:', decryptedPassphrase.length);
        }
        foundKey = key;
        break;
      } else {
        console.log(`❌ Key "${key}" failed to decrypt`);
      }
    }

    if (!foundKey) {
      console.log('\n⚠️  WARNING: None of the tested keys could decrypt the credentials!');
      console.log('The credentials may have been encrypted with a different key.');
      console.log('\nYou need to re-submit your credentials through Telegram:');
      console.log('1. Make sure the bot is running');
      console.log('2. Send your credentials in this format:');
      console.log('');
      console.log('API_KEY: your-api-key');
      console.log('SECRET_KEY: your-secret-key');
      console.log('PASSPHRASE: your-passphrase');
    } else {
      console.log(`\n✅ Solution: Update your .env files to use ENCRYPTION_KEY=${foundKey}`);
      console.log('\nFiles to update:');
      console.log('1. /Users/danorioran/Demos/HappeTrade/.env');
      console.log('2. /Users/danorioran/Demos/HappeTrade/apps/bot-telegram/.env');
    }

  } catch (error) {
    console.error('Error:', error.message);
  } finally {
    await prisma.$disconnect();
  }
}

findKey().catch(console.error);