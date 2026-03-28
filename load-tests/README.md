# SubStream Protocol Load Testing Suite

This load testing suite simulates viral moments where a creator with millions of followers shares their SubStream link, resulting in massive concurrent user traffic. The tests identify bottlenecks in Redis cache, Horizon RPC connections, and other critical system components before they impact real users.

## 🎯 Test Scenarios

### 1. SIWS Login Stress Test (`siws-login-stress.js`)
- **Purpose**: Simulate 50,000 concurrent Sign-In with Stellar (SIWS) login attempts
- **Duration**: 60 seconds with 30-second ramp-up
- **Key Metrics**:
  - Login success rate
  - Authentication response times
  - Stellar RPC error rates
  - Redis cache performance
  - Rate limiting effectiveness

### 2. Stream Start Stress Test (`stream-start-stress.js`)
- **Purpose**: Simulate 10,000 concurrent stream start requests
- **Duration**: 60 seconds with 30-second ramp-up
- **Key Metrics**:
  - Stream creation success rate
  - CDN token generation performance
  - Video processing queue times
  - Storage service errors
  - Notification system performance

### 3. Combined Viral Moment Simulation (`viral-moment-simulation.js`)
- **Purpose**: Full viral moment simulation with mixed user behaviors
- **Duration**: 60 seconds sustained peak load
- **User Behaviors**:
  - 70% attempt login
  - 30% of successful logins start streams
  - 20% access existing streams
  - 10% check creator stats

## 🚀 Quick Start

### Prerequisites
```bash
# Install k6 load testing tool
# macOS
brew install k6

# Ubuntu/Debian
sudo apt-get install k6

# Download from https://k6.io/docs/getting-started/installation/
```

### Running Tests

#### Option 1: Run All Tests
```bash
chmod +x run-load-tests.sh
./run-load-tests.sh
```

#### Option 2: Run Individual Tests
```bash
# SIWS Login Test (50,000 concurrent logins)
./run-load-tests.sh login

# Stream Start Test (10,000 concurrent streams)
./run-load-tests.sh stream

# Combined Viral Moment Simulation
./run-load-tests.sh viral
```

#### Option 3: Manual k6 Execution
```bash
# Set environment variables
export BASE_URL=http://localhost:3000
export TEST_DURATION=60s
export MAX_CONCURRENT_USERS=50000

# Run individual test
k6 run load-tests/siws-login-stress.js

# Run with JSON output
k6 run --out json=results.json load-tests/viral-moment-simulation.js
```

## ⚙️ Configuration

### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `BASE_URL` | `http://localhost:3000` | Backend API URL |
| `TEST_DURATION` | `60s` | Test duration |
| `RAMP_UP_TIME` | `30s` | Ramp up time |
| `MAX_CONCURRENT_USERS` | `50000` | Maximum concurrent users |
| `STREAM_START_RATE` | `10000` | Stream start rate |
| `RESULTS_DIR` | `./load-test-results` | Results output directory |

### Custom Test Scenarios

```bash
# Custom duration and user count
TEST_DURATION=120s MAX_CONCURRENT_USERS=100000 ./run-load-tests.sh

# Different backend environment
BASE_URL=https://api.staging.substream.app ./run-load-tests.sh

# Focus on specific bottleneck
MAX_CONCURRENT_USERS=20000 ./run-load-tests.sh login
```

## 📊 Metrics and Analysis

### Key Performance Indicators

#### Response Time Thresholds
- **SIWS Login**: 95th percentile < 2.5s
- **Stream Start**: 95th percentile < 5s
- **Token Validation**: 95th percentile < 1s

#### Success Rate Targets
- **SIWS Login**: > 85% success rate
- **Stream Start**: > 80% success rate
- **Overall HTTP**: < 15% failure rate

#### Error Rate Monitoring
- **Stellar RPC Errors**: < 100 total
- **Redis Cache Errors**: < 50 total
- **Rate Limit Errors**: < 500 total

### Bottleneck Identification

The tests automatically categorize errors to identify specific bottlenecks:

#### Redis Cache Issues
```bash
# Monitor during test
redis-cli monitor
redis-cli info memory
redis-cli info stats
```

#### Horizon RPC Performance
```bash
# Check RPC endpoint health
curl -X POST https://horizon.stellar.org/accounts/GABC... -H "Content-Type: application/json"

# Monitor connection pools
netstat -an | grep :8000
```

#### Database Performance
```bash
# Monitor SQLite performance
sqlite3 data/substream-protocol.sqlite "EXPLAIN QUERY PLAN SELECT * FROM subscriptions WHERE creator_id = ?"
```

## 📈 Performance Optimization Guide

### Based on Test Results

#### High Stellar RPC Errors
- **Cause**: Horizon rate limiting or connection pool exhaustion
- **Solution**: 
  - Implement connection pooling
  - Add request queuing
  - Use multiple Horizon endpoints
  - Cache account data

#### High Redis Cache Errors
- **Cause**: Memory exhaustion or connection limits
- **Solution**:
  - Increase Redis memory allocation
  - Implement cache eviction policies
  - Add Redis clustering
  - Optimize cache key patterns

#### Slow Stream Start Times
- **Cause**: Database locks or synchronous operations
- **Solution**:
  - Implement async stream creation
  - Optimize database indexes
  - Add stream creation queues
  - Reduce synchronous validations

#### CDN Token Generation Bottlenecks
- **Cause**: Token service CPU or memory constraints
- **Solution**:
  - Implement token caching
  - Use JWT with longer expiration
  - Pre-generate tokens for popular content
  - Distribute token generation

## 🔧 Test Customization

### Adding New Test Scenarios

1. Create new test file in `load-tests/` directory
2. Use existing tests as templates
3. Add custom metrics for your scenario
4. Update `run-load-tests.sh` to include new test

Example:
```javascript
// load-tests/custom-test.js
import http from 'k6/http';
import { check } from 'k6';

export default function() {
  const response = http.get('http://localhost:3000/api/custom');
  check(response, {
    'custom test status is 200': (r) => r.status === 200,
  });
}
```

### Custom Metrics

```javascript
import { Rate, Trend } from 'k6/metrics';

const customSuccessRate = new Rate('custom_success_rate');
const customResponseTime = new Trend('custom_response_time');

// In your test function
const success = check(response, {
  'status is 200': (r) => r.status === 200,
});

if (success) {
  customSuccessRate.add(1);
  customResponseTime.add(response.timings.duration);
}
```

## 📋 Test Results Analysis

### Automated Report Generation

The test runner automatically generates HTML reports with:
- Key performance metrics
- Response time percentiles
- Error breakdowns
- Performance recommendations

### Manual Analysis

```bash
# Convert JSON results to CSV
k6 run --out json=results.json load-tests/siws-login-stress.js
# Use your preferred analysis tool on results.json

# Generate HTML summary
k6 run --out json=results.json load-tests/viral-moment-simulation.js
# HTML report automatically generated in RESULTS_DIR
```

### Performance Regression Detection

```bash
# Baseline test
./run-load-tests.sh
mv load-test-results baseline-results

# After changes
./run-load-tests.sh
diff -r baseline-results load-test-results
```

## 🚨 Troubleshooting

### Common Issues

#### k6 Installation Problems
```bash
# Verify installation
k6 version

# Alternative installation methods
# Docker
docker pull loadimpact/k6
docker run -i loadimpact/k6 run --out json=results.json - <load-tests/siws-login-stress.js
```

#### Backend Not Running
```bash
# Check backend health
curl http://localhost:3000/health

# Start backend
npm start
# or
npm run dev
```

#### Connection Refused Errors
```bash
# Check port availability
netstat -an | grep :3000

# Verify BASE_URL
export BASE_URL=http://localhost:8080
```

#### High Memory Usage
```bash
# Reduce concurrent users
export MAX_CONCURRENT_USERS=10000

# Increase system memory
# or use distributed testing with multiple k6 instances
```

## 📚 Additional Resources

- [k6 Documentation](https://k6.io/docs/)
- [Stellar Horizon API](https://developers.stellar.org/api/horizon/)
- [Redis Performance Tuning](https://redis.io/topics/memory-optimization)
- [SQLite Performance](https://www.sqlite.org/optoverview.html)

## 🤝 Contributing

When adding new test scenarios:
1. Follow existing naming conventions
2. Add comprehensive error categorization
3. Include performance thresholds
4. Update documentation
5. Add test to the main runner script

## 📞 Support

For questions about the load testing suite:
1. Check this README first
2. Review test logs and error messages
3. Monitor system resources during tests
4. Consult the k6 documentation for advanced features

---

**Remember**: These tests simulate extreme viral moment conditions. Some failures are expected under maximum load. Focus on identifying bottlenecks and improving system resilience rather than achieving 100% success rates.
