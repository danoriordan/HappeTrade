export interface CircuitBreakerConfig {
    failureThreshold: number;
    resetTimeout: number;
    halfOpenMaxAttempts: number;
    monitoringPeriod: number;
}
export interface CircuitBreakerState {
    state: 'CLOSED' | 'OPEN' | 'HALF_OPEN';
    failures: number;
    lastFailureTime?: number;
    successCount: number;
    totalRequests: number;
}
export declare class TradingCircuitBreaker {
    private state;
    private readonly config;
    private resetTimer?;
    constructor(config?: Partial<CircuitBreakerConfig>);
    /**
     * Execute a function with circuit breaker protection
     */
    execute<T>(operation: string, fn: () => Promise<T>): Promise<T>;
    /**
     * Record a successful operation
     */
    private onSuccess;
    /**
     * Record a failed operation
     */
    private onFailure;
    /**
     * Transition to OPEN state
     */
    private transitionToOpen;
    /**
     * Transition to HALF_OPEN state
     */
    private transitionToHalfOpen;
    /**
     * Transition to CLOSED state
     */
    private transitionToClosed;
    /**
     * Get current state
     */
    getState(): CircuitBreakerState;
    /**
     * Force reset the circuit breaker
     */
    reset(): void;
    /**
     * Force trip the circuit breaker
     */
    trip(): void;
    /**
     * Get health metrics
     */
    getMetrics(): {
        state: string;
        failureRate: number;
        successRate: number;
        totalRequests: number;
        uptime: number;
    };
}
/**
 * Market condition circuit breakers
 */
export declare class MarketCircuitBreakers {
    private readonly breakers;
    constructor();
    /**
     * Add a new circuit breaker
     */
    addBreaker(name: string, config?: Partial<CircuitBreakerConfig>): void;
    /**
     * Get a specific breaker
     */
    getBreaker(name: string): TradingCircuitBreaker | undefined;
    /**
     * Check all breakers
     */
    checkAll(): {
        name: string;
        state: string;
    }[];
    /**
     * Reset all breakers
     */
    resetAll(): void;
    /**
     * Trip a specific breaker
     */
    trip(name: string): void;
    /**
     * Check if any breaker is open
     */
    isAnyOpen(): boolean;
}
//# sourceMappingURL=circuit-breaker.d.ts.map