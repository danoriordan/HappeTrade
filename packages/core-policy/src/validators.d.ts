export interface ValidationResult {
    isValid: boolean;
    errors: string[];
}
/**
 * Validate order parameters
 */
export declare class OrderValidator {
    static validatePrice(price: number, minPrice: number, maxPrice: number, tickSize: number): ValidationResult;
    static validateQuantity(quantity: number, minQuantity: number, maxQuantity: number, stepSize: number): ValidationResult;
    static validateNotional(price: number, quantity: number, minNotional: number): ValidationResult;
    static validateLeverage(leverage: number, maxLeverage: number): ValidationResult;
}
/**
 * Validate grid parameters
 */
export declare class GridValidator {
    static validateGridParams(lowerPrice: number, upperPrice: number, currentPrice: number, gridCount: number, minGrids?: number, maxGrids?: number): ValidationResult;
    static validateGridInvestment(totalInvestment: number, gridCount: number, minOrderValue: number): ValidationResult;
}
/**
 * Validate API credentials
 */
export declare class CredentialValidator {
    static validateApiKey(apiKey: string): ValidationResult;
    static validateSecretKey(secretKey: string): ValidationResult;
}
/**
 * Combined validator with error throwing
 */
export declare class Validator {
    static validate(validations: Array<() => ValidationResult>, throwOnError?: boolean): ValidationResult;
}
//# sourceMappingURL=validators.d.ts.map