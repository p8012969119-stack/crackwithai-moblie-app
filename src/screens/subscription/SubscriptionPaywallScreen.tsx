import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../store/AuthContext';
import { DEFAULT_SUBSCRIPTION_PLANS, subscriptionApi } from '../../api/subscriptionApi';
import { RazorpayOrderData, RazorpaySuccessPayload, SubscriptionPlan } from '../../types';
import { RazorpayCheckoutModal } from '../../components/RazorpayCheckoutModal';

export const SubscriptionPaywallScreen: React.FC = () => {
  const { user, logout, refreshSubscriptionStatus, markSubscriptionActive } = useAuth();
  const [plans, setPlans] = useState<SubscriptionPlan[]>(DEFAULT_SUBSCRIPTION_PLANS);
  const [processingPlanId, setProcessingPlanId] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [checkingExisting, setCheckingExisting] = useState(false);
  const [activeOrder, setActiveOrder] = useState<RazorpayOrderData | null>(null);
  const [checkoutVisible, setCheckoutVisible] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    subscriptionApi
      .getPlans()
      .then((loaded) => {
        if (mounted && loaded.length > 0) {
          setPlans(loaded);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const handleSelectPlan = async (plan: SubscriptionPlan) => {
    if (processingPlanId || verifying) return;
    setErrorMessage(null);
    setStatusMessage(`Creating order for ${plan.name}...`);
    setProcessingPlanId(plan.id);

    try {
      const res = await subscriptionApi.createOrder(plan.id);
      if (!res.success || !res.data?.orderId) {
        throw new Error(res.message || 'Unable to start Razorpay checkout.');
      }
      setStatusMessage(null);
      setActiveOrder(res.data);
      setCheckoutVisible(true);
    } catch (err: any) {
      setStatusMessage(null);
      setErrorMessage(err?.message || 'Unable to create Razorpay order. Please try again.');
    } finally {
      setProcessingPlanId(null);
    }
  };

  const handlePaymentSuccess = async (payload: RazorpaySuccessPayload) => {
    setCheckoutVisible(false);
    setActiveOrder(null);
    setVerifying(true);
    setErrorMessage(null);
    setStatusMessage('Payment successful! Activating your subscription...');

    try {
      let verification = await subscriptionApi.verifyPayment(payload);
      if (verification.data?.requiresLogin && verification.data?.claimToken) {
        verification = await subscriptionApi.claimPayment(verification.data.claimToken);
      }

      if (!verification.success) {
        throw new Error(verification.message || 'Payment verification failed.');
      }

      await markSubscriptionActive(verification.data?.subscription);
      await refreshSubscriptionStatus();
      setStatusMessage('Subscription activated! Opening Dashboard...');
    } catch (err: any) {
      setStatusMessage(null);
      setErrorMessage(
        err?.message ||
          'Payment could not be verified automatically. Tap "Refresh Plan Status" if amount was deducted.',
      );
    } finally {
      setVerifying(false);
    }
  };

  const handleRefreshStatus = async () => {
    if (checkingExisting || verifying) return;
    setCheckingExisting(true);
    setErrorMessage(null);
    setStatusMessage('Checking your subscription status...');
    try {
      const status = await refreshSubscriptionStatus();
      if (status?.active || status?.hasActivePlan) {
        setStatusMessage('Active plan found! Opening Dashboard...');
      } else {
        setStatusMessage(null);
        setErrorMessage('No active plan found yet. Choose a plan above to unlock full access.');
      }
    } catch (err: any) {
      setStatusMessage(null);
      setErrorMessage(err?.message || 'Unable to check subscription status right now.');
    } finally {
      setCheckingExisting(false);
    }
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Popup Header */}
        <View style={styles.headerCard}>
          <View style={styles.headerTopRow}>
            <View style={styles.kickerPill}>
              <Text style={styles.kickerText}>CRACKWITHAI PRO</Text>
            </View>
            <TouchableOpacity onPress={logout} activeOpacity={0.75} style={styles.logoutBtn}>
              <Text style={styles.logoutBtnText}>Sign Out</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.title}>Choose your plan to continue</Text>
          <Text style={styles.subtitle}>
            Welcome{user?.fullName ? `, ${user.fullName.split(' ')[0]}` : ''}! Unlock all AI courses, interactive sandboxes, and official certificates.
          </Text>
        </View>

        {!!statusMessage && (
          <View style={styles.statusBanner}>
            <ActivityIndicator size="small" color="#34D399" style={{ marginRight: 8 }} />
            <Text style={styles.statusBannerText}>{statusMessage}</Text>
          </View>
        )}

        {!!errorMessage && (
          <View style={styles.errorBanner}>
            <Text style={styles.errorBannerText}>{errorMessage}</Text>
          </View>
        )}

        {/* 3 Subscription Plan Cards */}
        <View style={styles.cardsStack}>
          {plans.map((plan) => {
            const isBusy = processingPlanId === plan.id || verifying;
            const isPopular = Boolean(plan.isPopular || plan.id === 'six_months');

            return (
              <View
                key={plan.id}
                style={[styles.planCard, isPopular && styles.planCardPopular]}
              >
                <View style={styles.cardHeaderRow}>
                  <Text style={styles.planName}>{plan.name}</Text>
                  {!!plan.badge && (
                    <View style={[styles.badgePill, isPopular && styles.badgePillPopular]}>
                      <Text style={[styles.badgeText, isPopular && styles.badgeTextPopular]}>
                        {plan.badge}
                      </Text>
                    </View>
                  )}
                </View>

                {!!plan.tagline && <Text style={styles.planTagline}>{plan.tagline}</Text>}

                <View style={styles.priceRow}>
                  <Text style={styles.priceAmount}>{plan.displayPrice}</Text>
                  <Text style={styles.priceDuration}>/ {plan.displayDuration}</Text>
                </View>

                <View style={styles.divider} />

                <View style={styles.featuresList}>
                  {(plan.features || []).map((feature, idx) => (
                    <View key={idx} style={styles.featureRow}>
                      <View style={[styles.checkDot, isPopular && styles.checkDotPopular]}>
                        <Text style={styles.checkMark}>✓</Text>
                      </View>
                      <Text style={styles.featureText}>{feature}</Text>
                    </View>
                  ))}
                </View>

                <TouchableOpacity
                  style={[
                    styles.payButton,
                    isPopular && styles.payButtonPopular,
                    isBusy && styles.payButtonDisabled,
                  ]}
                  activeOpacity={0.85}
                  disabled={Boolean(processingPlanId) || verifying}
                  onPress={() => handleSelectPlan(plan)}
                >
                  {processingPlanId === plan.id ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.payButtonText}>Pay {plan.displayPrice}</Text>
                  )}
                </TouchableOpacity>
              </View>
            );
          })}
        </View>

        <TouchableOpacity
          style={styles.refreshLinkBtn}
          onPress={handleRefreshStatus}
          disabled={checkingExisting || verifying}
          activeOpacity={0.75}
        >
          {checkingExisting ? (
            <ActivityIndicator size="small" color="#A5B4FC" />
          ) : (
            <Text style={styles.refreshLinkText}>Already paid? Refresh Plan Status</Text>
          )}
        </TouchableOpacity>
      </ScrollView>

      <RazorpayCheckoutModal
        visible={checkoutVisible}
        order={activeOrder}
        user={user}
        onSuccess={handlePaymentSuccess}
        onCancel={() => {
          setCheckoutVisible(false);
          setActiveOrder(null);
          setStatusMessage(null);
          setErrorMessage('Payment cancelled. Choose any plan to continue.');
        }}
        onError={(msg) => {
          setCheckoutVisible(false);
          setActiveOrder(null);
          setStatusMessage(null);
          setErrorMessage(msg);
        }}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#070B14',
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 32,
  },
  headerCard: {
    marginBottom: 18,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  kickerPill: {
    backgroundColor: 'rgba(34, 211, 238, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(34, 211, 238, 0.35)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  kickerText: {
    color: '#67E8F9',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  logoutBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  logoutBtnText: {
    color: '#E2E8F0',
    fontSize: 12,
    fontWeight: '700',
  },
  title: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  subtitle: {
    color: '#94A3B8',
    fontSize: 14,
    lineHeight: 20,
    marginTop: 6,
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.35)',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginBottom: 14,
  },
  statusBannerText: {
    flex: 1,
    color: '#A7F3D0',
    fontSize: 13,
    fontWeight: '600',
  },
  errorBanner: {
    backgroundColor: 'rgba(244, 63, 94, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(244, 63, 94, 0.35)',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginBottom: 14,
  },
  errorBannerText: {
    color: '#FECDD3',
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  cardsStack: {
    gap: 16,
  },
  planCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
  },
  planCardPopular: {
    borderColor: '#6366F1',
    borderWidth: 2,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  planName: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
  },
  badgePill: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  badgePillPopular: {
    backgroundColor: '#EEF2FF',
    borderColor: '#C7D2FE',
  },
  badgeText: {
    color: '#059669',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  badgeTextPopular: {
    color: '#4F46E5',
  },
  planTagline: {
    color: '#64748B',
    fontSize: 13,
    marginTop: 4,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginTop: 14,
    gap: 6,
  },
  priceAmount: {
    fontSize: 34,
    fontWeight: '900',
    color: '#0F172A',
    letterSpacing: -1,
  },
  priceDuration: {
    fontSize: 14,
    fontWeight: '600',
    color: '#64748B',
  },
  divider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginVertical: 14,
  },
  featuresList: {
    gap: 9,
    marginBottom: 18,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  checkDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkDotPopular: {
    backgroundColor: 'rgba(99, 102, 241, 0.14)',
  },
  checkMark: {
    color: '#059669',
    fontSize: 11,
    fontWeight: '800',
  },
  featureText: {
    flex: 1,
    color: '#334155',
    fontSize: 13.5,
    fontWeight: '500',
  },
  payButton: {
    backgroundColor: '#0F172A',
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  payButtonPopular: {
    backgroundColor: '#4F46E5',
  },
  payButtonDisabled: {
    opacity: 0.7,
  },
  payButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  refreshLinkBtn: {
    marginTop: 20,
    alignItems: 'center',
    paddingVertical: 10,
  },
  refreshLinkText: {
    color: '#A5B4FC',
    fontSize: 13.5,
    fontWeight: '700',
  },
});
