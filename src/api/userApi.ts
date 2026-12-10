import apiClient from './client';
import { ApiResponse, DashboardData, User } from '../types';
import { storage } from '../services/storage';

export const userApi = {
  getDashboard: async (signal?: AbortSignal, period: string = 'This Month'): Promise<ApiResponse<DashboardData>> => {
    const response = await apiClient.get<ApiResponse<DashboardData>>('/auth/dashboard', {
      params: { period },
      signal,
    });
    if (response.data?.success && response.data?.data) {
      return response.data;
    }
    throw new Error(response.data?.message || 'Unable to load dashboard data.');
  },

  getProfile: async (): Promise<ApiResponse<User>> => {
    const response = await apiClient.get<ApiResponse<User>>('/auth/profile');
    if (response.data?.success && response.data?.data) {
      return response.data;
    }
    throw new Error(response.data?.message || 'Unable to load user profile.');
  },

  updateProfile: async (payload: Partial<User> & { currentPassword?: string; newPassword?: string; twoFactorEnabled?: boolean }): Promise<ApiResponse<User>> => {
    const response = await apiClient.put<ApiResponse<User>>('/auth/profile', payload);
    if (response.data?.success && response.data?.data) {
      const updated = response.data.data;
      const stored = await storage.getUser();
      if (stored) {
        await storage.saveUser({ ...stored, ...updated, avatar: payload.avatar || updated?.avatar || stored.avatar });
      }
      return response.data;
    }
    throw new Error(response.data?.message || 'Failed to update profile.');
  },
};
