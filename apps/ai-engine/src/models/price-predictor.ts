import * as ss from 'simple-statistics';

export interface PricePrediction {
  direction: 'UP' | 'DOWN' | 'NEUTRAL';
  magnitude: number; // Predicted price change percentage
  confidence: number;
  timeHorizon: number; // Hours
}

/**
 * Gradient Boosting Regressor for price prediction
 * Simplified XGBoost-like implementation for MVP
 */
export class GradientBoostingRegressor {
  private trees: RegressionTree[] = [];
  private learningRate: number;
  private featureImportance: Map<string, number> = new Map();
  
  constructor(
    private numTrees: number = 50,
    private maxDepth: number = 5,
    learningRate: number = 0.1
  ) {
    this.learningRate = learningRate;
  }

  /**
   * Train the model on historical price changes
   */
  async train(features: number[][], targets: number[]) {
    // Initialize predictions with mean
    let predictions = new Array(targets.length).fill(ss.mean(targets));
    
    for (let i = 0; i < this.numTrees; i++) {
      // Calculate residuals
      const residuals = targets.map((t, idx) => t - predictions[idx]);
      
      // Train tree on residuals
      const tree = new RegressionTree(this.maxDepth);
      await tree.fit(features, residuals);
      
      // Update predictions
      const treePredictions = await Promise.all(
        features.map(f => tree.predict(f))
      );
      
      predictions = predictions.map((p, idx) => 
        p + this.learningRate * treePredictions[idx]
      );
      
      this.trees.push(tree);
    }
    
    this.calculateFeatureImportance();
  }

  /**
   * Predict price change for new features
   */
  async predict(features: number[]): Promise<PricePrediction> {
    // Check if model is trained
    if (this.trees.length === 0) {
      // Return default prediction if not trained
      return {
        direction: 'NEUTRAL',
        magnitude: 0,
        confidence: 0,
        timeHorizon: 24
      };
    }
    
    // Get predictions from all trees
    const treePredictions = await Promise.all(
      this.trees.map(tree => tree.predict(features))
    );
    
    // Combine predictions
    const basePrediction = 0; // Start from 0 for price change
    const magnitude = treePredictions.reduce(
      (sum, pred) => sum + this.learningRate * pred,
      basePrediction
    );
    
    // Determine direction
    let direction: 'UP' | 'DOWN' | 'NEUTRAL';
    if (Math.abs(magnitude) < 0.001) {
      direction = 'NEUTRAL';
    } else {
      direction = magnitude > 0 ? 'UP' : 'DOWN';
    }
    
    // Calculate confidence based on tree agreement
    const treeDirections = treePredictions.map(p => 
      p > 0 ? 1 : p < 0 ? -1 : 0
    );
    const avgDirection = treeDirections.length > 0 ? ss.mean(treeDirections) : 0;
    const confidence = Math.abs(avgDirection);
    
    return {
      direction,
      magnitude: Math.abs(magnitude),
      confidence,
      timeHorizon: 24 // Default 24 hours
    };
  }

  private calculateFeatureImportance() {
    const featureNames = [
      'volatility', 'skewness', 'kurtosis', 'rsi', 'macd_histogram',
      'bb_percentB', 'bb_bandwidth', 'atr', 'adx', 'stoch_k', 'stoch_d',
      'volume_ratio', 'trend_strength', 'price_position', 'spread', 'imbalance'
    ];
    
    featureNames.forEach((name, idx) => {
      const importance = this.trees.reduce((sum, tree) => 
        sum + tree.getFeatureImportance(idx), 0
      ) / this.numTrees;
      this.featureImportance.set(name, importance);
    });
  }

  getFeatureImportance(): Map<string, number> {
    return this.featureImportance;
  }
}

/**
 * Regression Tree for gradient boosting
 */
class RegressionTree {
  private root: RegressionNode | null = null;
  private featureImportance: number[] = [];
  
  constructor(private maxDepth: number) {}

  async fit(features: number[][], targets: number[]) {
    this.featureImportance = new Array(features[0].length).fill(0);
    this.root = this.buildTree(features, targets, 0);
  }

  predict(features: number[]): number {
    if (!this.root) throw new Error('Model not trained');
    return this.predictNode(features, this.root);
  }

  getFeatureImportance(idx: number): number {
    return this.featureImportance[idx] || 0;
  }

  private buildTree(
    features: number[][], 
    targets: number[], 
    depth: number
  ): RegressionNode {
    // Check stopping criteria
    if (depth >= this.maxDepth || features.length < 5) {
      return this.createLeaf(targets);
    }
    
    // Find best split
    const { featureIdx, threshold, reduction } = this.findBestSplit(features, targets);
    
    if (reduction === 0) {
      return this.createLeaf(targets);
    }
    
    // Update feature importance
    this.featureImportance[featureIdx] += reduction;
    
    // Split data
    const { leftFeatures, leftTargets, rightFeatures, rightTargets } = 
      this.splitData(features, targets, featureIdx, threshold);
    
    // Recursively build subtrees
    const node: RegressionNode = {
      featureIdx,
      threshold,
      left: this.buildTree(leftFeatures, leftTargets, depth + 1),
      right: this.buildTree(rightFeatures, rightTargets, depth + 1),
      value: null
    };
    
    return node;
  }

  private createLeaf(targets: number[]): RegressionNode {
    const value = ss.mean(targets);
    return { featureIdx: -1, threshold: 0, left: null, right: null, value };
  }

  private findBestSplit(features: number[][], targets: number[]) {
    let bestReduction = 0;
    let bestFeatureIdx = 0;
    let bestThreshold = 0;
    
    const baseMSE = this.calculateMSE(targets);
    
    // Try each feature
    for (let featureIdx = 0; featureIdx < features[0].length; featureIdx++) {
      const values = features.map(f => f[featureIdx]).sort((a, b) => a - b);
      const uniqueValues = [...new Set(values)];
      
      // Try different thresholds
      for (let i = 0; i < uniqueValues.length - 1; i++) {
        const threshold = (uniqueValues[i] + uniqueValues[i + 1]) / 2;
        
        // Calculate MSE reduction
        const { leftTargets, rightTargets } = this.splitTargets(
          features, targets, featureIdx, threshold
        );
        
        if (leftTargets.length === 0 || rightTargets.length === 0) continue;
        
        const leftWeight = leftTargets.length / targets.length;
        const rightWeight = rightTargets.length / targets.length;
        
        const reduction = baseMSE - 
          (leftWeight * this.calculateMSE(leftTargets) +
           rightWeight * this.calculateMSE(rightTargets));
        
        if (reduction > bestReduction) {
          bestReduction = reduction;
          bestFeatureIdx = featureIdx;
          bestThreshold = threshold;
        }
      }
    }
    
    return { featureIdx: bestFeatureIdx, threshold: bestThreshold, reduction: bestReduction };
  }

  private calculateMSE(targets: number[]): number {
    const mean = ss.mean(targets);
    return ss.mean(targets.map(t => Math.pow(t - mean, 2)));
  }

  private splitTargets(
    features: number[][], 
    targets: number[], 
    featureIdx: number, 
    threshold: number
  ) {
    const leftTargets: number[] = [];
    const rightTargets: number[] = [];
    
    features.forEach((f, i) => {
      if (f[featureIdx] <= threshold) {
        leftTargets.push(targets[i]);
      } else {
        rightTargets.push(targets[i]);
      }
    });
    
    return { leftTargets, rightTargets };
  }

  private splitData(
    features: number[][], 
    targets: number[], 
    featureIdx: number, 
    threshold: number
  ) {
    const leftFeatures: number[][] = [];
    const leftTargets: number[] = [];
    const rightFeatures: number[][] = [];
    const rightTargets: number[] = [];
    
    features.forEach((f, i) => {
      if (f[featureIdx] <= threshold) {
        leftFeatures.push(f);
        leftTargets.push(targets[i]);
      } else {
        rightFeatures.push(f);
        rightTargets.push(targets[i]);
      }
    });
    
    return { leftFeatures, leftTargets, rightFeatures, rightTargets };
  }

  private predictNode(features: number[], node: RegressionNode): number {
    if (node.value !== null) {
      return node.value;
    }
    
    if (features[node.featureIdx] <= node.threshold) {
      return this.predictNode(features, node.left!);
    } else {
      return this.predictNode(features, node.right!);
    }
  }
}

interface RegressionNode {
  featureIdx: number;
  threshold: number;
  left: RegressionNode | null;
  right: RegressionNode | null;
  value: number | null;
}