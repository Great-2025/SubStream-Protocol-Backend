import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend, Counter } from 'k6/metrics';

// Custom metrics for stream start analysis
const streamStartSuccessRate = new Rate('stream_start_success_rate');
const streamStartFailureRate = new Rate('stream_start_failure_rate');
const streamStartResponseTime = new Trend('stream_start_response_time');
const streamCreationTime = new Trend('stream_creation_time');
const cdnTokenGenerationTime = new Trend('cdn_token_generation_time');
const videoProcessingQueueTime = new Trend('video_processing_queue_time');
const transcodingServiceErrors = new Counter('transcoding_service_errors');
const storageServiceErrors = new Counter('storage_service_errors');
const notificationServiceErrors = new Counter('notification_service_errors');
const databaseErrors = new Counter('stream_database_errors');

// Test configuration
const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';
const CONCURRENT_STREAMS = __ENV.CONCURRENT_STREAMS || '10000';
const TEST_DURATION = __ENV.TEST_DURATION || '60s';
const RAMP_UP_TIME = __ENV.RAMP_UP_TIME || '30s';

// Test data
const CREATORS = Array.from({ length: 1000 }, (_, i) => `creator-${i + 1}`);
const AUTH_TOKENS = Array.from({ length: 10000 }, (_, i) => 
  `mock_jwt_token_${i}_${Date.now()}`
);

// Stream content templates
const STREAM_TEMPLATES = [
  {
    title: "Breaking: Major Announcement!",
    description: "Live coverage of breaking news and updates",
    tags: ["breaking", "news", "live"]
  },
  {
    title: "Exclusive Interview Session",
    description: "Join us for an exclusive interview with special guests",
    tags: ["interview", "exclusive", "talk"]
  },
  {
    title: "Gaming Marathon - Day 1",
    description: "24-hour gaming marathon starting now!",
    tags: ["gaming", "marathon", "live"]
  },
  {
    title: "Tech Product Launch",
    description: "Live unveiling of our latest technology products",
    tags: ["tech", "launch", "product"]
  },
  {
    title: "Music Performance Live",
    description: "Exclusive live music performance and Q&A",
    tags: ["music", "performance", "live"]
  }
];

// Helper functions
function generateRandomCreator() {
  return CREATORS[Math.floor(Math.random() * CREATORS.length)];
}

function generateRandomAuthToken() {
  return AUTH_TOKENS[Math.floor(Math.random() * AUTH_TOKENS.length)];
}

function generateStreamPayload() {
  const template = STREAM_TEMPLATES[Math.floor(Math.random() * STREAM_TEMPLATES.length)];
  const creatorId = generateRandomCreator();
  
  return {
    creatorId,
    title: `${template.title} - ${Date.now()}`,
    description: template.description,
    visibility: 'public',
    tags: [...template.tags, 'viral-test', `creator-${creatorId.split('-')[1]}`],
    scheduledStartTime: new Date().toISOString(),
    maxDuration: 3600, // 1 hour
    quality: '1080p',
    enableChat: true,
    enableDonations: true,
    enableRecording: true
  };
}

// Stream start function with detailed monitoring
export function startStream() {
  const authToken = generateRandomAuthToken();
  const payload = generateStreamPayload();
  
  const startTime = Date.now();
  const response = http.post(`${BASE_URL}/api/streams/start`, JSON.stringify(payload), {
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${authToken}`,
      'User-Agent': 'k6-stream-load-test',
      'X-Forwarded-For': `${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}`,
      'X-Creator-ID': payload.creatorId
    },
    timeout: '20s'
  });
  
  const responseTime = Date.now() - startTime;
  streamStartResponseTime.add(responseTime);
  
  const success = check(response, {
    'stream start status is 200': (r) => r.status === 200,
    'stream start response time < 5s': (r) => responseTime < 5000,
    'stream has ID': (r) => r.json('streamId') !== undefined,
    'stream has URL': (r) => r.json('streamUrl') !== undefined,
    'stream has CDN token': (r) => r.json('cdnToken') !== undefined,
    'stream has RTMP endpoint': (r) => r.json('rtmpEndpoint') !== undefined,
    'stream has playback URL': (r) => r.json('playbackUrl') !== undefined,
    'stream has chat enabled': (r) => r.json('enableChat') === payload.enableChat,
    'stream has correct visibility': (r) => r.json('visibility') === payload.visibility
  });
  
  if (success) {
    streamStartSuccessRate.add(1);
    streamCreationTime.add(responseTime);
    
    // Test CDN token generation
    const streamData = response.json();
    if (streamData.cdnToken) {
      const tokenGenStartTime = Date.now();
      const tokenValidationResponse = http.post(`${BASE_URL}/api/cdn/validate`, JSON.stringify({ 
        token: streamData.cdnToken,
        contentId: streamData.streamId 
      }), {
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'k6-stream-load-test'
        },
        timeout: '5s'
      });
      
      const tokenGenTime = Date.now() - tokenGenStartTime;
      cdnTokenGenerationTime.add(tokenGenTime);
      
      check(tokenValidationResponse, {
        'CDN token validation status is 200': (r) => r.status === 200,
        'CDN token validation time < 1s': (r) => tokenGenTime < 1000,
        'CDN token is valid': (r) => r.json('valid') === true
      });
    }
    
    // Test stream status check
    const statusCheckResponse = http.get(`${BASE_URL}/api/streams/${streamData.streamId}/status`, {
      headers: {
        'Authorization': `Bearer ${authToken}`,
        'User-Agent': 'k6-stream-load-test'
      },
      timeout: '3s'
    });
    
    check(statusCheckResponse, {
      'stream status check is 200': (r) => r.status === 200,
      'stream status is starting or live': (r) => ['starting', 'live'].includes(r.json('status'))
    });
    
    return streamData.streamId;
  } else {
    streamStartFailureRate.add(1);
    
    // Detailed error categorization
    if (response.status >= 500) {
      const responseBody = response.body.toLowerCase();
      
      if (responseBody.includes('transcod') || responseBody.includes('ffmpeg') || responseBody.includes('video')) {
        transcodingServiceErrors.add(1);
        console.error(`Transcoding Service Error: ${response.status} - ${responseBody.substring(0, 200)}`);
      } else if (responseBody.includes('storage') || responseBody.includes('s3') || responseBody.includes('upload')) {
        storageServiceErrors.add(1);
        console.error(`Storage Service Error: ${response.status} - ${responseBody.substring(0, 200)}`);
      } else if (responseBody.includes('notification') || responseBody.includes('email') || responseBody.includes('queue')) {
        notificationServiceErrors.add(1);
        console.error(`Notification Service Error: ${response.status} - ${responseBody.substring(0, 200)}`);
      } else if (responseBody.includes('database') || responseBody.includes('sql') || responseBody.includes('connection')) {
        databaseErrors.add(1);
        console.error(`Database Error: ${response.status} - ${responseBody.substring(0, 200)}`);
      } else {
        console.error(`Unknown Server Error: ${response.status} - ${responseBody.substring(0, 200)}`);
      }
    } else if (response.status === 429) {
      console.error(`Rate Limited: Too many stream start attempts`);
    } else if (response.status === 401) {
      console.error(`Authentication Failed: Invalid auth token`);
    } else if (response.status === 400) {
      console.error(`Bad Request: ${response.body.substring(0, 200)}`);
    }
    
    return null;
  }
}

// Test options for 10,000 concurrent stream starts
export const options = {
  stages: [
    // Gradual ramp up simulating stream start surge
    { duration: '10s', target: 1000 },   // 1k concurrent streams
    { duration: '10s', target: 3000 },   // 3k concurrent streams
    { duration: '10s', target: 6000 },   // 6k concurrent streams
    { duration: '10s', target: 8500 },   // 8.5k concurrent streams
    { duration: '10s', target: 10000 },  // 10k concurrent streams - peak
    
    // Sustained peak load
    { duration: '30s', target: 10000 },  // Hold at 10k for 30 seconds
    
    // Gradual ramp down
    { duration: '10s', target: 5000 },   // 5k concurrent streams
    { duration: '10s', target: 0 },      // 0 concurrent streams
  ],
  thresholds: {
    http_req_duration: ['p(50)<2000', 'p(95)<5000', 'p(99)<8000'], // Response time thresholds
    http_req_failed: ['rate<0.2'], // Less than 20% failures acceptable for complex operation
    stream_start_success_rate: ['rate>0.8'], // 80% success rate target
    stream_start_response_time: ['p(95)<5000'], // 95% under 5s
    stream_creation_time: ['p(95)<4000'], // Stream creation under 4s
    cdn_token_generation_time: ['p(95)<1500'], // CDN token generation under 1.5s
    transcoding_service_errors: ['count<200'], // Transcoding errors under 200
    storage_service_errors: ['count<100'], // Storage errors under 100
    notification_service_errors: ['count<50'], // Notification errors under 50
  },
  discardResponseBodies: true,
  noConnectionReuse: false,
  userAgent: 'k6-stream-viral-test'
};

export function setup() {
  console.log(`Starting Stream Start Load Test:`);
  console.log(`- Target concurrent streams: ${CONCURRENT_STREAMS}`);
  console.log(`- Test duration: ${TEST_DURATION}`);
  console.log(`- Ramp up time: ${RAMP_UP_TIME}`);
  console.log(`- Base URL: ${BASE_URL}`);
  console.log(`- Total creators: ${CREATORS.length}`);
  console.log(`- Total auth tokens: ${AUTH_TOKENS.length}`);
  console.log(`- Stream templates: ${STREAM_TEMPLATES.length}`);
  
  return {
    startTime: Date.now(),
    successfulStreams: 0,
    failedStreams: 0
  };
}

export default function(data) {
  const streamId = startStream();
  
  if (streamId) {
    data.successfulStreams++;
    
    // Simulate stream interaction - check status periodically
    if (Math.random() < 0.3) { // 30% of successful streams check status
      const authToken = generateRandomAuthToken();
      sleep(Math.random() * 2 + 1); // 1-3 seconds delay
      
      const statusResponse = http.get(`${BASE_URL}/api/streams/${streamId}/status`, {
        headers: {
          'Authorization': `Bearer ${authToken}`,
          'User-Agent': 'k6-stream-load-test'
        },
        timeout: '3s'
      });
      
      check(statusResponse, {
        'stream status check is 200': (r) => r.status === 200,
        'stream status is valid': (r) => ['starting', 'live', 'ready'].includes(r.json('status'))
      });
    }
  } else {
    data.failedStreams++;
  }
  
  // Simulate realistic stream start interval
  sleep(Math.random() * 1 + 0.5); // 500ms - 1.5s
}

export function teardown(data) {
  const endTime = Date.now();
  const totalDuration = endTime - data.startTime;
  const totalRequests = data.successfulStreams + data.failedStreams;
  
  console.log(`\n=== Stream Start Load Test Results ===`);
  console.log(`Total Duration: ${totalDuration}ms`);
  console.log(`Total Stream Start Requests: ${totalRequests}`);
  console.log(`Successful Streams: ${data.successfulStreams} (${((data.successfulStreams / totalRequests) * 100).toFixed(2)}%)`);
  console.log(`Failed Streams: ${data.failedStreams} (${((data.failedStreamss / totalRequests) * 100).toFixed(2)}%)`);
  console.log(`Stream Start Success Rate: ${(streamStartSuccessRate.rate * 100).toFixed(2)}%`);
  console.log(`Average Stream Start Response Time: ${streamStartResponseTime.avg.toFixed(2)}ms`);
  console.log(`95th Percentile Response Time: ${streamStartResponseTime['p(95)'].toFixed(2)}ms`);
  console.log(`99th Percentile Response Time: ${streamStartResponseTime['p(99)'].toFixed(2)}ms`);
  console.log(`Average Stream Creation Time: ${streamCreationTime.avg.toFixed(2)}ms`);
  console.log(`Average CDN Token Generation Time: ${cdnTokenGenerationTime.avg.toFixed(2)}ms`);
  console.log(`\n=== Error Breakdown ===`);
  console.log(`Transcoding Service Errors: ${transcodingServiceErrors.count}`);
  console.log(`Storage Service Errors: ${storageServiceErrors.count}`);
  console.log(`Notification Service Errors: ${notificationServiceErrors.count}`);
  console.log(`Database Errors: ${databaseErrors.count}`);
  
  // Performance analysis and bottleneck identification
  console.log(`\n=== Performance Analysis ===`);
  
  if (transcodingServiceErrors.count > 200) {
    console.log(`⚠️  HIGH TRANSCODING ERRORS - Video processing service may be overwhelmed`);
    console.log(`   Consider: Scaling transcoding workers, optimizing FFmpeg settings`);
  }
  
  if (storageServiceErrors.count > 100) {
    console.log(`⚠️  HIGH STORAGE ERRORS - S3/Storage service may be bottleneck`);
    console.log(`   Consider: Optimizing upload paths, increasing storage bandwidth`);
  }
  
  if (notificationServiceErrors.count > 50) {
    console.log(`⚠️  HIGH NOTIFICATION ERRORS - Notification queue may be backed up`);
    console.log(`   Consider: Scaling notification workers, optimizing queue processing`);
  }
  
  if (streamStartResponseTime['p(95)'] > 5000) {
    console.log(`⚠️  HIGH RESPONSE TIMES - Stream start process is slow`);
    console.log(`   Consider: Database optimization, reducing synchronous operations`);
  }
  
  if (cdnTokenGenerationTime.avg > 1000) {
    console.log(`⚠️  SLOW CDN TOKEN GENERATION - Token service may be bottleneck`);
    console.log(`   Consider: Caching tokens, optimizing token generation logic`);
  }
  
  const successRate = (data.successfulStreams / totalRequests) * 100;
  if (successRate < 80) {
    console.log(`⚠️  LOW SUCCESS RATE - System may be underprovisioned for viral load`);
    console.log(`   Consider: Horizontal scaling, load balancing, resource optimization`);
  } else {
    console.log(`✅ GOOD SUCCESS RATE - System handling viral load well`);
  }
  
  // Calculate recommended scaling
  const peakStreamsPerSecond = data.successfulStreams / (totalDuration / 1000);
  console.log(`\n=== Scaling Recommendations ===`);
  console.log(`Peak Stream Starts/sec: ${peakStreamsPerSecond.toFixed(2)}`);
  console.log(`Recommended Transcoding Workers: ${Math.ceil(peakStreamsPerSecond * 0.1)}`);
  console.log(`Recommended Storage Bandwidth: ${Math.ceil(peakStreamsPerSecond * 10)}MB/s`);
  console.log(`Recommended Database Connections: ${Math.ceil(peakStreamsPerSecond * 2)}`);
}
