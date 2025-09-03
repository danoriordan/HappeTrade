# API Metrics Endpoints for Admin Dashboard

## Overview
These endpoints provide metrics and data for the admin dashboard. All endpoints require JWT authentication via Bearer token.

## Base URL
```
http://localhost:3000/api/v1
```

## Authentication
All endpoints require a Bearer token in the Authorization header:
```bash
Authorization: Bearer <JWT_TOKEN>
```

## Endpoints

### 1. Dashboard Metrics
**GET** `/metrics/dashboard`

Returns key performance metrics with trends for the dashboard overview.

**Response:**
```json
{
  "revenue": {
    "total": 12345.67,
    "change": 15.3,
    "trend": "up"
  },
  "activeUsers": {
    "total": 1284,
    "change": 12.5,
    "trend": "up"
  },
  "activeTrades": {
    "total": 42,
    "change": -2.4,
    "trend": "down"
  },
  "systemHealth": {
    "value": 98,
    "status": "healthy"
  }
}
```

### 2. Revenue Chart Data
**GET** `/metrics/revenue`

Returns time series data for revenue and profit charts.

**Query Parameters:**
- `period` (optional): Time period - `7d`, `30d`, `90d`, `1y` (default: `30d`)

**Response:**
```json
{
  "chartData": [
    {
      "date": "Jan",
      "revenue": 4000,
      "profit": 2400
    },
    {
      "date": "Feb",
      "revenue": 3000,
      "profit": 1398
    }
    // ... more data points
  ]
}
```

### 3. Trading Volume
**GET** `/metrics/volume`

Returns 24-hour trading volume broken down by hour.

**Response:**
```json
{
  "data": [
    {
      "hour": "08:00",
      "volume": 122319,
      "trades": 37
    },
    {
      "hour": "09:00",
      "volume": 113990,
      "trades": 36
    }
    // ... 24 hours of data
  ],
  "total24h": 2500000,
  "totalTrades24h": 850
}
```

### 4. Strategy Distribution
**GET** `/metrics/strategies`

Returns distribution of trading strategies used (pie chart data).

**Response:**
```json
{
  "data": [
    {
      "name": "Neutral Grid",
      "value": 65,
      "percentage": 65
    },
    {
      "name": "Momentum",
      "value": 35,
      "percentage": 35
    }
  ],
  "total": 100
}
```

### 5. Recent Trade Cards
**GET** `/trade-cards/recent`

Returns the most recent trade cards with their status.

**Query Parameters:**
- `limit` (optional): Number of cards to return (1-20, default: 5)

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": "tc_abc123",
      "symbol": "BTCUSDT",
      "playbook": "neutral_grid",
      "state": "EXECUTING",
      "approvedAmount": 1000,
      "createdAt": "2025-09-02T12:00:00Z",
      "_count": {
        "orders": 5
      }
    }
    // ... more trade cards
  ]
}
```

### 6. System Alerts
**GET** `/alerts`

Returns system alerts and notifications.

**Query Parameters:**
- `limit` (optional): Number of alerts (1-50, default: 10)
- `offset` (optional): Pagination offset (default: 0)
- `unreadOnly` (optional): Only return unread alerts (default: false)
- `type` (optional): Filter by type - `info`, `warning`, `error`, `success`

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": "alert_abc123",
      "type": "warning",
      "title": "High Funding Rate Detected",
      "message": "BTCUSDT funding rate exceeded threshold at 0.08%",
      "timestamp": "2025-09-02T03:46:18.103Z",
      "read": false,
      "category": "market",
      "metadata": {
        "symbol": "BTCUSDT",
        "fundingRate": 0.0008,
        "threshold": 0.0005
      }
    }
    // ... more alerts
  ],
  "pagination": {
    "total": 45,
    "limit": 10,
    "offset": 0
  }
}
```

### 7. Alert Management

#### Mark Alert as Read
**POST** `/alerts/:id/read`

Marks a specific alert as read.

**Response:**
```json
{
  "success": true,
  "message": "Alert marked as read"
}
```

#### Mark All Alerts as Read
**POST** `/alerts/mark-all-read`

Marks all alerts as read for the current user.

**Response:**
```json
{
  "success": true,
  "message": "All alerts marked as read",
  "count": 12
}
```

#### Delete Alert
**DELETE** `/alerts/:id`

Deletes a specific alert.

**Response:**
```json
{
  "success": true,
  "message": "Alert deleted successfully"
}
```

#### Get Alert Statistics
**GET** `/alerts/stats`

Returns statistics about alerts.

**Response:**
```json
{
  "success": true,
  "data": {
    "total": 45,
    "unread": 12,
    "byType": {
      "info": 15,
      "warning": 10,
      "error": 5,
      "success": 15
    },
    "byCategory": {
      "trading": 20,
      "market": 10,
      "system": 8,
      "users": 4,
      "settings": 3
    }
  }
}
```

## Testing with cURL

### Get Authentication Token
```bash
# Register
curl -X POST http://localhost:3000/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email": "test@example.com", "password": "TestPassword123", "name": "Test User"}'

# Login
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email": "test@example.com", "password": "TestPassword123"}'
```

### Test Endpoints
```bash
TOKEN="your_jwt_token_here"

# Dashboard metrics
curl -H "Authorization: Bearer $TOKEN" http://localhost:3000/api/v1/metrics/dashboard

# Revenue data
curl -H "Authorization: Bearer $TOKEN" "http://localhost:3000/api/v1/metrics/revenue?period=30d"

# Trading volume
curl -H "Authorization: Bearer $TOKEN" http://localhost:3000/api/v1/metrics/volume

# Strategy distribution
curl -H "Authorization: Bearer $TOKEN" http://localhost:3000/api/v1/metrics/strategies

# Recent trade cards
curl -H "Authorization: Bearer $TOKEN" "http://localhost:3000/api/v1/trade-cards/recent?limit=5"

# System alerts
curl -H "Authorization: Bearer $TOKEN" "http://localhost:3000/api/v1/alerts?limit=10"
```

## OpenAPI Documentation

The complete OpenAPI documentation is available at:
```
http://localhost:3000/documentation
```

## Notes

1. **Mock Data**: Currently, the endpoints return mock data that changes slightly on each request to simulate live data. In production, this will be replaced with real data from the database.

2. **Authentication**: All endpoints require a valid JWT token obtained through the login endpoint.

3. **Rate Limiting**: The API has rate limiting configured (100 requests per minute by default).

4. **CORS**: CORS is configured to allow requests from the frontend application.

5. **Error Handling**: All endpoints return consistent error responses with appropriate HTTP status codes and error messages.

## Frontend Integration

The admin dashboard frontend can use these endpoints to:
- Display real-time metrics on the dashboard
- Show charts and graphs with revenue/profit data
- Display trading volume trends
- Show strategy distribution in pie charts
- List recent trade cards with their status
- Display and manage system alerts