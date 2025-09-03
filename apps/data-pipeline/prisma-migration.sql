-- Create market_data table for time-series data
CREATE TABLE IF NOT EXISTS market_data (
  id SERIAL,
  symbol TEXT NOT NULL,
  timestamp TIMESTAMPTZ NOT NULL,
  open NUMERIC(20, 8) NOT NULL,
  high NUMERIC(20, 8) NOT NULL,
  low NUMERIC(20, 8) NOT NULL,
  close NUMERIC(20, 8) NOT NULL,
  volume NUMERIC(20, 8) NOT NULL,
  trades INTEGER DEFAULT 0,
  vwap NUMERIC(20, 8),
  bid NUMERIC(20, 8),
  ask NUMERIC(20, 8),
  spread NUMERIC(20, 8),
  source TEXT NOT NULL,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (symbol, timestamp)
);

-- Create indexes for efficient querying
CREATE INDEX IF NOT EXISTS idx_market_data_symbol_time 
  ON market_data (symbol, timestamp DESC);

CREATE INDEX IF NOT EXISTS idx_market_data_time 
  ON market_data (timestamp DESC);

CREATE INDEX IF NOT EXISTS idx_market_data_source 
  ON market_data (source);

CREATE INDEX IF NOT EXISTS idx_market_data_metadata 
  ON market_data USING GIN (metadata);

-- Create function for time bucketing (similar to TimescaleDB)
CREATE OR REPLACE FUNCTION time_bucket(bucket_width INTERVAL, ts TIMESTAMPTZ)
RETURNS TIMESTAMPTZ AS $$
BEGIN
  RETURN date_trunc('hour', ts - (EXTRACT(EPOCH FROM ts - date_trunc('hour', ts))::INTEGER % EXTRACT(EPOCH FROM bucket_width)::INTEGER) * INTERVAL '1 second');
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- Create aggregation helper functions
CREATE OR REPLACE FUNCTION first_agg(anyelement, anyelement)
RETURNS anyelement AS $$
  SELECT $1;
$$ LANGUAGE SQL IMMUTABLE STRICT;

CREATE OR REPLACE FUNCTION last_agg(anyelement, anyelement)
RETURNS anyelement AS $$
  SELECT $2;
$$ LANGUAGE SQL IMMUTABLE STRICT;

-- Create FIRST and LAST aggregates if they don't exist
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'first') THEN
    CREATE AGGREGATE FIRST(anyelement) (
      SFUNC = first_agg,
      STYPE = anyelement
    );
  END IF;
  
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'last') THEN
    CREATE AGGREGATE LAST(anyelement) (
      SFUNC = last_agg,
      STYPE = anyelement
    );
  END IF;
END
$$;

-- Create partition for better performance (optional, for production)
-- This creates monthly partitions
CREATE OR REPLACE FUNCTION create_monthly_partition()
RETURNS void AS $$
DECLARE
  partition_name TEXT;
  start_date DATE;
  end_date DATE;
BEGIN
  start_date := date_trunc('month', CURRENT_DATE);
  end_date := start_date + INTERVAL '1 month';
  partition_name := 'market_data_' || to_char(start_date, 'YYYY_MM');
  
  IF NOT EXISTS (
    SELECT 1 FROM pg_tables 
    WHERE tablename = partition_name
  ) THEN
    EXECUTE format('CREATE TABLE %I PARTITION OF market_data FOR VALUES FROM (%L) TO (%L)',
      partition_name, start_date, end_date);
  END IF;
END;
$$ LANGUAGE plpgsql;