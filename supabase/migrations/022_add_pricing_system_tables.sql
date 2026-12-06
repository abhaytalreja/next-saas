-- Add missing columns to existing plans table
ALTER TABLE plans ADD COLUMN IF NOT EXISTS organization_id uuid;

-- Create missing indexes for plans
CREATE INDEX IF NOT EXISTS idx_plans_active ON plans(is_active) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_plans_organization ON plans(organization_id);
CREATE INDEX IF NOT EXISTS idx_plans_sort_order ON plans(sort_order);

-- Pricing Experiments table for A/B testing
CREATE TABLE IF NOT EXISTS pricing_experiments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL,
    description text,
    hypothesis text,
    success_metric text NOT NULL DEFAULT 'conversion_rate',
    status text NOT NULL CHECK (status IN ('draft', 'active', 'paused', 'completed', 'cancelled')),
    start_date timestamptz NOT NULL DEFAULT now(),
    end_date timestamptz,
    organization_id uuid NOT NULL,
    confidence_level integer NOT NULL DEFAULT 95 CHECK (confidence_level BETWEEN 80 AND 99),
    target_sample_size integer DEFAULT 1000,
    variants jsonb NOT NULL DEFAULT '[]'::jsonb,
    targeting_rules jsonb DEFAULT '{}'::jsonb,
    configuration_data jsonb DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    
    CONSTRAINT experiments_end_after_start CHECK (end_date IS NULL OR end_date > start_date)
);

-- Indexes for pricing experiments
CREATE INDEX IF NOT EXISTS idx_pricing_experiments_status ON pricing_experiments(status);
CREATE INDEX IF NOT EXISTS idx_pricing_experiments_organization ON pricing_experiments(organization_id);
CREATE INDEX IF NOT EXISTS idx_pricing_experiments_dates ON pricing_experiments(start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_pricing_experiments_active ON pricing_experiments(organization_id, status) WHERE status = 'active';

-- Pricing Experiment Assignments table
CREATE TABLE IF NOT EXISTS pricing_experiment_assignments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    experiment_id uuid NOT NULL REFERENCES pricing_experiments(id) ON DELETE CASCADE,
    variant_id text NOT NULL,
    session_id text NOT NULL,
    user_id uuid,
    organization_id uuid NOT NULL,
    assigned_at timestamptz NOT NULL DEFAULT now(),
    converted_at timestamptz,
    conversion_value numeric(10,2),
    conversion_currency text DEFAULT 'USD',
    
    CONSTRAINT unique_experiment_session UNIQUE (experiment_id, session_id)
);

-- Indexes for experiment assignments
CREATE INDEX IF NOT EXISTS idx_experiment_assignments_experiment ON pricing_experiment_assignments(experiment_id);
CREATE INDEX IF NOT EXISTS idx_experiment_assignments_session ON pricing_experiment_assignments(session_id);
CREATE INDEX IF NOT EXISTS idx_experiment_assignments_user ON pricing_experiment_assignments(user_id);
CREATE INDEX IF NOT EXISTS idx_experiment_assignments_organization ON pricing_experiment_assignments(organization_id);
CREATE INDEX IF NOT EXISTS idx_experiment_assignments_converted ON pricing_experiment_assignments(converted_at) WHERE converted_at IS NOT NULL;

-- Pricing Analytics Events table
CREATE TABLE IF NOT EXISTS pricing_analytics_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL,
    session_id text NOT NULL,
    user_id uuid,
    event_type text NOT NULL CHECK (event_type IN ('pricing_view', 'plan_click', 'checkout_start', 'checkout_complete', 'checkout_cancel')),
    page_type text NOT NULL DEFAULT 'pricing',
    plan_id uuid,
    price_point numeric(10,2),
    currency text DEFAULT 'USD',
    experiment_id uuid REFERENCES pricing_experiments(id) ON DELETE SET NULL,
    variant_id text,
    attribution_data jsonb DEFAULT '{}'::jsonb,
    event_data jsonb DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- Indexes for analytics events
CREATE INDEX IF NOT EXISTS idx_analytics_events_organization ON pricing_analytics_events(organization_id);
CREATE INDEX IF NOT EXISTS idx_analytics_events_session ON pricing_analytics_events(session_id);
CREATE INDEX IF NOT EXISTS idx_analytics_events_user ON pricing_analytics_events(user_id);
CREATE INDEX IF NOT EXISTS idx_analytics_events_type ON pricing_analytics_events(event_type);
CREATE INDEX IF NOT EXISTS idx_analytics_events_experiment ON pricing_analytics_events(experiment_id, variant_id);
CREATE INDEX IF NOT EXISTS idx_analytics_events_plan ON pricing_analytics_events(plan_id);
CREATE INDEX IF NOT EXISTS idx_analytics_events_created_at ON pricing_analytics_events(created_at);

-- Currency Exchange Rates table
CREATE TABLE IF NOT EXISTS currency_exchange_rates (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    base_currency text NOT NULL DEFAULT 'USD',
    target_currency text NOT NULL,
    exchange_rate numeric(12,6) NOT NULL CHECK (exchange_rate > 0),
    rate_date date NOT NULL DEFAULT CURRENT_DATE,
    source text NOT NULL DEFAULT 'manual',
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    
    CONSTRAINT unique_currency_rate_date UNIQUE (base_currency, target_currency, rate_date)
);

-- Indexes for exchange rates
CREATE INDEX IF NOT EXISTS idx_currency_rates_target ON currency_exchange_rates(target_currency, rate_date);
CREATE INDEX IF NOT EXISTS idx_currency_rates_active ON currency_exchange_rates(base_currency, target_currency, status) WHERE status = 'active';

-- Plan Localizations table
CREATE TABLE IF NOT EXISTS plan_localizations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    plan_id uuid NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
    locale text NOT NULL DEFAULT 'en-US',
    currency text NOT NULL DEFAULT 'USD',
    localized_name text NOT NULL,
    localized_description text,
    localized_features jsonb DEFAULT '[]'::jsonb,
    custom_pricing_overrides jsonb DEFAULT '{}'::jsonb,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    
    CONSTRAINT unique_plan_locale_currency UNIQUE (plan_id, locale, currency)
);

-- Indexes for plan localizations
CREATE INDEX IF NOT EXISTS idx_plan_localizations_plan ON plan_localizations(plan_id);
CREATE INDEX IF NOT EXISTS idx_plan_localizations_locale ON plan_localizations(locale);
CREATE INDEX IF NOT EXISTS idx_plan_localizations_currency ON plan_localizations(currency);
CREATE INDEX IF NOT EXISTS idx_plan_localizations_active ON plan_localizations(plan_id, is_active) WHERE is_active = true;

-- Pricing Configurations table
CREATE TABLE IF NOT EXISTS pricing_configurations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL,
    organization_id uuid NOT NULL,
    pricing_model text NOT NULL CHECK (pricing_model IN ('fixed', 'per_seat', 'usage_based', 'tiered', 'hybrid')),
    configuration_data jsonb NOT NULL DEFAULT '{}'::jsonb,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    
    CONSTRAINT unique_org_config_name UNIQUE (organization_id, name)
);

-- Indexes for pricing configurations
CREATE INDEX IF NOT EXISTS idx_pricing_configurations_organization ON pricing_configurations(organization_id);
CREATE INDEX IF NOT EXISTS idx_pricing_configurations_active ON pricing_configurations(organization_id, is_active) WHERE is_active = true;

-- Enable Row Level Security on new tables
ALTER TABLE pricing_experiments ENABLE ROW LEVEL SECURITY;
ALTER TABLE pricing_experiment_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE pricing_analytics_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE currency_exchange_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE plan_localizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE pricing_configurations ENABLE ROW LEVEL SECURITY;

-- Function to update timestamps (if not exists)
CREATE OR REPLACE FUNCTION update_pricing_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Triggers for updated_at timestamps
DROP TRIGGER IF EXISTS trigger_pricing_experiments_updated_at ON pricing_experiments;
CREATE TRIGGER trigger_pricing_experiments_updated_at
    BEFORE UPDATE ON pricing_experiments
    FOR EACH ROW EXECUTE FUNCTION update_pricing_updated_at();

DROP TRIGGER IF EXISTS trigger_currency_rates_updated_at ON currency_exchange_rates;
CREATE TRIGGER trigger_currency_rates_updated_at
    BEFORE UPDATE ON currency_exchange_rates
    FOR EACH ROW EXECUTE FUNCTION update_pricing_updated_at();

DROP TRIGGER IF EXISTS trigger_plan_localizations_updated_at ON plan_localizations;
CREATE TRIGGER trigger_plan_localizations_updated_at
    BEFORE UPDATE ON plan_localizations
    FOR EACH ROW EXECUTE FUNCTION update_pricing_updated_at();

DROP TRIGGER IF EXISTS trigger_pricing_configurations_updated_at ON pricing_configurations;
CREATE TRIGGER trigger_pricing_configurations_updated_at
    BEFORE UPDATE ON pricing_configurations
    FOR EACH ROW EXECUTE FUNCTION update_pricing_updated_at();

-- Function to get active pricing configuration for organization
CREATE OR REPLACE FUNCTION get_active_pricing_config(org_id uuid)
RETURNS pricing_configurations AS $$
DECLARE
    config pricing_configurations;
BEGIN
    SELECT * INTO config
    FROM pricing_configurations
    WHERE organization_id = org_id
    AND is_active = true
    ORDER BY created_at DESC
    LIMIT 1;
    
    RETURN config;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to calculate experiment statistical significance
CREATE OR REPLACE FUNCTION calculate_experiment_stats(
    experiment_uuid uuid,
    confidence_level integer DEFAULT 95
)
RETURNS jsonb AS $$
DECLARE
    result jsonb := '{}';
    variant_stats jsonb := '[]';
    variant_record record;
BEGIN
    -- Get stats for each variant
    FOR variant_record IN
        SELECT 
            pea.variant_id,
            COUNT(*) as total_assignments,
            COUNT(pea.converted_at) as conversions,
            COALESCE(SUM(pea.conversion_value), 0) as total_revenue
        FROM pricing_experiment_assignments pea
        WHERE pea.experiment_id = experiment_uuid
        GROUP BY pea.variant_id
    LOOP
        variant_stats := variant_stats || jsonb_build_object(
            'variant_id', variant_record.variant_id,
            'views', variant_record.total_assignments,
            'conversions', variant_record.conversions,
            'conversion_rate', 
                CASE 
                    WHEN variant_record.total_assignments > 0 
                    THEN variant_record.conversions::float / variant_record.total_assignments 
                    ELSE 0 
                END,
            'total_revenue', variant_record.total_revenue
        );
    END LOOP;
    
    result := jsonb_build_object(
        'experiment_id', experiment_uuid,
        'variants', variant_stats,
        'confidence_level', confidence_level,
        'calculated_at', now()
    );
    
    RETURN result;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Insert default exchange rates
INSERT INTO currency_exchange_rates (base_currency, target_currency, exchange_rate, source) 
VALUES
    ('USD', 'EUR', 0.85, 'initial'),
    ('USD', 'GBP', 0.75, 'initial'),
    ('USD', 'CAD', 1.25, 'initial'),
    ('USD', 'AUD', 1.35, 'initial'),
    ('USD', 'JPY', 110.0, 'initial')
ON CONFLICT (base_currency, target_currency, rate_date) DO NOTHING;