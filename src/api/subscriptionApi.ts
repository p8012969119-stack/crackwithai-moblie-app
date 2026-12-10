import apiClient from './client';
import {
  ApiResponse,
  RazorpayOrderData,
  RazorpaySuccessPayload,
  RazorpayVerificationData,
  SubscriptionPlan,
  SubscriptionStatus,
} from '../types';

export const DEFAULT_SUBSCRIPTION_PLANS: SubscriptionPlan[] = [
  {
    id: 'three_months',
    name: '3 Months Plan',
    planType: 'monthly',
    durationUnit: 'months',
    durationValue: 3,
    amountInInr: 3999,
    currency: 'INR',
    displayPrice: '₹3,999',
    displayDuration: '3 months',
    badge: null,
    isPopular: false,
    tagline: 'Ideal for focused 3-month AI mastery',
    features: [
      'Full access to all AI courses & tracks',
      'Interactive prompt & code sandboxes',
      'Official verifiable certificates',
      'AI tools & daily practice games',
    ],
  },
  {
    id: 'six_months',
    name: '6 Months Plan',
    planType: 'multi_month',
    durationUnit: 'months',
    durationValue: 6,
    amountInInr: 6999,
    currency: 'INR',
    displayPrice: '₹6,999',
    displayDuration: '6 months',
    badge: 'MOST POPULAR',
    isPopular: true,
    tagline: 'Most popular plan for complete full-stack & AI skills',
    features: [
      'Everything in 3 Months Plan',
      '6 months uninterrupted learning access',
      'Priority full-stack & specialization updates',
      'Hands-on project & capstone guidance',
    ],
  },
  {
    id: 'twelve_months',
    name: '12 Months Plan',
    planType: 'yearly',
    durationUnit: 'months',
    durationValue: 12,
    amountInInr: 8999,
    currency: 'INR',
    displayPrice: '₹8,999',
    displayDuration: '12 months',
    badge: 'BEST VALUE',
    isPopular: false,
    tagline: 'Best value annual pass with maximum savings',
    features: [
      'Everything in 6 Months Plan',
      'Full 12 months all-access pass',
      'Resume, portfolio & career guidance',
      'All upcoming AI tools & course releases',
    ],
  },
];

const PLAN_UI_BY_ID: Record<string, Partial<SubscriptionPlan>> = Object.fromEntries(
  DEFAULT_SUBSCRIPTION_PLANS.map((plan) => [plan.id, plan]),
);

const mergePlanDetails = (plan: SubscriptionPlan): SubscriptionPlan => {
  const ui = PLAN_UI_BY_ID[plan.id];
  return {
    ...ui,
    ...plan,
    displayPrice: plan.displayPrice || ui?.displayPrice || `₹${plan.amountInInr}`,
    displayDuration: plan.displayDuration || ui?.displayDuration || `${plan.durationValue} months`,
    badge: plan.badge ?? ui?.badge ?? null,
    isPopular: plan.isPopular ?? ui?.isPopular ?? plan.id === 'six_months',
    tagline: plan.tagline || ui?.tagline || 'Full CrackWithAI Pro access',
    features: plan.features?.length ? plan.features : ui?.features || [],
  };
};

export const subscriptionApi = {
  getPlans: async (): Promise<SubscriptionPlan[]> => {
    try {
      const response = await apiClient.get<ApiResponse<SubscriptionPlan[]>>('/payments/plans', {
        timeout: 12000,
      });
      if (response.data?.success && Array.isArray(response.data.data) && response.data.data.length > 0) {
        return response.data.data.map(mergePlanDetails);
      }
    } catch {
      // Fallback to canonical plans when backend is waking or offline
    }
    return DEFAULT_SUBSCRIPTION_PLANS;
  },

  getSubscriptionStatus: async (): Promise<SubscriptionStatus> => {
    const response = await apiClient.get<ApiResponse<SubscriptionStatus>>('/subscription/status', {
      timeout: 20000,
    });
    const data = response.data?.data;
    if (data) {
      return {
        ...data,
        active: Boolean(data.active || data.hasActivePlan),
        hasActivePlan: Boolean(data.hasActivePlan || data.active),
      };
    }
    return {
      active: Boolean((response.data as any)?.hasActivePlan),
      hasActivePlan: Boolean((response.data as any)?.hasActivePlan),
      status: ((response.data as any)?.status || 'none') as SubscriptionStatus['status'],
      code: 'SUBSCRIPTION_REQUIRED',
      message: response.data?.message || 'Choose a plan to continue.',
      plan: (response.data as any)?.plan || null,
      startDate: (response.data as any)?.startDate || null,
      expiresAt: (response.data as any)?.expiresAt || null,
    };
  },

  createOrder: async (planId: string): Promise<ApiResponse<RazorpayOrderData>> => {
    const response = await apiClient.post<ApiResponse<RazorpayOrderData>>(
      '/payments/create-order',
      { planId },
      { timeout: 25000 },
    );
    return response.data;
  },

  verifyPayment: async (
    payload: RazorpaySuccessPayload,
  ): Promise<ApiResponse<RazorpayVerificationData>> => {
    const response = await apiClient.post<ApiResponse<RazorpayVerificationData>>(
      '/payments/verify',
      payload,
      { timeout: 25000 },
    );
    return response.data;
  },

  claimPayment: async (claimToken: string): Promise<ApiResponse<RazorpayVerificationData>> => {
    const response = await apiClient.post<ApiResponse<RazorpayVerificationData>>(
      '/payments/claim',
      { claimToken },
      { timeout: 20000 },
    );
    return response.data;
  },
};
