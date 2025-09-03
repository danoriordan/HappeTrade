// Test script for admin API endpoints
const API_URL = "http://localhost:3000/api/v1";

async function testEndpoints() {
  console.log("Testing Admin API Endpoints...\n");

  const endpoints = [
    { name: "Dashboard Metrics", path: "/metrics/dashboard", method: "GET" },
    { name: "Revenue Data (30d)", path: "/metrics/revenue?period=30d", method: "GET" },
    { name: "Trading Volume", path: "/metrics/volume", method: "GET" },
    { name: "Strategy Distribution", path: "/metrics/strategies", method: "GET" },
    { name: "Recent Trade Cards", path: "/trade-cards/recent?limit=5", method: "GET" },
    { name: "System Alerts", path: "/alerts", method: "GET" }
  ];

  for (const endpoint of endpoints) {
    try {
      console.log(`Testing: ${endpoint.name}`);
      console.log(`${endpoint.method} ${API_URL}${endpoint.path}`);
      
      const response = await fetch(`${API_URL}${endpoint.path}`, {
        method: endpoint.method,
        headers: {
          "Content-Type": "application/json",
          // Add auth header if needed
          // "Authorization": "Bearer YOUR_TOKEN"
        }
      });

      const data = await response.json();
      
      if (response.ok) {
        console.log(`✅ Success (${response.status})`);
        console.log("Response:", JSON.stringify(data, null, 2).substring(0, 200) + "...\n");
      } else {
        console.log(`❌ Failed (${response.status})`);
        console.log("Error:", data.message || data.error || "Unknown error\n");
      }
    } catch (error) {
      console.log(`❌ Request failed: ${error.message}\n`);
    }
  }
}

testEndpoints().catch(console.error);