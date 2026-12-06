import { getSupabaseBrowserClient } from '@nextsaas/supabase'
import { PricingExperimentManager, ExperimentSessionManager } from '@nextsaas/database'
import type { PricingExperiment, PricingAnalytics } from '@nextsaas/database'
import { PricingConfigManager } from '../pricing/pricing-config-manager'

export interface ExperimentContext {
  userId?: string
  sessionId: string
  organizationId: string
  countryCode?: string
  deviceType?: 'desktop' | 'mobile' | 'tablet'
  userAgent?: string
  planId?: string
  referrer?: string
  utmParams?: {
    source?: string
    medium?: string
    campaign?: string
  }
}

export interface ExperimentResult {
  experimentId: string
  variantId: string
  experimentName: string
  variantName: string
  isEligible: boolean
  assignedAt: Date
}

export interface ExperimentMetrics {
  experimentId: string
  variants: Array<{
    variantId: string
    variantName: string
    views: number
    conversions: number
    conversionRate: number
    revenue: number
    averageRevenuePerUser: number
    statisticalSignificance?: {
      isSignificant: boolean
      pValue: number
      confidenceInterval: [number, number]
      liftPercentage: number
    }
  }>
  recommendations: {
    action: 'continue' | 'stop_and_implement' | 'stop_and_revert' | 'needs_more_data'
    winningVariant?: string
    reasoning: string[]
    confidence: number
  }
  totalViews: number
  totalConversions: number
  experimentDuration: number
  status: 'running' | 'completed' | 'stopped'
}

export class ExperimentOrchestrator {
  private supabase = getSupabaseBrowserClient()
  private pricingConfigManager = new PricingConfigManager()

  /**
   * Assign user to experiment variant
   */
  async assignToExperiment(
    experimentId: string,
    context: ExperimentContext
  ): Promise<ExperimentResult | null> {
    try {
      // Get experiment details
      const { data: experiment, error } = await this.supabase
        .from('pricing_experiments')
        .select('*')
        .eq('id', experimentId)
        .single()

      if (error || !experiment) {
        console.error('Experiment not found:', error)
        return null
      }

      // Check if user is eligible
      const isEligible = PricingExperimentManager.isEligible(experiment, context)
      
      if (!isEligible) {
        return {
          experimentId,
          variantId: 'ineligible',
          experimentName: experiment.name,
          variantName: 'Ineligible',
          isEligible: false,
          assignedAt: new Date()
        }
      }

      // Check for existing assignment
      let variantId = ExperimentSessionManager.getAssignedVariant(experimentId, context.sessionId)
      
      // If no existing assignment, select variant
      if (!variantId) {
        const selectedVariant = PricingExperimentManager.selectVariant(
          experiment,
          context.sessionId,
          context.userId
        )
        
        if (!selectedVariant) {
          return null
        }

        variantId = selectedVariant.id
        
        // Store assignment
        ExperimentSessionManager.setAssignedVariant(experimentId, variantId, context.sessionId)
        
        // Store in browser if available
        ExperimentSessionManager.storeAssignmentInBrowser(experimentId, variantId, context.sessionId)
      }

      // Record assignment in database
      await this.recordAssignment(experimentId, variantId, context)

      const variant = experiment.variants.find((v: any) => v.id === variantId)

      return {
        experimentId,
        variantId,
        experimentName: experiment.name,
        variantName: variant?.name || 'Unknown',
        isEligible: true,
        assignedAt: new Date()
      }

    } catch (error) {
      console.error('Error assigning to experiment:', error)
      return null
    }
  }

  /**
   * Get all active experiments for an organization
   */
  async getActiveExperiments(organizationId: string): Promise<PricingExperiment[]> {
    try {
      const { data: experiments, error } = await this.supabase
        .from('pricing_experiments')
        .select('*')
        .eq('organization_id', organizationId)
        .eq('status', 'active')
        .lte('start_date', new Date().toISOString())
        .or('end_date.is.null,end_date.gte.' + new Date().toISOString())

      if (error) {
        console.error('Error fetching active experiments:', error)
        return []
      }

      return experiments || []

    } catch (error) {
      console.error('Error getting active experiments:', error)
      return []
    }
  }

  /**
   * Auto-assign user to all relevant experiments
   */
  async autoAssignToExperiments(context: ExperimentContext): Promise<ExperimentResult[]> {
    try {
      const activeExperiments = await this.getActiveExperiments(context.organizationId)
      const assignments: ExperimentResult[] = []

      for (const experiment of activeExperiments) {
        const assignment = await this.assignToExperiment(experiment.id, context)
        if (assignment) {
          assignments.push(assignment)
        }
      }

      return assignments

    } catch (error) {
      console.error('Error auto-assigning to experiments:', error)
      return []
    }
  }

  /**
   * Get experiment metrics and analysis
   */
  async getExperimentMetrics(experimentId: string): Promise<ExperimentMetrics | null> {
    try {
      // Get experiment details
      const { data: experiment, error: expError } = await this.supabase
        .from('pricing_experiments')
        .select('*')
        .eq('id', experimentId)
        .single()

      if (expError || !experiment) {
        return null
      }

      // Get analytics data
      const { data: analyticsData, error: analyticsError } = await this.supabase
        .from('pricing_analytics')
        .select('*')
        .eq('experiment_id', experimentId)

      if (analyticsError) {
        console.error('Error fetching analytics data:', analyticsError)
        return null
      }

      // Calculate metrics per variant
      const variantMetrics = this.calculateVariantMetrics(experiment, analyticsData || [])
      
      // Generate recommendations
      const recommendations = PricingExperimentManager.generateRecommendations(
        experiment,
        variantMetrics.map(v => ({
          variantId: v.variantId,
          views: v.views,
          conversions: v.conversions,
          revenue: v.revenue
        }))
      )

      // Calculate experiment duration
      const startDate = new Date(experiment.start_date || experiment.created_at)
      const endDate = experiment.end_date ? new Date(experiment.end_date) : new Date()
      const experimentDuration = Math.floor((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24))

      const totalViews = variantMetrics.reduce((sum, v) => sum + v.views, 0)
      const totalConversions = variantMetrics.reduce((sum, v) => sum + v.conversions, 0)

      return {
        experimentId,
        variants: variantMetrics,
        recommendations: {
          action: recommendations.recommendedAction,
          winningVariant: recommendations.winningVariant,
          reasoning: recommendations.reasoning,
          confidence: recommendations.confidence
        },
        totalViews,
        totalConversions,
        experimentDuration,
        status: experiment.status
      }

    } catch (error) {
      console.error('Error getting experiment metrics:', error)
      return null
    }
  }

  /**
   * Start an experiment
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
   * Stop an experiment
   */
  async stopExperiment(
    experimentId: string,
    winnerVariantId?: string,
    reason?: string
  ): Promise<boolean> {
    try {
      const updateData: any = {
        status: 'completed',
        end_date: new Date().toISOString()
      }

      if (winnerVariantId) {
        updateData.winner_variant_id = winnerVariantId
      }

      if (reason) {
        updateData.results_summary = { stop_reason: reason }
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
   * Implement winning variant
   */
  async implementWinningVariant(
    experimentId: string,
    variantId: string
  ): Promise<boolean> {
    try {
      // Get experiment and variant details
      const { data: experiment } = await this.supabase
        .from('pricing_experiments')
        .select('*')
        .eq('id', experimentId)
        .single()

      if (!experiment) {
        return false
      }

      const winningVariant = experiment.variants.find((v: any) => v.id === variantId)
      if (!winningVariant) {
        return false
      }

      // Create new pricing configuration based on winning variant
      const configurationData = {
        experiment_winner: {
          experiment_id: experimentId,
          variant_id: variantId,
          implemented_at: new Date().toISOString(),
          configuration: winningVariant.configuration
        },
        ...winningVariant.configuration
      }

      const success = await this.pricingConfigManager.createPricingConfiguration({
        organizationId: experiment.organization_id,
        name: `Winner from ${experiment.name} - ${winningVariant.name}`,
        description: `Automatically implemented winner from experiment: ${experiment.name}`,
        pricingModel: 'hybrid',
        configurationData,
        isActive: true
      })

      if (success) {
        // Mark experiment as implemented
        await this.supabase
          .from('pricing_experiments')
          .update({
            status: 'implemented',
            winner_variant_id: variantId,
            results_summary: {
              implemented_at: new Date().toISOString(),
              configuration_created: true
            }
          })
          .eq('id', experimentId)

        return true
      }

      return false

    } catch (error) {
      console.error('Error implementing winning variant:', error)
      return false
    }
  }

  /**
   * Get experiment assignments for a session
   */
  getSessionExperiments(sessionId: string): Record<string, string> {
    return ExperimentSessionManager.getSessionAssignments(sessionId)
  }

  /**
   * Record experiment assignment in database
   */
  private async recordAssignment(
    experimentId: string,
    variantId: string,
    context: ExperimentContext
  ): Promise<void> {
    try {
      // Record in analytics table as assignment event
      await this.supabase
        .from('pricing_analytics')
        .insert([{
          organization_id: context.organizationId,
          user_id: context.userId,
          session_id: context.sessionId,
          event_type: 'assignment',
          experiment_id: experimentId,
          variant_id: variantId,
          timestamp: new Date().toISOString(),
          attribution_data: {
            country_code: context.countryCode,
            device_type: context.deviceType,
            user_agent: context.userAgent,
            plan_id: context.planId,
            referrer: context.referrer,
            utm_source: context.utmParams?.source,
            utm_medium: context.utmParams?.medium,
            utm_campaign: context.utmParams?.campaign
          }
        }])

    } catch (error) {
      console.error('Error recording assignment:', error)
    }
  }

  /**
   * Calculate metrics for each variant
   */
  private calculateVariantMetrics(
    experiment: PricingExperiment,
    analyticsData: PricingAnalytics[]
  ) {
    const variantMetrics: Array<{
      variantId: string
      variantName: string
      views: number
      conversions: number
      conversionRate: number
      revenue: number
      averageRevenuePerUser: number
      statisticalSignificance?: any
    }> = []

    // Group analytics by variant
    const variantData = new Map<string, PricingAnalytics[]>()
    
    analyticsData.forEach(event => {
      const variantId = event.variant_id || 'control'
      if (!variantData.has(variantId)) {
        variantData.set(variantId, [])
      }
      variantData.get(variantId)!.push(event)
    })

    // Calculate metrics for each variant
    experiment.variants.forEach((variant: any) => {
      const events = variantData.get(variant.id) || []
      
      const views = events.filter(e => e.event_type === 'view' || e.event_type === 'assignment').length
      const conversions = events.filter(e => e.event_type === 'conversion').length
      const conversionRate = views > 0 ? (conversions / views) * 100 : 0
      
      const revenue = events
        .filter(e => e.event_type === 'conversion')
        .reduce((sum, e) => sum + (e.conversion_value || 0), 0)
      
      const averageRevenuePerUser = conversions > 0 ? revenue / conversions : 0

      variantMetrics.push({
        variantId: variant.id,
        variantName: variant.name,
        views,
        conversions,
        conversionRate,
        revenue,
        averageRevenuePerUser
      })
    })

    // Add statistical significance for test variants (compared to control)
    if (variantMetrics.length > 1) {
      const controlVariant = variantMetrics[0] // Assume first is control
      
      for (let i = 1; i < variantMetrics.length; i++) {
        const testVariant = variantMetrics[i]
        
        if (controlVariant.views >= 30 && testVariant.views >= 30) {
          const significance = PricingExperimentManager.calculateStatisticalSignificance(
            { views: controlVariant.views, conversions: controlVariant.conversions },
            { views: testVariant.views, conversions: testVariant.conversions },
            experiment.confidence_level || 95
          )
          
          variantMetrics[i].statisticalSignificance = significance
        }
      }
    }

    return variantMetrics
  }
}