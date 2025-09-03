-- CreateEnum
CREATE TYPE "AlertType" AS ENUM ('SENTIMENT_CHANGE', 'POSITION_NEWS', 'HIGH_IMPACT', 'RISK_WARNING');

-- CreateEnum
CREATE TYPE "AlertSeverity" AS ENUM ('INFO', 'WARNING', 'CRITICAL');

-- CreateTable
CREATE TABLE "NewsItem" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT,
    "url" TEXT NOT NULL,
    "publishedAt" TIMESTAMP(3) NOT NULL,
    "sentiment" DOUBLE PRECISION NOT NULL,
    "magnitude" DOUBLE PRECISION NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL,
    "entities" JSONB NOT NULL,
    "keywords" JSONB NOT NULL,
    "reliability" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NewsItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NewsCorrelation" (
    "id" TEXT NOT NULL,
    "newsId" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "relevance" DOUBLE PRECISION NOT NULL,
    "priceImpact" DOUBLE PRECISION,
    "volumeImpact" DOUBLE PRECISION,
    "accuracy" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NewsCorrelation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NewsAlert" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "newsId" TEXT NOT NULL,
    "type" "AlertType" NOT NULL,
    "severity" "AlertSeverity" NOT NULL,
    "symbol" TEXT,
    "message" TEXT NOT NULL,
    "delivered" BOOLEAN NOT NULL DEFAULT false,
    "deliveredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NewsAlert_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "NewsItem_url_key" ON "NewsItem"("url");

-- CreateIndex
CREATE INDEX "NewsItem_publishedAt_idx" ON "NewsItem"("publishedAt");

-- CreateIndex
CREATE INDEX "NewsItem_sentiment_idx" ON "NewsItem"("sentiment");

-- CreateIndex
CREATE INDEX "NewsItem_source_idx" ON "NewsItem"("source");

-- CreateIndex
CREATE INDEX "NewsCorrelation_symbol_idx" ON "NewsCorrelation"("symbol");

-- CreateIndex
CREATE INDEX "NewsCorrelation_newsId_idx" ON "NewsCorrelation"("newsId");

-- CreateIndex
CREATE INDEX "NewsAlert_userId_delivered_idx" ON "NewsAlert"("userId", "delivered");

-- CreateIndex
CREATE INDEX "NewsAlert_createdAt_idx" ON "NewsAlert"("createdAt");

-- AddForeignKey
ALTER TABLE "NewsCorrelation" ADD CONSTRAINT "NewsCorrelation_newsId_fkey" FOREIGN KEY ("newsId") REFERENCES "NewsItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NewsAlert" ADD CONSTRAINT "NewsAlert_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NewsAlert" ADD CONSTRAINT "NewsAlert_newsId_fkey" FOREIGN KEY ("newsId") REFERENCES "NewsItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
