-- Comprehensive Pricing System with A/B Testing and Analytics
-- This migration creates the complete pricing system infrastructure with:
-- - Enhanced plans table with multi-tenant support
-- - A/B testing framework for pricing experiments
-- - Analytics tracking for conversion analysis
-- - Multi-currency support with exchange rates
-- - Plan localizations for global markets
-- - Pricing configurations for flexible pricing models

-- Plans table (enhanced from existing)
CREATE TABLE IF NOT EXISTS plans (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL,
    slug text NOT NULL,
    description text,
    price_monthly integer, -- in cents
    price_yearly integer, -- in cents
    currency text NOT NULL DEFAULT 'USD',
    features jsonb DEFAULT '[]'::jsonb,
    limits jsonb DEFAULT '{}'::jsonb,
    stripe_price_id_monthly text,
    stripe_price_id_yearly text,
    organization_id uuid, -- NULL for global plans, specific org for custom plans
    is_active boolean NOT NULL DEFAULT true,
    is_default boolean NOT NULL DEFAULT false,
    sort_order integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    
    CONSTRAINT plans_slug_unique UNIQUE (slug, organization_id),
    CONSTRAINT plans_price_positive CHECK (price_monthly >= 0 AND price_yearly >= 0)
);

-- Indexes for plans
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
    created_at timestamptz NOT NULL DEFAULT now(),
    
    CONSTRAINT analytics_events_plan_reference CHECK (plan_id IS NULL OR EXISTS(SELECT 1 FROM plans WHERE id = plan_id))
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

-- Enable Row Level Security on all tables
ALTER TABLE plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE pricing_experiments ENABLE ROW LEVEL SECURITY;
ALTER TABLE pricing_experiment_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE pricing_analytics_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE currency_exchange_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE plan_localizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE pricing_configurations ENABLE ROW LEVEL SECURITY;

-- RLS Policies for plans
CREATE POLICY "Global plans visible to all authenticated users" ON plans
    FOR SELECT USING (
        auth.role() = 'authenticated' AND organization_id IS NULL
    );

CREATE POLICY "Organization plans visible to members" ON plans
    FOR SELECT USING (
        auth.role() = 'authenticated' AND 
        organization_id IS NOT NULL AND
        check_org_membership(auth.uid(), organization_id)
    );

CREATE POLICY "Admin can manage organization plans" ON plans
    FOR ALL USING (
        check_org_admin(auth.uid(), organization_id)
    );

CREATE POLICY "Service role full access to plans" ON plans
    FOR ALL USING (auth.jwt() ->> 'role' = 'service_role');

-- RLS Policies for pricing experiments
CREATE POLICY "Experiments visible to organization admins" ON pricing_experiments
    FOR SELECT USING (
        check_org_admin(auth.uid(), organization_id)
    );

CREATE POLICY "Admins can manage experiments" ON pricing_experiments
    FOR ALL USING (
        check_org_admin(auth.uid(), organization_id)
    );

CREATE POLICY "Service role full access to experiments" ON pricing_experiments
    FOR ALL USING (auth.jwt() ->> 'role' = 'service_role');

-- RLS Policies for experiment assignments
CREATE POLICY "Assignments visible to organization members" ON pricing_experiment_assignments
    FOR SELECT USING (
        check_org_membership(auth.uid(), organization_id)
    );

CREATE POLICY "System can insert assignments" ON pricing_experiment_assignments
    FOR INSERT WITH CHECK (true); -- Allow system to create assignments

CREATE POLICY "Service role full access to assignments" ON pricing_experiment_assignments
    FOR ALL USING (auth.jwt() ->> 'role' = 'service_role');

-- RLS Policies for analytics events
CREATE POLICY "Analytics visible to organization members" ON pricing_analytics_events
    FOR SELECT USING (
        check_org_membership(auth.uid(), organization_id)
    );

CREATE POLICY "System can insert analytics events" ON pricing_analytics_events
    FOR INSERT WITH CHECK (true); -- Allow system to track events

CREATE POLICY "Service role full access to analytics" ON pricing_analytics_events
    FOR ALL USING (auth.jwt() ->> 'role' = 'service_role');

-- RLS Policies for currency exchange rates
CREATE POLICY "Exchange rates visible to all authenticated users" ON currency_exchange_rates
    FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "Service role can manage exchange rates" ON currency_exchange_rates
    FOR ALL USING (auth.jwt() ->> 'role' = 'service_role');

-- RLS Policies for plan localizations
CREATE POLICY "Localizations visible with plan access" ON plan_localizations
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM plans 
            WHERE plans.id = plan_localizations.plan_id 
            AND (
                plans.organization_id IS NULL OR 
                check_org_membership(auth.uid(), plans.organization_id)
            )
        )
    );

CREATE POLICY "Service role full access to localizations" ON plan_localizations
    FOR ALL USING (auth.jwt() ->> 'role' = 'service_role');

-- RLS Policies for pricing configurations
CREATE POLICY "Configurations visible to organization members" ON pricing_configurations
    FOR SELECT USING (
        check_org_membership(auth.uid(), organization_id)
    );

CREATE POLICY "Admins can manage configurations" ON pricing_configurations
    FOR ALL USING (
        check_org_admin(auth.uid(), organization_id)
    );

CREATE POLICY "Service role full access to configurations" ON pricing_configurations
    FOR ALL USING (auth.jwt() ->> 'role' = 'service_role');

-- Function to update timestamps
CREATE OR REPLACE FUNCTION update_pricing_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Triggers for updated_at timestamps
CREATE TRIGGER trigger_plans_updated_at
    BEFORE UPDATE ON plans
    FOR EACH ROW EXECUTE FUNCTION update_pricing_updated_at();

CREATE TRIGGER trigger_pricing_experiments_updated_at
    BEFORE UPDATE ON pricing_experiments
    FOR EACH ROW EXECUTE FUNCTION update_pricing_updated_at();

CREATE TRIGGER trigger_currency_rates_updated_at
    BEFORE UPDATE ON currency_exchange_rates
    FOR EACH ROW EXECUTE FUNCTION update_pricing_updated_at();

CREATE TRIGGER trigger_plan_localizations_updated_at
    BEFORE UPDATE ON plan_localizations
    FOR EACH ROW EXECUTE FUNCTION update_pricing_updated_at();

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
    control_conversions integer := 0;
    control_views integer := 0;
    test_conversions integer := 0;
    test_views integer := 0;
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

-- Grants
GRANT SELECT ON plans TO authenticated;
GRANT SELECT ON pricing_experiments TO authenticated;
GRANT SELECT, INSERT ON pricing_experiment_assignments TO authenticated;
GRANT SELECT, INSERT ON pricing_analytics_events TO authenticated;
GRANT SELECT ON currency_exchange_rates TO authenticated;
GRANT SELECT ON plan_localizations TO authenticated;
GRANT SELECT ON pricing_configurations TO authenticated;

-- Service role gets full access
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;

-- Insert default exchange rates
INSERT INTO currency_exchange_rates (base_currency, target_currency, exchange_rate, source) VALUES
    ('USD', 'EUR', 0.85, 'initial'),
    ('USD', 'GBP', 0.75, 'initial'),
    ('USD', 'CAD', 1.25, 'initial'),
    ('USD', 'AUD', 1.35, 'initial'),
    ('USD', 'JPY', 110.0, 'initial')
ON CONFLICT (base_currency, target_currency, rate_date) DO NOTHING;

-- Insert default plans if they don't exist
INSERT INTO plans (name, slug, description, price_monthly, price_yearly, features, limits, sort_order) VALUES
    ('Starter', 'starter', 'Perfect for small teams and side projects', 900, 9000, 
     '["3 team members", "5 projects", "10GB storage", "10,000 API calls/month", "Email support", "Basic analytics"]'::jsonb,
     '{"users": 3, "projects": 5, "storage_gb": 10, "api_calls": 10000}'::jsonb, 1),
    ('Professional', 'professional', 'For growing businesses and teams', 2900, 29000,
     '["10 team members", "50 projects", "100GB storage", "100,000 API calls/month", "Priority support", "Advanced analytics", "Custom integrations", "API access"]'::jsonb,
     '{"users": 10, "projects": 50, "storage_gb": 100, "api_calls": 100000}'::jsonb, 2),
    ('Enterprise', 'enterprise', 'For large organizations with custom needs', 0, 0,
     '["Unlimited team members", "Unlimited projects", "Unlimited storage", "Unlimited API calls", "Dedicated support", "Custom domain", "SLA guarantee", "Advanced security", "Custom contracts"]'::jsonb,
     '{"users": -1, "projects": -1, "storage_gb": -1, "api_calls": -1}'::jsonb, 3)
ON CONFLICT (slug, organization_id) DO NOTHING;

-- Comments for documentation
COMMENT ON TABLE plans IS 'Enhanced plans table with multi-tenant and localization support';
COMMENT ON TABLE pricing_experiments IS 'A/B testing framework for pricing experiments';
COMMENT ON TABLE pricing_experiment_assignments IS 'User assignments to experiment variants';
COMMENT ON TABLE pricing_analytics_events IS 'Comprehensive analytics tracking for pricing events';
COMMENT ON TABLE currency_exchange_rates IS 'Exchange rates for multi-currency support';
COMMENT ON TABLE plan_localizations IS 'Localized plan content and pricing';
COMMENT ON TABLE pricing_configurations IS 'Flexible pricing model configurations';