import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend, Counter } from 'k6/metrics';

// Custom metrics for SIWS login analysis
const loginSuccessRate = new Rate('siws_login_success_rate');
const loginFailureRate = new Rate('siws_login_failure_rate');
const loginResponseTime = new Trend('siws_login_response_time');
const authVerificationTime = new Trend('auth_verification_time');
const stellarRpcErrors = new Counter('stellar_rpc_errors');
const redisCacheErrors = new Counter('redis_cache_errors');
const rateLimitErrors = new Counter('rate_limit_errors');
const databaseConnectionErrors = new Counter('database_connection_errors');

// Test configuration
const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';
const CONCURRENT_USERS = __ENV.CONCURRENT_USERS || '50000';
const TEST_DURATION = __ENV.TEST_DURATION || '60s';
const RAMP_UP_TIME = __ENV.RAMP_UP_TIME || '30s';

// Generate realistic Stellar wallet addresses
const WALLETS = Array.from({ length: 100000 }, (_, i) => {
  const publicKey = 'G'.padEnd(56, 'A') + i.toString().padStart(8, '0');
  return publicKey.slice(0, 56);
});

// Helper functions
function generateRandomWallet() {
  return WALLETS[Math.floor(Math.random() * WALLETS.length)];
}

function generateSIWSPayload(walletAddress) {
  const timestamp = Date.now();
  const nonce = Math.random().toString(36).substring(2, 15);
  
  const message = `${BASE_URL} wants you to sign in with your Stellar account:
${walletAddress}

URI: ${BASE_URL}
Version: 1
Chain ID: 1
Nonce: ${nonce}
Issued At: ${new Date(timestamp).toISOString()}
Expiration Time: ${new Date(timestamp + 300000).toISOString()}`;

  return {
    walletAddress,
    message,
    signature: `mock_signature_${nonce}_${walletAddress.slice(-8)}`,
    domain: BASE_URL.replace(/^https?:\/\//, ''),
    issuedAt: new Date(timestamp).toISOString(),
    expirationTime: new Date(timestamp + 300000).toISOString()
  };
}

// SIWS Login function with detailed error tracking
export function siwsLogin() {
  const walletAddress = generateRandomWallet();
  const payload = generateSIWSPayload(walletAddress);
  
  const startTime = Date.now();
  const response = http.post(`${BASE_URL}/api/auth/siws`, JSON.stringify(payload), {
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'k6-siws-load-test',
      'X-Forwarded-For': `${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}`
    },
    timeout: '10s'
  });
  
  const responseTime = Date.now() - startTime;
  loginResponseTime.add(responseTime);
  
  const success = check(response, {
    'login status is 200': (r) => r.status === 200,
    'login response time < 3s': (r) => responseTime < 3000,
    'login has JWT token': (r) => r.json('token') !== undefined && r.json('token').length > 100,
    'login has user data': (r) => r.json('user') !== undefined,
    'login has wallet address': (r) => r.json('user.walletAddress') === walletAddress,
    'token is Bearer type': (r) => r.json('tokenType') === 'Bearer',
    'token has expiration': (r) => r.json('expiresIn') !== undefined
  });
  
  if (success) {
    loginSuccessRate.add(1);
    
    // Test token validation endpoint
    const token = response.json('token');
    const validationStartTime = Date.now();
    const validationResponse = http.post(`${BASE_URL}/api/auth/validate`, JSON.stringify({ token }), {
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'k6-siws-load-test'
      },
      timeout: '5s'
    });
    
    const validationTime = Date.now() - validationStartTime;
    authVerificationTime.add(validationTime);
    
    check(validationResponse, {
      'token validation status is 200': (r) => r.status === 200,
      'token validation time < 1s': (r) => validationTime < 1000,
      'token is valid': (r) => r.json('valid') === true
    });
    
    return token;
  } else {
    loginFailureRate.add(1);
    
    // Detailed error categorization for bottleneck identification
    if (response.status >= 500) {
      const responseBody = response.body.toLowerCase();
      
      if (responseBody.includes('stellar') || responseBody.includes('horizon') || responseBody.includes('rpc')) {
        stellarRpcErrors.add(1);
        console.error(`Stellar RPC Error: ${response.status} - ${responseBody.substring(0, 200)}`);
      } else if (responseBody.includes('redis') || responseBody.includes('cache')) {
        redisCacheErrors.add(1);
        console.error(`Redis Cache Error: ${response.status} - ${responseBody.substring(0, 200)}`);
      } else if (responseBody.includes('rate limit') || responseBody.includes('too many requests')) {
        rateLimitErrors.add(1);
        console.error(`Rate Limit Error: ${response.status} - ${responseBody.substring(0, 200)}`);
      } else if (responseBody.includes('database') || responseBody.includes('connection') || responseBody.includes('timeout')) {
        databaseConnectionErrors.add(1);
        console.error(`Database Connection Error: ${response.status} - ${responseBody.substring(0, 200)}`);
      } else {
        console.error(`Unknown Server Error: ${response.status} - ${responseBody.substring(0, 200)}`);
      }
    } else if (response.status === 429) {
      rateLimitErrors.add(1);
    } else if (response.status >= 400) {
      console.error(`Client Error: ${response.status} - ${response.body.substring(0, 200)}`);
    }
    
    return null;
  }
}

// Test options for 50,000 concurrent SIWS logins
export const options = {
  stages: [
    // Gradual ramp up to simulate viral tweet spread
    { duration: '10s', target: 5000 },   // 5k users
    { duration: '10s', target: 15000 },  // 15k users
    { duration: '10s', target: 30000 },  // 30k users
    { duration: '10s', target: 45000 },  // 45k users
    { duration: '10s', target: 50000 },  // 50k users - peak
    
    // Sustained peak load
    { duration: '30s', target: 50000 },  // Hold at 50k for 30 seconds
    
    // Gradual ramp down
    { duration: '10s', target: 25000 },  // 25k users
    { duration: '10s', target: 0 },      // 0 users
  ],
  thresholds: {
    http_req_duration: ['p(50)<1000', 'p(95)<3000', 'p(99)<5000'], // Response time thresholds
    http_req_failed: ['rate<0.15'], // Less than 15% failures acceptable
    siws_login_success_rate: ['rate>0.85'], // 85% success rate target
    siws_login_response_time: ['p(95)<2500'], // 95% under 2.5s
    auth_verification_time: ['p(95)<1000'], // Token validation under 1s
    stellar_rpc_errors: ['count<100'], // Stellar RPC errors under 100
    redis_cache_errors: ['count<50'], // Redis errors under 50
    rate_limit_errors: ['count<500'], // Rate limit errors under 500
  },
  discardResponseBodies: true,
  noConnectionReuse: false,
  userAgent: 'k6-siws-viral-test'
};

export function setup() {
  console.log(`Starting SIWS Login Load Test:`);
  console.log(`- Target concurrent users: ${CONCURRENT_USERS}`);
  console.log(`- Test duration: ${TEST_DURATION}`);
  console.log(`- Ramp up time: ${RAMP_UP_TIME}`);
  console.log(`- Base URL: ${BASE_URL}`);
  console.log(`- Total wallet addresses: ${WALLETS.length}`);
  
  return {
    startTime: Date.now(),
    successfulLogins: 0,
    failedLogins: 0
  };
}

export default function(data) {
  const token = siwsLogin();
  
  if (token) {
    data.successfulLogins++;
  } else {
    data.failedLogins++;
  }
  
  // Simulate realistic user behavior - small delay between requests
  sleep(Math.random() * 0.5 + 0.1); // 100ms - 600ms
}

export function teardown(data) {
  const endTime = Date.now();
  const totalDuration = endTime - data.startTime;
  const totalRequests = data.successfulLogins + data.failedLogins;
  
  console.log(`\n=== SIWS Login Load Test Results ===`);
  console.log(`Total Duration: ${totalDuration}ms`);
  console.log(`Total Requests: ${totalRequests}`);
  console.log(`Successful Logins: ${data.successfulLogins} (${((data.successfulLogins / totalRequests) * 100).toFixed(2)}%)`);
  console.log(`Failed Logins: ${data.failedLogins} (${((data.failedLogins / totalRequests) * 100).toFixed(2)}%)`);
  console.log(`Login Success Rate: ${(loginSuccessRate.rate * 100).toFixed(2)}%`);
  console.log(`Average Login Response Time: ${loginResponseTime.avg.toFixed(2)}ms`);
  console.log(`95th Percentile Response Time: ${loginResponseTime['p(95)'].toFixed(2)}ms`);
  console.log(`99th Percentile Response Time: ${loginResponseTime['p(99)'].toFixed(2)}ms`);
  console.log(`Average Auth Verification Time: ${authVerificationTime.avg.toFixed(2)}ms`);
  console.log(`\n=== Error Breakdown ===`);
  console.log(`Stellar RPC Errors: ${stellarRpcErrors.count}`);
  console.log(`Redis Cache Errors: ${redisCacheErrors.count}`);
  console.log(`Rate Limit Errors: ${rateLimitErrors.count}`);
  console.log(`Database Connection Errors: ${databaseConnectionErrors.count}`);
  
  // Performance analysis
  if (stellarRpcErrors.count > 100) {
    console.log(`⚠️  HIGH STELLAR RPC ERRORS - Horizon may be a bottleneck`);
  }
  if (redisCacheErrors.count > 50) {
    console.log(`⚠️  HIGH REDIS ERRORS - Cache layer may be overwhelmed`);
  }
  if (rateLimitErrors.count > 500) {
    console.log(`⚠️  HIGH RATE LIMIT ERRORS - Rate limiting may be too aggressive`);
  }
  if (loginResponseTime['p(95)'] > 3000) {
    console.log(`⚠️  HIGH RESPONSE TIMES - System under significant load`);
  }
}
