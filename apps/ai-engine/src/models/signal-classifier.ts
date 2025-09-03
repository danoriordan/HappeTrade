import { TechnicalFeatures } from '../data/feature-engineer';
import * as ss from 'simple-statistics';

export type Signal = 'BUY' | 'SELL' | 'HOLD';

export interface Prediction {
  signal: Signal;
  confidence: number;
  probability: {
    buy: number;
    sell: number;
    hold: number;
  };
}

/**
 * Random Forest Classifier for trading signals
 * Using a simplified implementation for MVP
 */
export class RandomForestClassifier {
  private trees: DecisionTree[] = [];
  private featureImportance: Map<string, number> = new Map();
  
  constructor(
    private numTrees: number = 100,
    private maxDepth: number = 10,
    private minSamplesSplit: number = 5
  ) {}

  /**
   * Train the model on historical data
   */
  async train(features: number[][], labels: Signal[]) {
    // Bootstrap aggregating
    for (let i = 0; i < this.numTrees; i++) {
      const { sampledFeatures, sampledLabels } = this.bootstrap(features, labels);
      const tree = new DecisionTree(this.maxDepth, this.minSamplesSplit);
      await tree.fit(sampledFeatures, sampledLabels);
      this.trees.push(tree);
    }
    
    // Calculate feature importance
    this.calculateFeatureImportance();
  }

  /**
   * Predict signal for new features
   */
  async predict(features: number[]): Promise<Prediction> {
    // Check if model is trained
    if (this.trees.length === 0) {
      // Return default prediction if not trained
      return {
        signal: 'HOLD',
        confidence: 0,
        probability: { buy: 0.33, sell: 0.33, hold: 0.34 }
      };
    }
    
    const predictions = await Promise.all(
      this.trees.map(tree => tree.predict(features))
    );
    
    // Count votes
    const votes = { BUY: 0, SELL: 0, HOLD: 0 };
    predictions.forEach(pred => {
      votes[pred]++;
    });
    
    // Calculate probabilities
    const total = this.trees.length || 1;
    const probability = {
      buy: votes.BUY / total,
      sell: votes.SELL / total,
      hold: votes.HOLD / total
    };
    
    // Get majority vote
    const signal = Object.entries(votes)
      .sort(([, a], [, b]) => b - a)[0][0] as Signal;
    
    // Calculate confidence (difference between top 2 votes)
    const sortedProbs = Object.values(probability).sort((a, b) => b - a);
    const confidence = sortedProbs[0] - (sortedProbs[1] || 0);
    
    return { signal, confidence, probability };
  }

  private bootstrap(features: number[][], labels: Signal[]) {
    const n = features.length;
    const sampledFeatures: number[][] = [];
    const sampledLabels: Signal[] = [];
    
    // Random sampling with replacement
    for (let i = 0; i < n; i++) {
      const idx = Math.floor(Math.random() * n);
      sampledFeatures.push(features[idx]);
      sampledLabels.push(labels[idx]);
    }
    
    return { sampledFeatures, sampledLabels };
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
 * Simple Decision Tree implementation
 */
class DecisionTree {
  private root: TreeNode | null = null;
  private featureImportance: number[] = [];
  
  constructor(
    private maxDepth: number,
    private minSamplesSplit: number
  ) {}

  async fit(features: number[][], labels: Signal[]) {
    this.featureImportance = new Array(features[0].length).fill(0);
    this.root = this.buildTree(features, labels, 0);
  }

  predict(features: number[]): Signal {
    if (!this.root) throw new Error('Model not trained');
    return this.predictNode(features, this.root);
  }

  getFeatureImportance(idx: number): number {
    return this.featureImportance[idx] || 0;
  }

  private buildTree(features: number[][], labels: Signal[], depth: number): TreeNode {
    // Check stopping criteria
    if (depth >= this.maxDepth || 
        features.length < this.minSamplesSplit ||
        this.isPure(labels)) {
      return this.createLeaf(labels);
    }
    
    // Find best split
    const { featureIdx, threshold, gain } = this.findBestSplit(features, labels);
    
    if (gain === 0) {
      return this.createLeaf(labels);
    }
    
    // Update feature importance
    this.featureImportance[featureIdx] += gain;
    
    // Split data
    const { leftFeatures, leftLabels, rightFeatures, rightLabels } = 
      this.splitData(features, labels, featureIdx, threshold);
    
    // Recursively build subtrees
    const node: TreeNode = {
      featureIdx,
      threshold,
      left: this.buildTree(leftFeatures, leftLabels, depth + 1),
      right: this.buildTree(rightFeatures, rightLabels, depth + 1),
      prediction: null
    };
    
    return node;
  }

  private isPure(labels: Signal[]): boolean {
    return new Set(labels).size === 1;
  }

  private createLeaf(labels: Signal[]): TreeNode {
    const counts = { BUY: 0, SELL: 0, HOLD: 0 };
    labels.forEach(label => counts[label]++);
    
    const prediction = Object.entries(counts)
      .sort(([, a], [, b]) => b - a)[0][0] as Signal;
    
    return { featureIdx: -1, threshold: 0, left: null, right: null, prediction };
  }

  private findBestSplit(features: number[][], labels: Signal[]) {
    let bestGain = 0;
    let bestFeatureIdx = 0;
    let bestThreshold = 0;
    
    const baseEntropy = this.calculateEntropy(labels);
    
    // Try each feature
    for (let featureIdx = 0; featureIdx < features[0].length; featureIdx++) {
      const values = features.map(f => f[featureIdx]).sort((a, b) => a - b);
      const uniqueValues = [...new Set(values)];
      
      // Try different thresholds
      for (let i = 0; i < uniqueValues.length - 1; i++) {
        const threshold = (uniqueValues[i] + uniqueValues[i + 1]) / 2;
        
        // Calculate information gain
        const { leftLabels, rightLabels } = this.splitLabels(
          features, labels, featureIdx, threshold
        );
        
        if (leftLabels.length === 0 || rightLabels.length === 0) continue;
        
        const leftWeight = leftLabels.length / labels.length;
        const rightWeight = rightLabels.length / labels.length;
        
        const gain = baseEntropy - 
          (leftWeight * this.calculateEntropy(leftLabels) +
           rightWeight * this.calculateEntropy(rightLabels));
        
        if (gain > bestGain) {
          bestGain = gain;
          bestFeatureIdx = featureIdx;
          bestThreshold = threshold;
        }
      }
    }
    
    return { featureIdx: bestFeatureIdx, threshold: bestThreshold, gain: bestGain };
  }

  private calculateEntropy(labels: Signal[]): number {
    const counts = { BUY: 0, SELL: 0, HOLD: 0 };
    labels.forEach(label => counts[label]++);
    
    let entropy = 0;
    const total = labels.length;
    
    Object.values(counts).forEach(count => {
      if (count > 0) {
        const p = count / total;
        entropy -= p * Math.log2(p);
      }
    });
    
    return entropy;
  }

  private splitLabels(features: number[][], labels: Signal[], featureIdx: number, threshold: number) {
    const leftLabels: Signal[] = [];
    const rightLabels: Signal[] = [];
    
    features.forEach((f, i) => {
      if (f[featureIdx] <= threshold) {
        leftLabels.push(labels[i]);
      } else {
        rightLabels.push(labels[i]);
      }
    });
    
    return { leftLabels, rightLabels };
  }

  private splitData(features: number[][], labels: Signal[], featureIdx: number, threshold: number) {
    const leftFeatures: number[][] = [];
    const leftLabels: Signal[] = [];
    const rightFeatures: number[][] = [];
    const rightLabels: Signal[] = [];
    
    features.forEach((f, i) => {
      if (f[featureIdx] <= threshold) {
        leftFeatures.push(f);
        leftLabels.push(labels[i]);
      } else {
        rightFeatures.push(f);
        rightLabels.push(labels[i]);
      }
    });
    
    return { leftFeatures, leftLabels, rightFeatures, rightLabels };
  }

  private predictNode(features: number[], node: TreeNode): Signal {
    if (node.prediction !== null) {
      return node.prediction;
    }
    
    if (features[node.featureIdx] <= node.threshold) {
      return this.predictNode(features, node.left!);
    } else {
      return this.predictNode(features, node.right!);
    }
  }
}

interface TreeNode {
  featureIdx: number;
  threshold: number;
  left: TreeNode | null;
  right: TreeNode | null;
  prediction: Signal | null;
}