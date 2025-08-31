"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MarketCircuitBreakers = exports.TradingCircuitBreaker = void 0;
const shared_utils_1 = require("@happetrade/shared-utils");
const logger = (0, shared_utils_1.createLogger)('CircuitBreaker');
class TradingCircuitBreaker {
    state = {
        state: 'CLOSED',
        failures: 0,
        successCount: 0,
        totalRequests: 0
    };
    config;
    resetTimer;
    constructor(config = {}) {
        this.config = {
            failureThreshold: config.failureThreshold || 5,
            resetTimeout: config.resetTimeout || 60000, // 1 minute
            halfOpenMaxAttempts: config.halfOpenMaxAttempts || 3,
            monitoringPeriod: config.monitoringPeriod || 300000 // 5 minutes
        };
    }
    /**
     * Execute a function with circuit breaker protection
     */
    async execute(operation, fn) {
        if (this.state.state === 'OPEN') {
            const timeSinceLastFailure = Date.now() - (this.state.lastFailureTime || 0);
            if (timeSinceLastFailure < this.config.resetTimeout) {
                throw new shared_utils_1.CircuitBreakerError(operation, 'Circuit breaker is open');
            }
            // Transition to half-open
            this.transitionToHalfOpen();
        }
        this.state.totalRequests++;
        try {
            const result = await fn();
            this.onSuccess();
            return result;
        }
        catch (error) {
            this.onFailure(operation, error);
            throw error;
        }
    }
    /**
     * Record a successful operation
     */
    onSuccess() {
        this.state.successCount++;
        if (this.state.state === 'HALF_OPEN') {
            if (this.state.successCount >= this.config.halfOpenMaxAttempts) {
                this.transitionToClosed();
            }
        }
        else if (this.state.state === 'CLOSED') {
            // Reset failure count on success in closed state
            this.state.failures = 0;
        }
    }
    /**
     * Record a failed operation
     */
    onFailure(operation, error) {
        this.state.failures++;
        this.state.lastFailureTime = Date.now();
        logger.error({
            action: 'circuit_breaker_failure',
            operation,
            failures: this.state.failures,
            threshold: this.config.failureThreshold,
            error: error.message
        });
        if (this.state.state === 'HALF_OPEN') {
            this.transitionToOpen();
        }
        else if (this.state.state === 'CLOSED' &&
            this.state.failures >= this.config.failureThreshold) {
            this.transitionToOpen();
        }
    }
    /**
     * Transition to OPEN state
     */
    transitionToOpen() {
        this.state.state = 'OPEN';
        this.state.successCount = 0;
        logger.warn({
            action: 'circuit_breaker_opened',
            failures: this.state.failures,
            resetTimeout: this.config.resetTimeout
        });
        // Set timer to transition to half-open
        if (this.resetTimer) {
            clearTimeout(this.resetTimer);
        }
        this.resetTimer = setTimeout(() => {
            this.transitionToHalfOpen();
        }, this.config.resetTimeout);
    }
    /**
     * Transition to HALF_OPEN state
     */
    transitionToHalfOpen() {
        this.state.state = 'HALF_OPEN';
        this.state.successCount = 0;
        this.state.failures = 0;
        logger.info({
            action: 'circuit_breaker_half_open',
            maxAttempts: this.config.halfOpenMaxAttempts
        });
    }
    /**
     * Transition to CLOSED state
     */
    transitionToClosed() {
        this.state.state = 'CLOSED';
        this.state.failures = 0;
        this.state.successCount = 0;
        logger.info({
            action: 'circuit_breaker_closed'
        });
        if (this.resetTimer) {
            clearTimeout(this.resetTimer);
            this.resetTimer = undefined;
        }
    }
    /**
     * Get current state
     */
    getState() {
        return { ...this.state };
    }
    /**
     * Force reset the circuit breaker
     */
    reset() {
        this.transitionToClosed();
    }
    /**
     * Force trip the circuit breaker
     */
    trip() {
        this.transitionToOpen();
    }
    /**
     * Get health metrics
     */
    getMetrics() {
        const failureRate = this.state.totalRequests > 0
            ? (this.state.failures / this.state.totalRequests) * 100
            : 0;
        const successRate = this.state.totalRequests > 0
            ? (this.state.successCount / this.state.totalRequests) * 100
            : 0;
        const uptime = this.state.state === 'CLOSED' ? 100 : 0;
        return {
            state: this.state.state,
            failureRate: Math.round(failureRate * 100) / 100,
            successRate: Math.round(successRate * 100) / 100,
            totalRequests: this.state.totalRequests,
            uptime
        };
    }
}
exports.TradingCircuitBreaker = TradingCircuitBreaker;
/**
 * Market condition circuit breakers
 */
class MarketCircuitBreakers {
    breakers = new Map();
    constructor() {
        // Initialize default breakers
        this.addBreaker('spread', { failureThreshold: 3, resetTimeout: 30000 });
        this.addBreaker('volatility', { failureThreshold: 5, resetTimeout: 60000 });
        this.addBreaker('funding', { failureThreshold: 3, resetTimeout: 120000 });
        this.addBreaker('liquidity', { failureThreshold: 5, resetTimeout: 60000 });
    }
    /**
     * Add a new circuit breaker
     */
    addBreaker(name, config) {
        this.breakers.set(name, new TradingCircuitBreaker(config));
    }
    /**
     * Get a specific breaker
     */
    getBreaker(name) {
        return this.breakers.get(name);
    }
    /**
     * Check all breakers
     */
    checkAll() {
        const status = [];
        for (const [name, breaker] of this.breakers) {
            status.push({
                name,
                state: breaker.getState().state
            });
        }
        return status;
    }
    /**
     * Reset all breakers
     */
    resetAll() {
        for (const breaker of this.breakers.values()) {
            breaker.reset();
        }
    }
    /**
     * Trip a specific breaker
     */
    trip(name) {
        const breaker = this.breakers.get(name);
        if (breaker) {
            breaker.trip();
        }
    }
    /**
     * Check if any breaker is open
     */
    isAnyOpen() {
        for (const breaker of this.breakers.values()) {
            if (breaker.getState().state === 'OPEN') {
                return true;
            }
        }
        return false;
    }
}
exports.MarketCircuitBreakers = MarketCircuitBreakers;
//# sourceMappingURL=circuit-breaker.js.map