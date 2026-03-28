#!/bin/bash

# SubStream Protocol Load Testing Suite
# Simulates viral moments with high concurrent user load

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Default configuration
BASE_URL="${BASE_URL:-http://localhost:3000}"
TEST_DURATION="${TEST_DURATION:-60s}"
RAMP_UP_TIME="${RAMP_UP_TIME:-30s}"
MAX_CONCURRENT_USERS="${MAX_CONCURRENT_USERS:-50000}"
STREAM_START_RATE="${STREAM_START_RATE:-10000}"
RESULTS_DIR="${RESULTS_DIR:-./load-test-results}"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")

# Create results directory
mkdir -p "$RESULTS_DIR"

# Function to print colored output
print_status() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

print_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Function to check if k6 is installed
check_k6() {
    if ! command -v k6 &> /dev/null; then
        print_error "k6 is not installed. Please install k6 first:"
        echo "  macOS: brew install k6"
        echo "  Ubuntu/Debian: sudo apt-get install k6"
        echo "  Or download from: https://k6.io/docs/getting-started/installation/"
        exit 1
    fi
}

# Function to check if the application is running
check_app_running() {
    print_status "Checking if SubStream backend is running at $BASE_URL..."
    
    if curl -s -o /dev/null -w "%{http_code}" "$BASE_URL/health" | grep -q "200\|404"; then
        print_success "Backend is running"
    else
        print_error "Backend is not running at $BASE_URL"
        print_warning "Please start the backend first: npm start"
        exit 1
    fi
}

# Function to run a specific test
run_test() {
    local test_name=$1
    local test_file=$2
    local output_file="$RESULTS_DIR/${test_name}_${TIMESTAMP}.json"
    
    print_status "Running $test_name test..."
    print_status "Configuration:"
    echo "  Base URL: $BASE_URL"
    echo "  Test Duration: $TEST_DURATION"
    echo "  Ramp Up Time: $RAMP_UP_TIME"
    echo "  Output: $output_file"
    
    # Set environment variables for k6
    export BASE_URL="$BASE_URL"
    export TEST_DURATION="$TEST_DURATION"
    export RAMP_UP_TIME="$RAMP_UP_TIME"
    export MAX_CONCURRENT_USERS="$MAX_CONCURRENT_USERS"
    export STREAM_START_RATE="$STREAM_START_RATE"
    
    # Run k6 test
    if k6 run --out json="$output_file" "$test_file"; then
        print_success "$test_name test completed successfully"
        return 0
    else
        print_error "$test_name test failed"
        return 1
    fi
}

# Function to generate HTML report
generate_report() {
    local test_name=$1
    local json_file="$RESULTS_DIR/${test_name}_${TIMESTAMP}.json"
    local html_file="$RESULTS_DIR/${test_name}_${TIMESTAMP}.html"
    
    print_status "Generating HTML report for $test_name..."
    
    # Simple HTML report generation (you can enhance this with proper charting)
    cat > "$html_file" << EOF
<!DOCTYPE html>
<html>
<head>
    <title>SubStream Load Test Report - $test_name</title>
    <style>
        body { font-family: Arial, sans-serif; margin: 20px; }
        .header { background: #f0f0f0; padding: 20px; border-radius: 5px; }
        .metrics { margin: 20px 0; }
        .metric { display: inline-block; margin: 10px; padding: 15px; background: #f9f9f9; border-radius: 5px; min-width: 200px; }
        .error { color: #d32f2f; }
        .success { color: #388e3c; }
        .warning { color: #f57c00; }
        table { width: 100%; border-collapse: collapse; margin: 20px 0; }
        th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
        th { background-color: #f2f2f2; }
    </style>
</head>
<body>
    <div class="header">
        <h1>SubStream Protocol Load Test Report</h1>
        <h2>$test_name</h2>
        <p>Generated: $(date)</p>
        <p>Test Duration: $TEST_DURATION</p>
        <p>Base URL: $BASE_URL</p>
    </div>
    
    <div class="metrics">
        <h3>Key Metrics</h3>
        <div id="metrics-container">
            <!-- Metrics will be populated by JavaScript -->
        </div>
    </div>
    
    <div>
        <h3>Test Configuration</h3>
        <table>
            <tr><th>Setting</th><th>Value</th></tr>
            <tr><td>Base URL</td><td>$BASE_URL</td></tr>
            <tr><td>Test Duration</td><td>$TEST_DURATION</td></tr>
            <tr><td>Ramp Up Time</td><td>$RAMP_UP_TIME</td></tr>
            <tr><td>Max Concurrent Users</td><td>$MAX_CONCURRENT_USERS</td></tr>
        </table>
    </div>
    
    <script>
        // Load and process JSON data
        fetch('$json_file')
            .then(response => response.json())
            .then(data => {
                const metrics = data.metrics || {};
                const container = document.getElementById('metrics-container');
                
                // Display key metrics
                const keyMetrics = [
                    { name: 'HTTP Requests', value: data.root_group?.metrics?.http_reqs?.count || 'N/A' },
                    { name: 'Request Rate', value: ((data.root_group?.metrics?.http_reqs?.rate || 0) * 60).toFixed(2) + '/min' },
                    { name: 'Avg Response Time', value: (data.root_group?.metrics?.http_req_duration?.avg || 0).toFixed(2) + 'ms' },
                    { name: '95th Percentile', value: (data.root_group?.metrics?.http_req_duration?.['p(95)'] || 0).toFixed(2) + 'ms' },
                    { name: 'Failure Rate', value: ((data.root_group?.metrics?.http_req_failed?.rate || 0) * 100).toFixed(2) + '%' }
                ];
                
                keyMetrics.forEach(metric => {
                    const div = document.createElement('div');
                    div.className = 'metric';
                    div.innerHTML = \`<strong>\${metric.name}:</strong> \${metric.value}\`;
                    container.appendChild(div);
                });
            })
            .catch(error => console.error('Error loading data:', error));
    </script>
</body>
</html>
EOF
    
    print_success "HTML report generated: $html_file"
}

# Function to run all tests
run_all_tests() {
    print_status "Starting SubStream Protocol Load Testing Suite"
    print_status "This will simulate viral moment scenarios with high concurrent load"
    
    local failed_tests=0
    
    # Test 1: SIWS Login Stress Test (50,000 concurrent logins)
    print_status "=== Test 1: SIWS Login Stress Test ==="
    if ! run_test "siws-login-stress" "./load-tests/siws-login-stress.js"; then
        ((failed_tests++))
    fi
    generate_report "siws-login-stress"
    
    echo ""
    
    # Test 2: Stream Start Stress Test (10,000 concurrent streams)
    print_status "=== Test 2: Stream Start Stress Test ==="
    if ! run_test "stream-start-stress" "./load-tests/stream-start-stress.js"; then
        ((failed_tests++))
    fi
    generate_report "stream-start-stress"
    
    echo ""
    
    # Test 3: Combined Viral Moment Simulation
    print_status "=== Test 3: Combined Viral Moment Simulation ==="
    if ! run_test "viral-moment-simulation" "./load-tests/viral-moment-simulation.js"; then
        ((failed_tests++))
    fi
    generate_report "viral-moment-simulation"
    
    echo ""
    
    # Summary
    print_status "=== Load Testing Suite Summary ==="
    if [ $failed_tests -eq 0 ]; then
        print_success "All tests completed successfully!"
        print_success "Results saved to: $RESULTS_DIR"
    else
        print_warning "$failed_tests test(s) failed"
        print_warning "Check the logs and reports for details"
    fi
    
    # Performance recommendations
    print_status "=== Performance Recommendations ==="
    echo "Based on the test results, consider the following optimizations:"
    echo "1. Monitor Redis cache hit rates and memory usage"
    echo "2. Check Horizon RPC connection pool utilization"
    echo "3. Analyze database query performance and connection limits"
    echo "4. Review CDN token generation bottlenecks"
    echo "5. Monitor video processing queue lengths"
    echo "6. Check rate limiter effectiveness"
}

# Function to run individual test
run_individual_test() {
    local test_type=$1
    
    case $test_type in
        "login")
            print_status "Running SIWS Login Stress Test only..."
            run_test "siws-login-stress" "./load-tests/siws-login-stress.js"
            generate_report "siws-login-stress"
            ;;
        "stream")
            print_status "Running Stream Start Stress Test only..."
            run_test "stream-start-stress" "./load-tests/stream-start-stress.js"
            generate_report "stream-start-stress"
            ;;
        "viral")
            print_status "Running Viral Moment Simulation only..."
            run_test "viral-moment-simulation" "./load-tests/viral-moment-simulation.js"
            generate_report "viral-moment-simulation"
            ;;
        *)
            print_error "Unknown test type: $test_type"
            echo "Available test types: login, stream, viral, all"
            exit 1
            ;;
    esac
}

# Function to show usage
show_usage() {
    echo "SubStream Protocol Load Testing Suite"
    echo ""
    echo "Usage: $0 [TEST_TYPE] [OPTIONS]"
    echo ""
    echo "Test Types:"
    echo "  login    - Run SIWS login stress test (50,000 concurrent logins)"
    echo "  stream   - Run stream start stress test (10,000 concurrent streams)"
    echo "  viral    - Run combined viral moment simulation"
    echo "  all      - Run all tests (default)"
    echo ""
    echo "Environment Variables:"
    echo "  BASE_URL              - Backend URL (default: http://localhost:3000)"
    echo "  TEST_DURATION         - Test duration (default: 60s)"
    echo "  RAMP_UP_TIME          - Ramp up time (default: 30s)"
    echo "  MAX_CONCURRENT_USERS  - Max concurrent users (default: 50000)"
    echo "  STREAM_START_RATE     - Stream start rate (default: 10000)"
    echo "  RESULTS_DIR           - Results directory (default: ./load-test-results)"
    echo ""
    echo "Examples:"
    echo "  $0                                    # Run all tests with defaults"
    echo "  $0 login                              # Run login test only"
    echo "  BASE_URL=http://localhost:8080 $0 all  # Custom backend URL"
    echo "  TEST_DURATION=120s $0 viral           # Longer test duration"
}

# Main script logic
main() {
    # Parse command line arguments
    case "${1:-all}" in
        "help"|"-h"|"--help")
            show_usage
            exit 0
            ;;
        "all")
            check_k6
            check_app_running
            run_all_tests
            ;;
        "login"|"stream"|"viral")
            check_k6
            check_app_running
            run_individual_test "$1"
            ;;
        *)
            print_error "Unknown option: $1"
            show_usage
            exit 1
            ;;
    esac
}

# Trap to handle script interruption
trap 'print_warning "Test interrupted by user"; exit 1' INT TERM

# Run main function
main "$@"
