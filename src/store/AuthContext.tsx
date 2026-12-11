import React, { createContext, useContext, useEffect, useState, useCallback, ReactNode } from 'react';
import { SubscriptionStatus, User } from '../types';
import { authApi } from '../api/authApi';
import { subscriptionApi } from '../api/subscriptionApi';
import { storage } from '../services/storage';
import { setUnauthorizedListener } from '../api/client';
import { clearSession, restoreValidatedSession } from '../services/session';
import { clearCourseMemoryCache } from '../utils/courseNormalization';
import { probeFastestApiUrl } from '../constants/config';

interface AuthContextType {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  isRestoringSession: boolean;
  isCheckingSubscription: boolean;
  hasActiveSubscription: boolean;
  subscriptionStatus: SubscriptionStatus | null;
  sessionError: string | null;
  retrySession: () => Promise<void>;
  isAuthenticated: boolean;
  login: (email: string, pass: string, onAuthenticated?: () => Promise<void>) => Promise<void>;
  register: (name: string, email: string, pass: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  refreshSubscriptionStatus: (userIdOverride?: string) => Promise<SubscriptionStatus | null>;
  markSubscriptionActive: (subscription?: any) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const isCachedSubscriptionValidForUser = (
  cachedSub: SubscriptionStatus | null,
  userId?: string | null,
): boolean => {
  if (!cachedSub || !userId || cachedSub.userId !== userId) {
    return false;
  }
  if (!cachedSub.active && !cachedSub.hasActivePlan) {
    return false;
  }
  if (cachedSub.expiresAt) {
    const expMs = new Date(cachedSub.expiresAt).getTime();
    if (!Number.isNaN(expMs) && expMs <= Date.now()) {
      return false;
    }
  }
  return true;
};

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRestoringSession, setIsRestoringSession] = useState(true);
  const [isCheckingSubscription, setIsCheckingSubscription] = useState(false);
  const [subscriptionStatus, setSubscriptionStatus] = useState<SubscriptionStatus | null>(null);
  const [hasActiveSubscription, setHasActiveSubscription] = useState<boolean>(false);
  const [sessionError, setSessionError] = useState<string | null>(null);

  const persistSubscriptionStatus = useCallback(async (userId: string, status: SubscriptionStatus) => {
    const scopedStatus: SubscriptionStatus = {
      ...status,
      userId,
      active: Boolean(status.active || status.hasActivePlan),
      hasActivePlan: Boolean(status.hasActivePlan || status.active),
    };
    setSubscriptionStatus(scopedStatus);
    setHasActiveSubscription(scopedStatus.active);
    await storage.saveSubscriptionStatus(scopedStatus);
    return scopedStatus;
  }, []);

  const refreshSubscriptionStatus = useCallback(
    async (userIdOverride?: string): Promise<SubscriptionStatus | null> => {
      const targetUserId = userIdOverride || user?._id || user?.id;
      if (!targetUserId) {
        return null;
      }
      try {
        const status = await subscriptionApi.getSubscriptionStatus();
        return await persistSubscriptionStatus(targetUserId, status);
      } catch (err) {
        console.warn('[AuthContext] Failed to refresh subscription status:', err);
        return null;
      }
    },
    [persistSubscriptionStatus, user],
  );

  const markSubscriptionActive = useCallback(
    async (subscription?: any) => {
      const targetUserId = user?._id || user?.id;
      const activeStatus: SubscriptionStatus = {
        userId: targetUserId,
        active: true,
        hasActivePlan: true,
        status: 'active',
        code: 'SUBSCRIPTION_ACTIVE',
        message: 'Subscription is active.',
        plan: subscription
          ? {
              id: subscription.metadata?.planId || subscription.metadata?.lastPlanId || null,
              name: subscription.planName || 'Pro Plan',
            }
          : subscriptionStatus?.plan || null,
        startDate: subscription?.startDate || new Date().toISOString(),
        expiresAt: subscription?.endDate || null,
        subscription: subscription || null,
      };
      setSubscriptionStatus(activeStatus);
      setHasActiveSubscription(true);
      if (targetUserId) {
        await storage.saveSubscriptionStatus(activeStatus);
      }
      if (user) {
        const updatedUser = { ...user, isPremium: true } as User;
        setUser(updatedUser);
        await storage.saveUser(updatedUser);
      }
    },
    [subscriptionStatus, user],
  );

  const restoreSession = async () => {
    try {
      setIsRestoringSession(true);
      setSessionError(null);

      // Fast-path: immediately restore cached session so reloading is instantaneous
      const [cachedUser, cachedToken, cachedSub] = await Promise.all([
        storage.getUser(),
        storage.getToken(),
        storage.getSubscriptionStatus(),
      ]);

      if (cachedToken && cachedUser?._id) {
        const validCachedSub = isCachedSubscriptionValidForUser(cachedSub, cachedUser._id);
        if (validCachedSub) {
          setSubscriptionStatus(cachedSub);
          setHasActiveSubscription(true);
          setIsCheckingSubscription(false);
        } else {
          setSubscriptionStatus(cachedSub && cachedSub.userId === cachedUser._id ? cachedSub : null);
          setHasActiveSubscription(false);
          setIsCheckingSubscription(true);
        }
        setToken(cachedToken);
        setUser(cachedUser);
        setIsRestoringSession(false);
        setIsLoading(false);
      }

      // Validate session and subscription with server
      const session = await restoreValidatedSession();
      if (session) {
        setToken(session.token);
        setUser(session.user);
        const liveSub = await refreshSubscriptionStatus(session.user._id);
        if (!liveSub && !isCachedSubscriptionValidForUser(cachedSub, session.user._id)) {
          const fallbackActive = Boolean((session.user as any).isPremium);
          setHasActiveSubscription(fallbackActive);
        }
        setIsCheckingSubscription(false);
      } else if (!cachedToken || !cachedUser?._id) {
        setToken(null);
        setUser(null);
        setSubscriptionStatus(null);
        setHasActiveSubscription(false);
        setIsCheckingSubscription(false);
      }
    } catch (error: any) {
      const [cachedUser, cachedToken, cachedSub] = await Promise.all([
        storage.getUser(),
        storage.getToken(),
        storage.getSubscriptionStatus(),
      ]);
      if (cachedUser?._id && cachedToken) {
        setToken(cachedToken);
        setUser(cachedUser);
        setHasActiveSubscription(
          isCachedSubscriptionValidForUser(cachedSub, cachedUser._id) ||
            Boolean((cachedUser as any).isPremium),
        );
        setIsCheckingSubscription(false);
      } else {
        setSessionError(error.message || 'Unable to verify your session. Please try again.');
        setIsCheckingSubscription(false);
      }
    } finally {
      setIsRestoringSession(false);
      setIsLoading(false);
      setIsCheckingSubscription(false);
    }
  };

  useEffect(() => {
    probeFastestApiUrl().catch(() => {});
    setUnauthorizedListener(() => {
      setToken(null);
      setUser(null);
      setSubscriptionStatus(null);
      setHasActiveSubscription(false);
      setIsCheckingSubscription(false);
      setSessionError(null);
    });
    restoreSession();
    return () => {
      setUnauthorizedListener(null);
    };
  }, []);

  const login = async (email: string, pass: string, onAuthenticated?: () => Promise<void>) => {
    setIsLoading(true);
    setIsCheckingSubscription(true);
    try {
      const response = await authApi.login({ email, password: pass });
      if (response.success && response.data) {
        const { token: jwtToken, user: userData, subscriptionStatus: inlineSub } = response.data;
        if (!jwtToken || !userData?._id) throw new Error('Login did not return a valid session. Please try again.');
        // Clear any in-memory course caches before switching user session
        clearCourseMemoryCache();
        // Persist token and user profile in parallel for minimum latency
        await Promise.all([
          storage.saveToken(jwtToken),
          storage.saveUser(userData),
          storage.removeSubscriptionStatus(),
        ]);

        // Use inline subscription status from login response when provided to eliminate a second HTTP roundtrip.
        if (inlineSub) {
          await persistSubscriptionStatus(userData._id, inlineSub);
        } else {
          try {
            const liveSub = await subscriptionApi.getSubscriptionStatus();
            await persistSubscriptionStatus(userData._id, liveSub);
          } catch {
            const fallbackActive = Boolean((userData as any).isPremium);
            setSubscriptionStatus(null);
            setHasActiveSubscription(fallbackActive);
          }
        }

        setToken(jwtToken);
        setUser(userData);
        setIsCheckingSubscription(false);

        if (onAuthenticated) {
          void onAuthenticated().catch(() => {});
        }
      } else {
        throw new Error(response.message || 'Login failed');
      }
    } finally {
      setIsCheckingSubscription(false);
      setIsLoading(false);
    }
  };

  const register = async (name: string, email: string, pass: string) => {
    setIsLoading(true);
    try {
      const response = await authApi.register({ name, email, password: pass });
      if (!response.success) {
        throw new Error(response.message || 'Registration failed');
      }
      // After registration, auto-login
      await login(email, pass);
    } finally {
      setIsLoading(false);
    }
  };

  const logout = async () => {
    setIsLoading(true);
    // Instant client-side state and auth session purge for immediate navigation
    setToken(null);
    setUser(null);
    setSubscriptionStatus(null);
    setHasActiveSubscription(false);
    setIsCheckingSubscription(false);
    setSessionError(null);
    try {
      await clearSession();
    } catch (_) {}
    setIsLoading(false);

    // Asynchronously notify server fire-and-forget without blocking user
    void authApi.logout().catch((e) => {
      console.warn('[AuthContext] Background logout notice:', e);
    });
  };

  const refreshProfile = useCallback(async () => {
    try {
      const res = await authApi.getProfile();
      if (res.success && res.data) {
        setUser(res.data);
        await storage.saveUser(res.data);
      }
    } catch (err) {
      console.warn('[AuthContext] Refresh profile failed:', err);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isLoading,
        isRestoringSession,
        isCheckingSubscription,
        hasActiveSubscription,
        subscriptionStatus,
        sessionError,
        retrySession: restoreSession,
        isAuthenticated: Boolean(token && user),
        login,
        register,
        logout,
        refreshProfile,
        refreshSubscriptionStatus,
        markSubscriptionActive,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
