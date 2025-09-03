import { initializeModels } from './initializer';

/**
 * Schedule periodic model retraining
 */
export function startModelRetraining() {
  // Retrain models daily at 2 AM
  const retrainHour = 2;
  
  const scheduleNextRetraining = () => {
    const now = new Date();
    const nextRun = new Date();
    
    nextRun.setHours(retrainHour, 0, 0, 0);
    
    // If it's already past 2 AM today, schedule for tomorrow
    if (now.getHours() >= retrainHour) {
      nextRun.setDate(nextRun.getDate() + 1);
    }
    
    const msUntilNextRun = nextRun.getTime() - now.getTime();
    
    console.log(`Next model retraining scheduled in ${Math.round(msUntilNextRun / 1000 / 60)} minutes`);
    
    setTimeout(async () => {
      console.log('Starting scheduled model retraining...');
      
      try {
        await initializeModels();
        console.log('Model retraining completed successfully');
      } catch (error) {
        console.error('Model retraining failed:', error);
      }
      
      // Schedule next retraining
      scheduleNextRetraining();
    }, msUntilNextRun);
  };
  
  scheduleNextRetraining();
}