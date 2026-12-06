import { getSupabaseBrowserClient } from '@nextsaas/supabase'
import type { 
  PricingConfiguration, 
  PricingExperiment,
  PricingAnalytics,
  CurrencyExchangeRate,
  PlanLocalization 
} from '@nextsaas/database'
import { 
  PricingConfigurationManager,
  CurrencyManager,
  PricingAnalyticsManager 
} from '@nextsaas/database'

export interface CreatePricingConfigOptions {
  organizationId: string
  name: string
  description?: string
  baseCurrency?: string
  supportedCurrencies?: string[]
  pricingModel: 'per_seat' | 'usage_based' | 'flat_rate' | 'tiered' | 'hybrid'
  configurationData: Record<string, any>
  isActive?: boolean
  effectiveFrom?: Date
  effectiveUntil?: Date
}

export interface CreateExperimentOptions {
  organizationId: string
  name: string
  description?: string
  experimentType?: 'pricing' | 'features' | 'display' | 'copy' | 'layout'
  startDate?: Date
  endDate?: Date
  confidenceLevel?: number
  variants: Array<{
    id: string
    name: string
    weight: number
    configuration: Record<string, any>
  }>
  successMetrics?: string[]
  conversionGoals?: Record<string, any>
}

export interface AnalyticsQuery {
  organizationId: string
  startDate?: Date
  endDate?: Date
  eventTypes?: string[]
  experimentId?: string
  planIds?: string[]
  currency?: string
  groupBy?: 'day' | 'week' | 'month'
}

export interface AnalyticsResult {
  totalViews: number
  totalConversions: number
  conversionRate: number
  averageRevenuePerVisitor: number
  experimentResults?: {
    experimentId: string
    variants: Array<{
      variantId: string
      views: number
      conversions: number
      conversionRate: number
      revenue: number
      statisticalSignificance?: number
    }>
  }
  timeSeries?: Array<{
    date: string
    views: number
    conversions: number
    revenue: number
  }>
}

export class PricingConfigManager {
  private supabase = getSupabaseBrowserClient()

  // ===== PRICING CONFIGURATION MANAGEMENT =====

  /**
   * Create a new pricing configuration
   */
  async createPricingConfiguration(options: CreatePricingConfigOptions): Promise<PricingConfiguration | null> {
    try {
      // Validate configuration
      const validationResult = this.validatePricingConfiguration(options)
      if (!validationResult.isValid) {
        throw new Error(`Invalid configuration: ${validationResult.errors.join(', ')}`)
      }

      // If setting as active, deactivate existing active configuration
      if (options.isActive) {
        await this.deactivateExistingConfigurations(options.organizationId)
      }

      const configurationData = {
        organization_id: options.organizationId,
        name: options.name,
        description: options.description,
        base_currency: options.baseCurrency || 'USD',
        supported_currencies: options.supportedCurrencies || ['USD'],
        pricing_model: options.pricingModel,
        configuration_data: options.configurationData,
        is_active: options.isActive || false,
        status: 'active',
        effective_from: options.effectiveFrom?.toISOString() || new Date().toISOString(),
        effective_until: options.effectiveUntil?.toISOString()
      }

      const { data, error } = await this.supabase
        .from('pricing_configurations')
        .insert([configurationData])
        .select()
        .single()

      if (error) throw error
      return data

    } catch (error) {
      console.error('Error creating pricing configuration:', error)
      return null
    }
  }

  /**
   * Update existing pricing configuration
   */
  async updatePricingConfiguration(
    configId: string, 
    updates: Partial<CreatePricingConfigOptions>
  ): Promise<PricingConfiguration | null> {
    try {
      const updateData: Record<string, any> = {}

      if (updates.name) updateData.name = updates.name
      if (updates.description !== undefined) updateData.description = updates.description
      if (updates.baseCurrency) updateData.base_currency = updates.baseCurrency
      if (updates.supportedCurrencies) updateData.supported_currencies = updates.supportedCurrencies
      if (updates.pricingModel) updateData.pricing_model = updates.pricingModel
      if (updates.configurationData) updateData.configuration_data = updates.configurationData
      if (updates.isActive !== undefined) updateData.is_active = updates.isActive
      if (updates.effectiveFrom) updateData.effective_from = updates.effectiveFrom.toISOString()
      if (updates.effectiveUntil !== undefined) {
        updateData.effective_until = updates.effectiveUntil?.toISOString()
      }

      updateData.updated_at = new Date().toISOString()

      // If setting as active, deactivate other configurations
      if (updates.isActive) {
        const { data: currentConfig } = await this.supabase
          .from('pricing_configurations')
          .select('organization_id')
          .eq('id', configId)
          .single()

        if (currentConfig) {
          await this.deactivateExistingConfigurations(currentConfig.organization_id, configId)
        }
      }

      const { data, error } = await this.supabase
        .from('pricing_configurations')
        .update(updateData)
        .eq('id', configId)
        .select()
        .single()

      if (error) throw error
      return data

    } catch (error) {
      console.error('Error updating pricing configuration:', error)
      return null
    }
  }

  /**
   * Get pricing configurations for organization
   */
  async getPricingConfigurations(organizationId: string): Promise<PricingConfiguration[]> {
    try {
      const { data, error } = await this.supabase
        .from('pricing_configurations')
        .select('*')
        .eq('organization_id', organizationId)
        .is('deleted_at', null)
        .order('created_at', { ascending: false })

      if (error) throw error
      return data || []

    } catch (error) {
      console.error('Error fetching pricing configurations:', error)
      return []
    }
  }

  /**
   * Get active pricing configuration
   */
  async getActivePricingConfiguration(organizationId: string): Promise<PricingConfiguration | null> {
    try {
      const { data, error } = await this.supabase
        .rpc('get_active_pricing_config', { org_id: organizationId })
        .single()

      if (error) throw error
      return data

    } catch (error) {
      console.error('Error fetching active pricing configuration:', error)
      return null
    }
  }

  /**
   * Delete pricing configuration (soft delete)
   */
  async deletePricingConfiguration(configId: string): Promise<boolean> {
    try {
      const { error } = await this.supabase
        .from('pricing_configurations')
        .update({ 
          deleted_at: new Date().toISOString(),
          is_active: false 
        })
        .eq('id', configId)

      return !error

    } catch (error) {
      console.error('Error deleting pricing configuration:', error)
      return false
    }
  }

  // ===== EXPERIMENT MANAGEMENT =====

  /**
   * Create a pricing experiment
   */
  async createExperiment(options: CreateExperimentOptions): Promise<PricingExperiment | null> {
    try {
      const experimentData = {
        organization_id: options.organizationId,
        name: options.name,
        description: options.description,
        experiment_type: options.experimentType || 'pricing',
        start_date: options.startDate?.toISOString(),
        end_date: options.endDate?.toISOString(),
        confidence_level: options.confidenceLevel || 95.0,
        variants: options.variants,
        traffic_allocation: this.calculateTrafficAllocation(options.variants),
        success_metrics: options.successMetrics || ['conversion_rate'],
        conversion_goals: options.conversionGoals || {},
        status: 'draft'
      }

      const { data, error } = await this.supabase
        .from('pricing_experiments')
        .insert([experimentData])
        .select()
        .single()

      if (error) throw error
      return data

    } catch (error) {
      console.error('Error creating experiment:', error)
      return null
    }
  }

  /**
   * Update experiment
   */
  async updateExperiment(
    experimentId: string,
    updates: Partial<CreateExperimentOptions>
  ): Promise<PricingExperiment | null> {
    try {
      const updateData: Record<string, any> = {}

      if (updates.name) updateData.name = updates.name
      if (updates.description !== undefined) updateData.description = updates.description
      if (updates.experimentType) updateData.experiment_type = updates.experimentType
      if (updates.startDate) updateData.start_date = updates.startDate.toISOString()
      if (updates.endDate !== undefined) updateData.end_date = updates.endDate?.toISOString()
      if (updates.confidenceLevel) updateData.confidence_level = updates.confidenceLevel
      if (updates.variants) {
        updateData.variants = updates.variants
        updateData.traffic_allocation = this.calculateTrafficAllocation(updates.variants)
      }
      if (updates.successMetrics) updateData.success_metrics = updates.successMetrics
      if (updates.conversionGoals) updateData.conversion_goals = updates.conversionGoals

      updateData.updated_at = new Date().toISOString()

      const { data, error } = await this.supabase
        .from('pricing_experiments')
        .update(updateData)
        .eq('id', experimentId)
        .select()
        .single()

      if (error) throw error
      return data

    } catch (error) {
      console.error('Error updating experiment:', error)
      return null
    }
  }

  /**
   * Start experiment
   */
  async startExperiment(experimentId: string): Promise<boolean> {
    try {
      const { error } = await this.supabase
        .from('pricing_experiments')
        .update({ 
          status: 'active',
          start_date: new Date().toISOString()
        })
        .eq('id', experimentId)

      return !error

    } catch (error) {
      console.error('Error starting experiment:', error)
      return false
    }
  }

  /**
   * Stop experiment
   */
  async stopExperiment(experimentId: string, winnerVariantId?: string): Promise<boolean> {
    try {
      const updateData: Record<string, any> = {
        status: 'completed',
        end_date: new Date().toISOString()
      }

      if (winnerVariantId) {
        updateData.winner_variant_id = winnerVariantId
      }

      const { error } = await this.supabase
        .from('pricing_experiments')
        .update(updateData)
        .eq('id', experimentId)

      return !error

    } catch (error) {
      console.error('Error stopping experiment:', error)
      return false
    }
  }

  /**
   * Get experiments for organization
   */
  async getExperiments(organizationId: string): Promise<PricingExperiment[]> {
    try {
      const { data, error } = await this.supabase
        .from('pricing_experiments')
        .select('*')
        .eq('organization_id', organizationId)
        .order('created_at', { ascending: false })

      if (error) throw error
      return data || []

    } catch (error) {
      console.error('Error fetching experiments:', error)
      return []
    }
  }

  // ===== ANALYTICS =====

  /**
   * Get pricing analytics
   */
  async getAnalytics(query: AnalyticsQuery): Promise<AnalyticsResult> {
    try {
      const startDate = query.startDate || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) // 30 days ago
      const endDate = query.endDate || new Date()

      // Build base query
      let analyticsQuery = this.supabase
        .from('pricing_analytics')
        .select('*')
        .eq('organization_id', query.organizationId)
        .gte('timestamp', startDate.toISOString())
        .lte('timestamp', endDate.toISOString())

      if (query.eventTypes && query.eventTypes.length > 0) {
        analyticsQuery = analyticsQuery.in('event_type', query.eventTypes)
      }

      if (query.experimentId) {
        analyticsQuery = analyticsQuery.eq('experiment_id', query.experimentId)
      }

      if (query.planIds && query.planIds.length > 0) {
        analyticsQuery = analyticsQuery.in('plan_id', query.planIds)
      }

      if (query.currency) {
        analyticsQuery = analyticsQuery.eq('currency', query.currency)
      }

      const { data: analyticsData, error } = await analyticsQuery

      if (error) throw error

      // Calculate basic metrics
      const views = analyticsData?.filter(event => event.event_type === 'view').length || 0
      const conversions = analyticsData?.filter(event => event.event_type === 'conversion').length || 0
      const conversionRate = views > 0 ? (conversions / views) * 100 : 0
      
      const totalRevenue = analyticsData
        ?.filter(event => event.event_type === 'conversion' && event.conversion_value)
        .reduce((sum, event) => sum + (event.conversion_value || 0), 0) || 0
      
      const averageRevenuePerVisitor = views > 0 ? totalRevenue / views : 0

      // Generate time series if requested
      let timeSeries: AnalyticsResult['timeSeries']
      if (query.groupBy) {
        timeSeries = this.generateTimeSeries(analyticsData || [], query.groupBy, startDate, endDate)
      }

      // Calculate experiment results if experiment specified
      let experimentResults: AnalyticsResult['experimentResults']
      if (query.experimentId && analyticsData) {
        experimentResults = this.calculateExperimentResults(analyticsData, query.experimentId)
      }

      return {
        totalViews: views,
        totalConversions: conversions,
        conversionRate,
        averageRevenuePerVisitor,
        experimentResults,
        timeSeries
      }

    } catch (error) {
      console.error('Error fetching analytics:', error)
      return {
        totalViews: 0,
        totalConversions: 0,
        conversionRate: 0,
        averageRevenuePerVisitor: 0
      }
    }
  }

  // ===== CURRENCY MANAGEMENT =====

  /**
   * Update exchange rates
   */
  async updateExchangeRates(rates: Array<{
    baseCurrency: string
    targetCurrency: string
    rate: number
    source?: string
    provider?: string
  }>): Promise<boolean> {
    try {
      const rateData = rates.map(rate => ({
        base_currency: rate.baseCurrency,
        target_currency: rate.targetCurrency,
        exchange_rate: rate.rate,
        rate_date: new Date().toISOString().split('T')[0], // Current date
        source: rate.source || 'manual',
        provider: rate.provider || 'admin',
        status: 'active'
      }))

      const { error } = await this.supabase
        .from('currency_exchange_rates')
        .upsert(rateData, { 
          onConflict: 'base_currency,target_currency,rate_date',
          ignoreDuplicates: false 
        })

      return !error

    } catch (error) {
      console.error('Error updating exchange rates:', error)
      return false
    }
  }

  /**
   * Get current exchange rates
   */
  async getExchangeRates(): Promise<CurrencyExchangeRate[]> {
    try {
      const { data, error } = await this.supabase
        .from('currency_exchange_rates')
        .select('*')
        .eq('status', 'active')
        .order('rate_date', { ascending: false })

      if (error) throw error
      return data || []

    } catch (error) {
      console.error('Error fetching exchange rates:', error)
      return []
    }
  }

  // ===== HELPER METHODS =====

  private async deactivateExistingConfigurations(organizationId: string, excludeId?: string): Promise<void> {
    let query = this.supabase
      .from('pricing_configurations')
      .update({ is_active: false })
      .eq('organization_id', organizationId)
      .eq('is_active', true)

    if (excludeId) {
      query = query.neq('id', excludeId)
    }

    await query
  }

  private calculateTrafficAllocation(variants: Array<{ id: string; weight: number }>): Record<string, number> {
    const totalWeight = variants.reduce((sum, variant) => sum + variant.weight, 0)
    const allocation: Record<string, number> = {}

    variants.forEach(variant => {
      allocation[variant.id] = Math.round((variant.weight / totalWeight) * 100)
    })

    return allocation
  }

  private validatePricingConfiguration(options: CreatePricingConfigOptions): {
    isValid: boolean
    errors: string[]
    warnings: string[]
  } {
    const errors: string[] = []
    const warnings: string[] = []

    if (!options.name.trim()) {
      errors.push('Configuration name is required')
    }

    if (!options.organizationId) {
      errors.push('Organization ID is required')
    }

    if (!['per_seat', 'usage_based', 'flat_rate', 'tiered', 'hybrid'].includes(options.pricingModel)) {
      errors.push('Invalid pricing model')
    }

    if (!options.configurationData || Object.keys(options.configurationData).length === 0) {
      errors.push('Configuration data is required')
    }

    if (options.baseCurrency && options.baseCurrency.length !== 3) {
      errors.push('Base currency must be a 3-letter currency code')
    }

    if (options.effectiveFrom && options.effectiveUntil && options.effectiveFrom >= options.effectiveUntil) {
      errors.push('Effective from date must be before effective until date')
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    }
  }

  private generateTimeSeries(
    data: PricingAnalytics[],
    groupBy: 'day' | 'week' | 'month',
    startDate: Date,
    endDate: Date
  ): Array<{ date: string; views: number; conversions: number; revenue: number }> {
    const timeSeries: Record<string, { views: number; conversions: number; revenue: number }> = {}

    // Initialize time series with zeros
    const current = new Date(startDate)
    while (current <= endDate) {
      const key = this.formatDateKey(current, groupBy)
      timeSeries[key] = { views: 0, conversions: 0, revenue: 0 }
      
      // Increment date based on groupBy
      if (groupBy === 'day') {
        current.setDate(current.getDate() + 1)
      } else if (groupBy === 'week') {
        current.setDate(current.getDate() + 7)
      } else {
        current.setMonth(current.getMonth() + 1)
      }
    }

    // Populate with actual data
    data.forEach(event => {
      const eventDate = new Date(event.timestamp)
      const key = this.formatDateKey(eventDate, groupBy)
      
      if (timeSeries[key]) {
        if (event.event_type === 'view') {
          timeSeries[key].views++
        } else if (event.event_type === 'conversion') {
          timeSeries[key].conversions++
          timeSeries[key].revenue += event.conversion_value || 0
        }
      }
    })

    return Object.entries(timeSeries).map(([date, metrics]) => ({
      date,
      ...metrics
    })).sort((a, b) => a.date.localeCompare(b.date))
  }

  private formatDateKey(date: Date, groupBy: 'day' | 'week' | 'month'): string {
    if (groupBy === 'day') {
      return date.toISOString().split('T')[0]
    } else if (groupBy === 'week') {
      const startOfWeek = new Date(date)
      startOfWeek.setDate(date.getDate() - date.getDay())
      return startOfWeek.toISOString().split('T')[0]
    } else {
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
    }
  }

  private calculateExperimentResults(
    data: PricingAnalytics[],
    experimentId: string
  ): AnalyticsResult['experimentResults'] {
    const experimentData = data.filter(event => event.experiment_id === experimentId)
    const variantResults: Record<string, { views: number; conversions: number; revenue: number }> = {}

    // Group by variant
    experimentData.forEach(event => {
      const variantId = event.variant_id || 'control'
      if (!variantResults[variantId]) {
        variantResults[variantId] = { views: 0, conversions: 0, revenue: 0 }
      }

      if (event.event_type === 'view') {
        variantResults[variantId].views++
      } else if (event.event_type === 'conversion') {
        variantResults[variantId].conversions++
        variantResults[variantId].revenue += event.conversion_value || 0
      }
    })

    // Calculate conversion rates and statistical significance
    const variants = Object.entries(variantResults).map(([variantId, metrics]) => ({
      variantId,
      views: metrics.views,
      conversions: metrics.conversions,
      conversionRate: metrics.views > 0 ? (metrics.conversions / metrics.views) * 100 : 0,
      revenue: metrics.revenue,
      statisticalSignificance: this.calculateStatisticalSignificance(metrics, variantResults)
    }))

    return {
      experimentId,
      variants
    }
  }

  private calculateStatisticalSignificance(
    variant: { views: number; conversions: number; revenue: number },
    allVariants: Record<string, { views: number; conversions: number; revenue: number }>
  ): number {
    // Simplified statistical significance calculation
    // In production, you'd want to use a proper statistical library
    const controlVariant = Object.values(allVariants)[0] // Assume first variant is control
    
    if (variant.views < 100 || controlVariant.views < 100) {
      return 0 // Not enough data
    }

    const variantRate = variant.conversions / variant.views
    const controlRate = controlVariant.conversions / controlVariant.views
    
    // Very simplified z-test approximation
    const difference = Math.abs(variantRate - controlRate)
    const pooledRate = (variant.conversions + controlVariant.conversions) / (variant.views + controlVariant.views)
    const standardError = Math.sqrt(pooledRate * (1 - pooledRate) * (1/variant.views + 1/controlVariant.views))
    
    if (standardError === 0) return 0
    
    const zScore = difference / standardError
    
    // Convert z-score to confidence level (approximation)
    if (zScore > 2.58) return 99
    if (zScore > 1.96) return 95
    if (zScore > 1.65) return 90
    return Math.round(50 + (zScore / 3.3) * 45) // Linear approximation for lower scores
  }
}