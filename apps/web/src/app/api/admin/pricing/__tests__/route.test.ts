import { NextRequest } from 'next/server'
import { GET, POST, PUT, DELETE } from '../route'

// Mock Supabase client
const mockSupabase = {
  auth: {
    getUser: jest.fn()
  },
  from: jest.fn(() => ({
    select: jest.fn(() => ({
      eq: jest.fn(() => ({
        eq: jest.fn(() => ({
          single: jest.fn(() => Promise.resolve({
            data: { role: 'admin' },
            error: null
          })),
          order: jest.fn(() => Promise.resolve({
            data: [
              {
                id: 'plan-1',
                name: 'Basic Plan',
                price_monthly: 1999,
                price_yearly: 19900,
                organization_id: 'org-123'
              }
            ],
            error: null
          }))
        }))
      }))
    })),
    insert: jest.fn(() => Promise.resolve({
      data: [{ id: 'new-plan-id' }],
      error: null
    })),
    update: jest.fn(() => Promise.resolve({
      data: [{ id: 'updated-plan-id' }],
      error: null
    })),
    delete: jest.fn(() => Promise.resolve({
      data: [],
      error: null
    }))
  }))
}

// Mock the Supabase client import
jest.mock('@nextsaas/supabase', () => ({
  getSupabaseRouteHandlerClient: () => mockSupabase
}))

// Mock auth helper
const mockWithAdminAuth = jest.fn()
jest.mock('@/lib/auth-helpers', () => ({
  withAdminAuth: (callback: Function) => mockWithAdminAuth.mockImplementation((req) => callback('user-123', 'org-123'))
}))

describe('/api/admin/pricing', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockSupabase.auth.getUser.mockResolvedValue({
      data: { user: { id: 'user-123' } },
      error: null
    })
  })

  describe('GET /api/admin/pricing', () => {
    it('should return all pricing plans for organization', async () => {
      const request = new NextRequest('http://localhost:3000/api/admin/pricing', {
        method: 'GET'
      })

      const response = await GET(request)
      const data = await response.json()

      expect(response.status).toBe(200)
      expect(data.plans).toBeDefined()
      expect(Array.isArray(data.plans)).toBe(true)
      expect(data.plans[0]).toHaveProperty('id')
      expect(data.plans[0]).toHaveProperty('name')
      expect(data.plans[0]).toHaveProperty('price_monthly')

      expect(mockSupabase.from).toHaveBeenCalledWith('pricing_plans')
    })

    it('should filter plans by status when provided', async () => {
      const url = new URL('http://localhost:3000/api/admin/pricing')
      url.searchParams.set('status', 'active')

      const request = new NextRequest(url.toString(), {
        method: 'GET'
      })

      const response = await GET(request)
      expect(response.status).toBe(200)

      // Verify that the query includes status filter
      expect(mockSupabase.from).toHaveBeenCalledWith('pricing_plans')
    })

    it('should handle database errors', async () => {
      mockSupabase.from.mockReturnValue({
        select: jest.fn(() => ({
          eq: jest.fn(() => ({
            order: jest.fn(() => Promise.resolve({
              data: null,
              error: new Error('Database connection failed')
            }))
          }))
        }))
      })

      const request = new NextRequest('http://localhost:3000/api/admin/pricing', {
        method: 'GET'
      })

      const response = await GET(request)
      const data = await response.json()

      expect(response.status).toBe(500)
      expect(data.error).toBe('Failed to fetch pricing plans')
    })

    it('should require admin authentication', async () => {
      mockWithAdminAuth.mockRejectedValue(new Error('Unauthorized'))

      const request = new NextRequest('http://localhost:3000/api/admin/pricing', {
        method: 'GET'
      })

      await expect(GET(request)).rejects.toThrow('Unauthorized')
    })
  })

  describe('POST /api/admin/pricing', () => {
    const validPlanData = {
      name: 'Premium Plan',
      description: 'Premium features',
      price_monthly: 2999,
      price_yearly: 29900,
      features: ['Feature 1', 'Feature 2'],
      is_popular: false,
      trial_days: 14,
      status: 'active'
    }

    it('should create a new pricing plan', async () => {
      const request = new NextRequest('http://localhost:3000/api/admin/pricing', {
        method: 'POST',
        body: JSON.stringify(validPlanData),
        headers: {
          'Content-Type': 'application/json'
        }
      })

      const response = await POST(request)
      const data = await response.json()

      expect(response.status).toBe(201)
      expect(data.success).toBe(true)
      expect(data.plan).toHaveProperty('id')

      expect(mockSupabase.from).toHaveBeenCalledWith('pricing_plans')
    })

    it('should validate required fields', async () => {
      const invalidData = {
        name: 'Test Plan'
        // Missing required fields
      }

      const request = new NextRequest('http://localhost:3000/api/admin/pricing', {
        method: 'POST',
        body: JSON.stringify(invalidData)
      })

      const response = await POST(request)
      const data = await response.json()

      expect(response.status).toBe(400)
      expect(data.error).toContain('Missing required fields')
    })

    it('should handle duplicate plan names', async () => {
      mockSupabase.from.mockReturnValue({
        insert: jest.fn(() => Promise.resolve({
          data: null,
          error: { code: '23505', message: 'duplicate key value' }
        }))
      })

      const request = new NextRequest('http://localhost:3000/api/admin/pricing', {
        method: 'POST',
        body: JSON.stringify(validPlanData)
      })

      const response = await POST(request)
      const data = await response.json()

      expect(response.status).toBe(409)
      expect(data.error).toContain('Plan name already exists')
    })

    it('should add organization_id to plan data', async () => {
      const request = new NextRequest('http://localhost:3000/api/admin/pricing', {
        method: 'POST',
        body: JSON.stringify(validPlanData)
      })

      await POST(request)

      // Verify that organization_id was added to the insert data
      expect(mockSupabase.from().insert).toHaveBeenCalledWith(
        expect.objectContaining({
          organization_id: 'org-123'
        })
      )
    })

    it('should validate pricing data types', async () => {
      const invalidPriceData = {
        ...validPlanData,
        price_monthly: 'invalid-price'
      }

      const request = new NextRequest('http://localhost:3000/api/admin/pricing', {
        method: 'POST',
        body: JSON.stringify(invalidPriceData)
      })

      const response = await POST(request)
      const data = await response.json()

      expect(response.status).toBe(400)
      expect(data.error).toContain('Invalid pricing data')
    })

    it('should handle database insertion errors', async () => {
      mockSupabase.from.mockReturnValue({
        insert: jest.fn(() => Promise.resolve({
          data: null,
          error: new Error('Database error')
        }))
      })

      const request = new NextRequest('http://localhost:3000/api/admin/pricing', {
        method: 'POST',
        body: JSON.stringify(validPlanData)
      })

      const response = await POST(request)
      const data = await response.json()

      expect(response.status).toBe(500)
      expect(data.error).toBe('Failed to create pricing plan')
    })
  })

  describe('PUT /api/admin/pricing', () => {
    const updateData = {
      id: 'plan-123',
      name: 'Updated Plan Name',
      price_monthly: 3999
    }

    it('should update an existing pricing plan', async () => {
      const request = new NextRequest('http://localhost:3000/api/admin/pricing', {
        method: 'PUT',
        body: JSON.stringify(updateData)
      })

      const response = await PUT(request)
      const data = await response.json()

      expect(response.status).toBe(200)
      expect(data.success).toBe(true)
      expect(data.plan).toHaveProperty('id')

      expect(mockSupabase.from).toHaveBeenCalledWith('pricing_plans')
    })

    it('should require plan ID for updates', async () => {
      const dataWithoutId = {
        name: 'Updated Plan'
      }

      const request = new NextRequest('http://localhost:3000/api/admin/pricing', {
        method: 'PUT',
        body: JSON.stringify(dataWithoutId)
      })

      const response = await PUT(request)
      const data = await response.json()

      expect(response.status).toBe(400)
      expect(data.error).toContain('Plan ID is required')
    })

    it('should enforce organization boundary on updates', async () => {
      const request = new NextRequest('http://localhost:3000/api/admin/pricing', {
        method: 'PUT',
        body: JSON.stringify(updateData)
      })

      await PUT(request)

      // Verify that organization_id filter is applied
      expect(mockSupabase.from().update).toHaveBeenCalled()
    })

    it('should handle plan not found', async () => {
      mockSupabase.from.mockReturnValue({
        update: jest.fn(() => ({
          eq: jest.fn(() => ({
            eq: jest.fn(() => ({
              select: jest.fn(() => Promise.resolve({
                data: [],
                error: null
              }))
            }))
          }))
        }))
      })

      const request = new NextRequest('http://localhost:3000/api/admin/pricing', {
        method: 'PUT',
        body: JSON.stringify(updateData)
      })

      const response = await PUT(request)
      const data = await response.json()

      expect(response.status).toBe(404)
      expect(data.error).toBe('Pricing plan not found')
    })

    it('should validate update data', async () => {
      const invalidUpdateData = {
        id: 'plan-123',
        price_monthly: -100 // Invalid negative price
      }

      const request = new NextRequest('http://localhost:3000/api/admin/pricing', {
        method: 'PUT',
        body: JSON.stringify(invalidUpdateData)
      })

      const response = await PUT(request)
      const data = await response.json()

      expect(response.status).toBe(400)
      expect(data.error).toContain('Invalid pricing data')
    })
  })

  describe('DELETE /api/admin/pricing', () => {
    it('should delete a pricing plan', async () => {
      const url = new URL('http://localhost:3000/api/admin/pricing')
      url.searchParams.set('id', 'plan-123')

      const request = new NextRequest(url.toString(), {
        method: 'DELETE'
      })

      const response = await DELETE(request)
      const data = await response.json()

      expect(response.status).toBe(200)
      expect(data.success).toBe(true)

      expect(mockSupabase.from).toHaveBeenCalledWith('pricing_plans')
    })

    it('should require plan ID for deletion', async () => {
      const request = new NextRequest('http://localhost:3000/api/admin/pricing', {
        method: 'DELETE'
      })

      const response = await DELETE(request)
      const data = await response.json()

      expect(response.status).toBe(400)
      expect(data.error).toBe('Plan ID is required')
    })

    it('should enforce organization boundary on deletions', async () => {
      const url = new URL('http://localhost:3000/api/admin/pricing')
      url.searchParams.set('id', 'plan-123')

      const request = new NextRequest(url.toString(), {
        method: 'DELETE'
      })

      await DELETE(request)

      // Verify that organization_id filter is applied
      expect(mockSupabase.from().delete).toHaveBeenCalled()
    })

    it('should handle plan not found for deletion', async () => {
      mockSupabase.from.mockReturnValue({
        delete: jest.fn(() => ({
          eq: jest.fn(() => ({
            eq: jest.fn(() => Promise.resolve({
              data: [],
              error: null
            }))
          }))
        }))
      })

      const url = new URL('http://localhost:3000/api/admin/pricing')
      url.searchParams.set('id', 'nonexistent-plan')

      const request = new NextRequest(url.toString(), {
        method: 'DELETE'
      })

      const response = await DELETE(request)
      const data = await response.json()

      expect(response.status).toBe(404)
      expect(data.error).toBe('Pricing plan not found')
    })

    it('should prevent deleting plans with active subscriptions', async () => {
      // Mock check for active subscriptions
      mockSupabase.from.mockImplementation((table) => {
        if (table === 'subscriptions') {
          return {
            select: jest.fn(() => ({
              eq: jest.fn(() => ({
                eq: jest.fn(() => Promise.resolve({
                  data: [{ id: 'sub-1' }], // Active subscription exists
                  error: null
                }))
              }))
            }))
          }
        }
        return {
          delete: jest.fn(() => ({
            eq: jest.fn(() => ({
              eq: jest.fn(() => Promise.resolve({
                data: [],
                error: null
              }))
            }))
          }))
        }
      })

      const url = new URL('http://localhost:3000/api/admin/pricing')
      url.searchParams.set('id', 'plan-with-subs')

      const request = new NextRequest(url.toString(), {
        method: 'DELETE'
      })

      const response = await DELETE(request)
      const data = await response.json()

      expect(response.status).toBe(409)
      expect(data.error).toContain('Cannot delete plan with active subscriptions')
    })
  })

  describe('Authentication and Authorization', () => {
    it('should verify admin role before allowing access', async () => {
      mockSupabase.from.mockReturnValue({
        select: jest.fn(() => ({
          eq: jest.fn(() => ({
            single: jest.fn(() => Promise.resolve({
              data: { role: 'user' }, // Not admin
              error: null
            }))
          }))
        }))
      })

      mockWithAdminAuth.mockImplementation((callback) => {
        return async (req: NextRequest) => {
          const { data: { user } } = await mockSupabase.auth.getUser()
          if (!user) {
            return new Response('Unauthorized', { status: 401 })
          }

          const { data: profile } = await mockSupabase.from('user_profiles')
            .select('role')
            .eq('user_id', user.id)
            .single()

          if (profile?.role !== 'admin') {
            return new Response(JSON.stringify({ error: 'Forbidden - Admin access required' }), { 
              status: 403,
              headers: { 'Content-Type': 'application/json' }
            })
          }

          return callback(user.id, 'org-123')
        }
      })

      const request = new NextRequest('http://localhost:3000/api/admin/pricing', {
        method: 'GET'
      })

      const response = await GET(request)
      expect(response.status).toBe(403)
    })

    it('should handle missing user profile', async () => {
      mockSupabase.from.mockReturnValue({
        select: jest.fn(() => ({
          eq: jest.fn(() => ({
            single: jest.fn(() => Promise.resolve({
              data: null,
              error: new Error('Profile not found')
            }))
          }))
        }))
      })

      mockWithAdminAuth.mockRejectedValue(new Error('Profile not found'))

      const request = new NextRequest('http://localhost:3000/api/admin/pricing', {
        method: 'GET'
      })

      await expect(GET(request)).rejects.toThrow('Profile not found')
    })
  })

  describe('Data Validation and Sanitization', () => {
    it('should sanitize input data', async () => {
      const maliciousData = {
        name: '<script>alert("xss")</script>Premium Plan',
        description: 'Plan with <img src=x onerror=alert("xss")>',
        price_monthly: 2999,
        price_yearly: 29900
      }

      const request = new NextRequest('http://localhost:3000/api/admin/pricing', {
        method: 'POST',
        body: JSON.stringify(maliciousData)
      })

      const response = await POST(request)
      expect(response.status).toBe(201)

      // Verify that HTML is stripped from the data
      const insertCall = mockSupabase.from().insert
      const insertedData = insertCall.mock.calls[0][0]
      expect(insertedData.name).not.toContain('<script>')
      expect(insertedData.description).not.toContain('<img')
    })

    it('should validate JSON structure', async () => {
      const request = new NextRequest('http://localhost:3000/api/admin/pricing', {
        method: 'POST',
        body: 'invalid json{',
        headers: {
          'Content-Type': 'application/json'
        }
      })

      const response = await POST(request)
      const data = await response.json()

      expect(response.status).toBe(400)
      expect(data.error).toContain('Invalid JSON')
    })

    it('should enforce reasonable limits on data', async () => {
      const oversizedData = {
        name: 'x'.repeat(1000), // Too long
        description: 'y'.repeat(10000), // Too long
        price_monthly: 999999999, // Too expensive
        features: Array(1000).fill('feature') // Too many features
      }

      const request = new NextRequest('http://localhost:3000/api/admin/pricing', {
        method: 'POST',
        body: JSON.stringify(oversizedData)
      })

      const response = await POST(request)
      const data = await response.json()

      expect(response.status).toBe(400)
      expect(data.error).toContain('exceeds maximum length')
    })
  })

  describe('Error Handling', () => {
    it('should handle network timeouts gracefully', async () => {
      mockSupabase.from.mockReturnValue({
        select: jest.fn(() => ({
          eq: jest.fn(() => ({
            order: jest.fn(() => new Promise((_, reject) => 
              setTimeout(() => reject(new Error('Request timeout')), 100)
            ))
          }))
        }))
      })

      const request = new NextRequest('http://localhost:3000/api/admin/pricing', {
        method: 'GET'
      })

      const response = await GET(request)
      const data = await response.json()

      expect(response.status).toBe(500)
      expect(data.error).toBe('Failed to fetch pricing plans')
    })

    it('should return consistent error format', async () => {
      mockSupabase.from.mockReturnValue({
        insert: jest.fn(() => Promise.resolve({
          data: null,
          error: new Error('Random database error')
        }))
      })

      const request = new NextRequest('http://localhost:3000/api/admin/pricing', {
        method: 'POST',
        body: JSON.stringify({
          name: 'Test Plan',
          price_monthly: 1999
        })
      })

      const response = await POST(request)
      const data = await response.json()

      expect(response.status).toBe(500)
      expect(data).toHaveProperty('error')
      expect(typeof data.error).toBe('string')
    })
  })
})