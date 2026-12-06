import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseServerClient } from '@nextsaas/supabase'
import { ExperimentOrchestrator } from '@nextsaas/billing'
import type { ExperimentContext } from '@nextsaas/billing'

export async function POST(request: NextRequest) {
  try {
    const supabase = getSupabaseServerClient()
    
    // Get authenticated user (optional for experiments)
    const { data: { user } } = await supabase.auth.getUser()

    const body = await request.json()
    const {
      experimentId,
      organizationId,
      sessionId,
      countryCode,
      deviceType,
      userAgent,
      planId,
      referrer,
      utmParams,
      autoAssign = false
    } = body

    if (!organizationId || !sessionId) {
      return NextResponse.json(
        { error: 'Missing required fields: organizationId, sessionId' },
        { status: 400 }
      )
    }

    const context: ExperimentContext = {
      userId: user?.id,
      sessionId,
      organizationId,
      countryCode,
      deviceType,
      userAgent,
      planId,
      referrer,
      utmParams
    }

    const orchestrator = new ExperimentOrchestrator()

    if (autoAssign) {
      // Auto-assign to all relevant experiments
      const assignments = await orchestrator.autoAssignToExperiments(context)
      
      return NextResponse.json({
        success: true,
        assignments,
        sessionExperiments: orchestrator.getSessionExperiments(sessionId)
      })
    } else if (experimentId) {
      // Assign to specific experiment
      const assignment = await orchestrator.assignToExperiment(experimentId, context)
      
      if (!assignment) {
        return NextResponse.json(
          { error: 'Failed to assign to experiment' },
          { status: 400 }
        )
      }

      return NextResponse.json({
        success: true,
        assignment,
        sessionExperiments: orchestrator.getSessionExperiments(sessionId)
      })
    } else {
      return NextResponse.json(
        { error: 'Either experimentId or autoAssign must be provided' },
        { status: 400 }
      )
    }

  } catch (error) {
    console.error('Error assigning to experiment:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams
    const sessionId = searchParams.get('sessionId')
    const organizationId = searchParams.get('organizationId')

    if (!sessionId || !organizationId) {
      return NextResponse.json(
        { error: 'Missing required parameters: sessionId, organizationId' },
        { status: 400 }
      )
    }

    const orchestrator = new ExperimentOrchestrator()
    
    // Get active experiments for the organization
    const activeExperiments = await orchestrator.getActiveExperiments(organizationId)
    
    // Get current session assignments
    const sessionExperiments = orchestrator.getSessionExperiments(sessionId)

    return NextResponse.json({
      success: true,
      activeExperiments: activeExperiments.map(exp => ({
        id: exp.id,
        name: exp.name,
        status: exp.status,
        variants: exp.variants
      })),
      sessionAssignments: sessionExperiments
    })

  } catch (error) {
    console.error('Error fetching experiment assignments:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}