import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend, Counter } from 'k6/metrics';

// Custom metrics for detailed analysis
const loginSuccessRate = new Rate('login_success_rate');
const loginFailureRate = new Rate('login_failure_rate');
const streamStartSuccessRate = new Rate('stream_start_success_rate');
const streamStartFailureRate = new Rate('stream_start_failure_rate');
const loginResponseTime = new Trend('login_response_time');
const streamStartResponseTime = new Trend('stream_start_response_time');
const redisErrors = new Counter('redis_errors');
const horizonErrors = new Counter('horizon_errors');
const databaseErrors = new Counter('database_errors');

// Test configuration
const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';
const TEST_DURATION = __ENV.TEST_DURATION || '60s';
const RAMP_UP_TIME = __ENV.RAMP_UP_TIME || '10s';
const MAX_CONCURRENT_USERS = __ENV.MAX_CONCURRENT_USERS || '50000';
const STREAM_START_RATE = __ENV.STREAM_START_RATE || '10000';

// Test data
const CREATORS = [
  'creator-1',
  'creator-2', 
  'creator-3',
  'creator-4',
  'creator-5'
];

const WALLETS = Array.from({ length: 100000 }, (_, i) => 
  `G${i.toString().padStart(55, 'A')}`
);

// Helper functions
function generateRandomWallet() {
  return WALLETS[Math.floor(Math.random() * WALLETS.length)];
}

function generateRandomCreator() {
  return CREATORS[Math.floor(Math.random() * CREATORS.length)];
}

function generateSIWSPayload(walletAddress) {
  const timestamp = Date.now();
  const message = `${BASE_URL} wants you to sign in with your Stellar account:
${walletAddress}

URI: ${BASE_URL}
Version: 1
Chain ID: 1
Nonce: ${timestamp}
Issued At: ${new Date(timestamp).toISOString()}`;

  return {
    walletAddress,
    message,
    signature: `mock_signature_${timestamp}_${walletAddress.slice(-8)}`
  };
}

function generateStreamStartPayload(creatorId, walletAddress) {
  return {
    creatorId,
    streamTitle: `Viral Stream ${Date.now()}`,
    streamDescription: 'Testing viral moment load',
    visibility: 'public',
    tags: ['viral', 'test', 'load-test']
  };
}

// SIWS Login test
export function siwsLoginTest() {
  const walletAddress = generateRandomWallet();
  const payload = generateSIWSPayload(walletAddress);
  
  const startTime = Date.now();
  const response = http.post(`${BASE_URL}/api/auth/siws`, JSON.stringify(payload), {
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'k6-load-test'
    },
    timeout: '10s'
  });
  
  const responseTime = Date.now() - startTime;
  loginResponseTime.add(responseTime);
  
  const success = check(response, {
    'login status is 200': (r) => r.status === 200,
    'login response time < 2s': (r) => responseTime < 2000,
    'login has token': (r) => r.json('token') !== undefined,
    'login has user data': (r) => r.json('user') !== undefined
  });
  
  if (success) {
    loginSuccessRate.add(1);
    return response.json('token');
  } else {
    loginFailureRate.add(1);
    
    // Categorize errors for bottleneck analysis
    if (response.status >= 500) {
      if (response.body.includes('redis') || response.body.includes('cache')) {
        redisErrors.add(1);
      } else if (response.body.includes('horizon') || response.body.includes('stellar')) {
        horizonErrors.add(1);
      } else if (response.body.includes('database') || response.body.includes('sql')) {
        databaseErrors.add(1);
      }
    }
    
    return null;
  }
}

// Stream start test
export function streamStartTest(authToken) {
  if (!authToken) return null;
  
  const creatorId = generateRandomCreator();
  const walletAddress = generateRandomWallet();
  const payload = generateStreamStartPayload(creatorId, walletAddress);
  
  const startTime = Date.now();
  const response = http.post(`${BASE_URL}/api/streams/start`, JSON.stringify(payload), {
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${authToken}`,
      'User-Agent': 'k6-load-test'
    },
    timeout: '15s'
  });
  
  const responseTime = Date.now() - startTime;
  streamStartResponseTime.add(responseTime);
  
  const success = check(response, {
    'stream start status is 200': (r) => r.status === 200,
    'stream start response time < 5s': (r) => responseTime < 5000,
    'stream has ID': (r) => r.json('streamId') !== undefined,
    'stream has URL': (r) => r.json('streamUrl') !== undefined
  });
  
  if (success) {
    streamStartSuccessRate.add(1);
    return response.json('streamId');
  } else {
    streamStartFailureRate.add(1);
    
    // Categorize errors for bottleneck analysis
    if (response.status >= 500) {
      if (response.body.includes('redis') || response.body.includes('cache')) {
        redisErrors.add(1);
      } else if (response.body.includes('horizon') || response.body.includes('stellar')) {
        horizonErrors.add(1);
      } else if (response.body.includes('database') || response.body.includes('sql')) {
        databaseErrors.add(1);
      }
    }
    
    return null;
  }
}

// Main viral moment simulation
export const options = {
  stages: [
    // Ramp up phase - simulate viral tweet going out
    { duration: RAMP_UP_TIME, target: parseInt(MAX_CONCURRENT_USERS) * 0.1 }, // 10% of max
    { duration: RAMP_UP_TIME, target: parseInt(MAX_CONCURRENT_USERS) * 0.3 }, // 30% of max
    { duration: RAMP_UP_TIME, target: parseInt(MAX_CONCURRENT_USERS) * 0.6 }, // 60% of max
    { duration: RAMP_UP_TIME, target: parseInt(MAX_CONCURRENT_USERS) * 0.9 }, // 90% of max
    { duration: RAMP_UP_TIME, target: parseInt(MAX_CONCURRENT_USERS) }, // Full capacity
    
    // Sustained load - peak viral moment
    { duration: TEST_DURATION, target: parseInt(MAX_CONCURRENT_USERS) },
    
    // Ramp down - viral moment subsiding
    { duration: RAMP_UP_TIME, target: parseInt(MAX_CONCURRENT_USERS) * 0.5 },
    { duration: RAMP_UP_TIME, target: 0 }
  ],
  thresholds: {
    http_req_duration: ['p(95)<2000', 'p(99)<5000'], // 95% under 2s, 99% under 5s
    http_req_failed: ['rate<0.1'], // Less than 10% failures
    login_success_rate: ['rate>0.9'], // 90% login success rate
    stream_start_success_rate: ['rate>0.8'], // 80% stream start success rate
    login_response_time: ['p(95)<1500'],
    stream_start_response_time: ['p(95)<3000']
  },
  discardResponseBodies: true, // Reduce memory usage
  noConnectionReuse: false, // Allow connection reuse
  userAgent: 'k6-viral-moment-test'
};

export function setup() {
  console.log(`Starting viral moment load test:`);
  console.log(`- Base URL: ${BASE_URL}`);
  console.log(`- Max concurrent users: ${MAX_CONCURRENT_USERS}`);
  console.log(`- Test duration: ${TEST_DURATION}`);
  console.log(`- Stream start target: ${STREAM_START_RATE}`);
  console.log(`- Ramp up time: ${RAMP_UP_TIME}`);
  
  return {
    startTime: Date.now()
  };
}

export default function(data) {
  // Simulate user behavior during viral moment
  const random = Math.random();
  
  if (random < 0.7) {
    // 70% of users attempt login
    const authToken = siwsLoginTest();
    
    if (authToken && Math.random() < 0.3) {
      // 30% of successful logins attempt to start a stream
      streamStartTest(authToken);
    }
  } else if (random < 0.9) {
    // 20% of users directly try to access streams
    const creatorId = generateRandomCreator();
    const response = http.get(`${BASE_URL}/api/streams/${creatorId}`, {
      headers: {
        'User-Agent': 'k6-load-test'
      },
      timeout: '5s'
    });
    
    check(response, {
      'stream access status is 200': (r) => r.status === 200,
      'stream access response time < 1s': (r) => r.timings.duration < 1000
    });
  } else {
    // 10% of users check creator stats
    const creatorId = generateRandomCreator();
    const response = http.get(`${BASE_URL}/api/creator/${creatorId}/stats`, {
      headers: {
        'User-Agent': 'k6-load-test'
      },
      timeout: '3s'
    });
    
    check(response, {
      'stats status is 200': (r) => r.status === 200,
      'stats response time < 500ms': (r) => r.timings.duration < 500
    });
  }
  
  // Simulate realistic user think time
  sleep(Math.random() * 2 + 1); // 1-3 seconds
}

export function teardown(data) {
  const endTime = Date.now();
  const totalDuration = endTime - data.startTime;
  
  console.log(`Viral moment load test completed:`);
  console.log(`- Total duration: ${totalDuration}ms`);
  console.log(`- Login success rate: ${(loginSuccessRate.rate * 100).toFixed(2)}%`);
  console.log(`- Stream start success rate: ${(streamStartSuccessRate.rate * 100).toFixed(2)}%`);
  console.log(`- Redis errors: ${redisErrors.count}`);
  console.log(`- Horizon errors: ${horizonErrors.count}`);
  console.log(`- Database errors: ${databaseErrors.count}`);
  console.log(`- Avg login response time: ${loginResponseTime.avg.toFixed(2)}ms`);
  console.log(`- Avg stream start response time: ${streamStartResponseTime.avg.toFixed(2)}ms`);
}
