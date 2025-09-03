# HappeTrade Admin UI

A modern, professional admin dashboard for managing the HappeTrade trading platform.

## Features

- **Dashboard**: Real-time metrics, charts, and system overview
- **User Management**: Create, edit, and manage user accounts
- **Trade Cards**: Review and approve trading opportunities
- **Risk Policies**: Configure risk parameters and limits
- **System Monitoring**: View audit logs and system health
- **Exchange Status**: Monitor Blofin connections
- **Dark Mode**: Full dark/light theme support
- **Responsive Design**: Works on desktop and tablet devices

## Tech Stack

- **Framework**: Next.js 14+ with App Router
- **Language**: TypeScript
- **Styling**: Tailwind CSS
- **UI Components**: shadcn/ui (Radix UI primitives)
- **State Management**: Zustand
- **Data Fetching**: TanStack Query
- **Authentication**: NextAuth.js
- **Charts**: Recharts
- **Animations**: Framer Motion

## Getting Started

### Prerequisites

- Node.js 18+
- pnpm 8+

### Installation

```bash
# From the repository root
pnpm install

# Start the development server
pnpm dev:admin
```

The admin UI will be available at http://localhost:3001

### Environment Variables

Create a `.env.local` file with:

```env
# Authentication
NEXTAUTH_URL=http://localhost:3001
NEXTAUTH_SECRET=your-secret-key-here

# API Configuration
NEXT_PUBLIC_API_URL=http://localhost:3000
NEXT_PUBLIC_WS_URL=ws://localhost:3000
```

## Development

### Project Structure

```
admin-ui/
├── app/                    # Next.js app directory
│   ├── (dashboard)/       # Dashboard layout group
│   ├── auth/              # Authentication pages
│   └── api/               # API routes
├── components/            # React components
│   ├── ui/                # shadcn/ui components
│   └── navigation/        # Navigation components
├── lib/                   # Utilities and helpers
├── store/                 # Zustand stores
└── public/                # Static assets
```

### Available Scripts

```bash
# Development
pnpm dev         # Start dev server on port 3001
pnpm build       # Build for production
pnpm start       # Start production server
pnpm lint        # Run ESLint
pnpm type-check  # Run TypeScript checks
```

## Authentication

The admin UI uses NextAuth.js for authentication. In development, you can use:

- Email: `admin@happetrade.com`
- Password: `admin123`

## Features Overview

### Dashboard
- Real-time metrics (revenue, users, trades, system health)
- Revenue and profit charts
- Trading volume distribution
- Strategy performance pie chart
- Recent trade cards and system alerts

### User Management
- User list with sorting and filtering
- Role-based access control (Admin, Operator, Trader, Viewer)
- Connection status (Telegram, Exchange)
- Portfolio and risk level management
- User creation and editing

### Trade Cards
- Opportunity approval workflow
- Detailed trade parameters
- Risk analysis and confidence scores
- Profit/loss estimates
- Real-time execution monitoring

### System Monitoring
- Audit log viewer
- System health metrics
- WebSocket connection status
- Performance monitoring

## Design System

The UI implements a modern, professional design with:

- Glass morphism effects
- Smooth animations and transitions
- Consistent color palette
- Responsive grid layouts
- Accessible components (WCAG 2.1 AA)

### Color Scheme

- Primary: Blue (#3b82f6)
- Success: Green (#10b981)
- Warning: Yellow (#f59e0b)
- Destructive: Red (#ef4444)
- Background: Adaptive dark/light

## API Integration

The admin UI communicates with the HappeTrade API through:

- RESTful endpoints for CRUD operations
- WebSocket connections for real-time updates
- JWT authentication with refresh tokens
- Automatic retry and error handling

## Deployment

### Production Build

```bash
pnpm build
pnpm start
```

### Docker

```dockerfile
FROM node:18-alpine
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm build
EXPOSE 3001
CMD ["pnpm", "start"]
```

## Contributing

1. Follow the existing code style and patterns
2. Ensure TypeScript types are properly defined
3. Write descriptive commit messages
4. Test on both light and dark themes
5. Verify responsive behavior

## License

Proprietary - HappeTrade