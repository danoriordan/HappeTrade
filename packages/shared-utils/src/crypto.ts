import crypto from 'crypto';

/**
 * HMAC signature generation for exchange authentication
 */
export const generateHmacSignature = (
  secret: string,
  message: string,
  algorithm: 'sha256' | 'sha512' = 'sha256'
): string => {
  return crypto
    .createHmac(algorithm, secret)
    .update(message)
    .digest('hex');
};

/**
 * Generate a secure random string
 */
export const generateSecureToken = (length: number = 32): string => {
  return crypto.randomBytes(length).toString('hex');
};

/**
 * Hash a password using scrypt
 */
export const hashPassword = async (password: string): Promise<string> => {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) reject(err);
      resolve(`${salt}:${derivedKey.toString('hex')}`);
    });
  });
};

/**
 * Verify a password against a hash
 */
export const verifyPassword = async (
  password: string,
  hash: string
): Promise<boolean> => {
  return new Promise((resolve, reject) => {
    const parts = hash.split(':');
    if (parts.length !== 2) {
      resolve(false);
      return;
    }
    const [salt, key] = parts;
    
    crypto.scrypt(password, salt!, 64, (err, derivedKey) => {
      if (err) reject(err);
      resolve(key === derivedKey.toString('hex'));
    });
  });
};

/**
 * Encrypt sensitive data (for API keys, etc.)
 */
export class DataEncryption {
  private readonly algorithm = 'aes-256-gcm';
  private readonly key: Buffer;

  constructor(encryptionKey: string) {
    // Ensure key is 32 bytes for AES-256
    this.key = crypto.scryptSync(encryptionKey, 'salt', 32);
  }

  encrypt(text: string): string {
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv(this.algorithm, this.key, iv);

    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');

    const authTag = cipher.getAuthTag();

    // Combine iv, authTag, and encrypted data
    return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted}`;
  }

  decrypt(encryptedData: string): string {
    const parts = encryptedData.split(':');
    if (parts.length !== 3) {
      throw new Error('Invalid encrypted data format');
    }

    const [ivHex, authTagHex, encrypted] = parts;
    const iv = Buffer.from(ivHex!, 'hex');
    const authTag = Buffer.from(authTagHex!, 'hex');

    const decipher = crypto.createDecipheriv(this.algorithm, this.key, iv);
    decipher.setAuthTag(authTag);

    let decrypted = decipher.update(encrypted!, 'hex', 'utf8');
    decrypted += decipher.final('utf8');

    return decrypted;
  }
}

/**
 * Simple encrypt function (uses default encryption key)
 */
export const encrypt = (() => {
  const defaultKey = process.env.ENCRYPTION_KEY || 'default-encryption-key-for-dev';
  const encryption = new DataEncryption(defaultKey);
  
  return (text: string): string => {
    return encryption.encrypt(text);
  };
})();

/**
 * Simple decrypt function (uses default encryption key)
 */
export const decrypt = (() => {
  const defaultKey = process.env.ENCRYPTION_KEY || 'default-encryption-key-for-dev';
  const encryption = new DataEncryption(defaultKey);
  
  return (encryptedText: string): string => {
    return encryption.decrypt(encryptedText);
  };
})();

/**
 * Generate timestamp for API requests
 */
export const generateTimestamp = (): string => {
  return new Date().toISOString();
};

/**
 * Generate nonce for API requests
 */
export const generateNonce = (): string => {
  return Date.now().toString() + crypto.randomBytes(4).toString('hex');
};

/**
 * Validate webhook signature
 */
export const validateWebhookSignature = (
  payload: string,
  signature: string,
  secret: string,
  algorithm: 'sha256' | 'sha512' = 'sha256'
): boolean => {
  const expectedSignature = generateHmacSignature(secret, payload, algorithm);
  
  // Use constant-time comparison to prevent timing attacks
  return crypto.timingSafeEqual(
    Buffer.from(signature),
    Buffer.from(expectedSignature)
  );
};