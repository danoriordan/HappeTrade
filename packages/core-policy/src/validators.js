"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Validator = exports.CredentialValidator = exports.GridValidator = exports.OrderValidator = void 0;
const shared_utils_1 = require("@happetrade/shared-utils");
/**
 * Validate order parameters
 */
class OrderValidator {
    static validatePrice(price, minPrice, maxPrice, tickSize) {
        const errors = [];
        if (price <= 0) {
            errors.push('Price must be positive');
        }
        if (price < minPrice) {
            errors.push(`Price ${price} below minimum ${minPrice}`);
        }
        if (price > maxPrice) {
            errors.push(`Price ${price} above maximum ${maxPrice}`);
        }
        // Check tick size
        const remainder = (price - minPrice) % tickSize;
        if (remainder > 0.0000001) {
            errors.push(`Price ${price} not aligned to tick size ${tickSize}`);
        }
        return {
            isValid: errors.length === 0,
            errors
        };
    }
    static validateQuantity(quantity, minQuantity, maxQuantity, stepSize) {
        const errors = [];
        if (quantity <= 0) {
            errors.push('Quantity must be positive');
        }
        if (quantity < minQuantity) {
            errors.push(`Quantity ${quantity} below minimum ${minQuantity}`);
        }
        if (quantity > maxQuantity) {
            errors.push(`Quantity ${quantity} above maximum ${maxQuantity}`);
        }
        // Check step size
        const remainder = (quantity - minQuantity) % stepSize;
        if (remainder > 0.0000001) {
            errors.push(`Quantity ${quantity} not aligned to step size ${stepSize}`);
        }
        return {
            isValid: errors.length === 0,
            errors
        };
    }
    static validateNotional(price, quantity, minNotional) {
        const errors = [];
        const notional = price * quantity;
        if (notional < minNotional) {
            errors.push(`Notional ${notional} below minimum ${minNotional}`);
        }
        return {
            isValid: errors.length === 0,
            errors
        };
    }
    static validateLeverage(leverage, maxLeverage) {
        const errors = [];
        if (leverage < 1) {
            errors.push('Leverage must be at least 1');
        }
        if (leverage > maxLeverage) {
            errors.push(`Leverage ${leverage} exceeds maximum ${maxLeverage}`);
        }
        if (!Number.isInteger(leverage)) {
            errors.push('Leverage must be an integer');
        }
        return {
            isValid: errors.length === 0,
            errors
        };
    }
}
exports.OrderValidator = OrderValidator;
/**
 * Validate grid parameters
 */
class GridValidator {
    static validateGridParams(lowerPrice, upperPrice, currentPrice, gridCount, minGrids = 2, maxGrids = 200) {
        const errors = [];
        if (lowerPrice >= upperPrice) {
            errors.push('Lower price must be less than upper price');
        }
        if (lowerPrice <= 0 || upperPrice <= 0) {
            errors.push('Prices must be positive');
        }
        if (currentPrice < lowerPrice || currentPrice > upperPrice) {
            errors.push('Current price must be within grid range');
        }
        if (gridCount < minGrids) {
            errors.push(`Grid count ${gridCount} below minimum ${minGrids}`);
        }
        if (gridCount > maxGrids) {
            errors.push(`Grid count ${gridCount} above maximum ${maxGrids}`);
        }
        // Check if grid spacing is reasonable
        const priceRange = upperPrice - lowerPrice;
        const gridSpacing = priceRange / (gridCount - 1);
        const spacingPct = gridSpacing / currentPrice;
        if (spacingPct < 0.001) {
            errors.push('Grid spacing too small (< 0.1%)');
        }
        if (spacingPct > 0.1) {
            errors.push('Grid spacing too large (> 10%)');
        }
        return {
            isValid: errors.length === 0,
            errors
        };
    }
    static validateGridInvestment(totalInvestment, gridCount, minOrderValue) {
        const errors = [];
        const investmentPerGrid = totalInvestment / gridCount;
        if (totalInvestment <= 0) {
            errors.push('Total investment must be positive');
        }
        if (investmentPerGrid < minOrderValue) {
            errors.push(`Investment per grid $${investmentPerGrid} below minimum order value $${minOrderValue}`);
        }
        return {
            isValid: errors.length === 0,
            errors
        };
    }
}
exports.GridValidator = GridValidator;
/**
 * Validate API credentials
 */
class CredentialValidator {
    static validateApiKey(apiKey) {
        const errors = [];
        if (!apiKey || apiKey.trim().length === 0) {
            errors.push('API key is required');
        }
        if (apiKey.length < 32) {
            errors.push('API key appears to be invalid (too short)');
        }
        // Check for common test/demo patterns
        if (apiKey.includes('test') || apiKey.includes('demo')) {
            errors.push('API key appears to be for test/demo environment');
        }
        return {
            isValid: errors.length === 0,
            errors
        };
    }
    static validateSecretKey(secretKey) {
        const errors = [];
        if (!secretKey || secretKey.trim().length === 0) {
            errors.push('Secret key is required');
        }
        if (secretKey.length < 32) {
            errors.push('Secret key appears to be invalid (too short)');
        }
        return {
            isValid: errors.length === 0,
            errors
        };
    }
}
exports.CredentialValidator = CredentialValidator;
/**
 * Combined validator with error throwing
 */
class Validator {
    static validate(validations, throwOnError = true) {
        const allErrors = [];
        for (const validation of validations) {
            const result = validation();
            if (!result.isValid) {
                allErrors.push(...result.errors);
            }
        }
        const isValid = allErrors.length === 0;
        if (!isValid && throwOnError) {
            throw new shared_utils_1.ValidationError(`Validation failed: ${allErrors.join(', ')}`);
        }
        return {
            isValid,
            errors: allErrors
        };
    }
}
exports.Validator = Validator;
//# sourceMappingURL=validators.js.map