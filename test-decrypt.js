#!/usr/bin/env node

// Test decryption with different keys
const crypto = require('crypto');

class DataEncryption {
  constructor(encryptionKey) {
    this.algorithm = 'aes-256-gcm';
    this.key = crypto.scryptSync(encryptionKey, 'salt', 32);
  }

  decrypt(encryptedData) {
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
  }
}

// Test with different keys
const testKeys = [
  'your_32_char_encryption_key_here',
  'default-encryption-key-for-dev',
  process.env.ENCRYPTION_KEY
];

// This is a test encrypted string (you'd replace with actual from DB)
const encryptedSample = process.argv[2];

if (!encryptedSample) {
  console.log('Usage: node test-decrypt.js <encrypted-string>');
  console.log('\nTrying to get from database...');
  
  const { PrismaClient } = require('@prisma/client');
  const prisma = new PrismaClient();
  
  prisma.apiKey.findFirst().then(apiKey => {
    if (apiKey && apiKey.secretKey) {
      console.log('\nFound encrypted secret key from database');
      console.log('Encrypted data (first 50 chars):', apiKey.secretKey.substring(0, 50) + '...');
      
      for (const key of testKeys) {
        if (!key) continue;
        try {
          const encryption = new DataEncryption(key);
          const decrypted = encryption.decrypt(apiKey.secretKey);
          console.log(`✅ Successfully decrypted with key: "${key.substring(0, 20)}..."`);
          console.log('   Decrypted length:', decrypted.length);
          break;
        } catch (error) {
          console.log(`❌ Failed with key: "${key ? key.substring(0, 20) + '...' : 'undefined'}"`);
        }
      }
    }
    prisma.$disconnect();
  });
} else {
  console.log('Testing decryption with encrypted string:', encryptedSample.substring(0, 50) + '...');
  
  for (const key of testKeys) {
    if (!key) continue;
    try {
      const encryption = new DataEncryption(key);
      const decrypted = encryption.decrypt(encryptedSample);
      console.log(`✅ Successfully decrypted with key: "${key.substring(0, 20)}..."`);
      console.log('   Decrypted:', decrypted);
      break;
    } catch (error) {
      console.log(`❌ Failed with key: "${key ? key.substring(0, 20) + '...' : 'undefined'}"`);
    }
  }
}