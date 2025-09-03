const utils = require('@happetrade/shared-utils');
console.log('Available exports:', Object.keys(utils));
console.log('Logger available:', !!utils.logger);
console.log('Logger type:', typeof utils.logger);