import apiClient from './client';
import { ApiResponse } from '../types';

export interface BackendNotification {
  _id: string;
  id?: string;
  title: string;
  message: string;
  type?: 'system' | 'course' | 'assignment' | 'certificate' | 'subscription' | string;
  isRead?: boolean;
  actionUrl?: string;
  metadata?: {
    event?: string;
    targetScreen?: string;
    course?: string;
    courseTitle?: string;
    courseSlug?: string;
    certificate?: string;
    reminderDate?: string;
    [key: string]: any;
  };
  createdAt?: string;
  readAt?: string | null;
}

export interface NotificationsResponse extends ApiResponse<BackendNotification[]> {
  unreadCount?: number;
}

export const notificationApi = {
  getMyNotifications: async (params?: {
    type?: string;
    isRead?: boolean;
    limit?: number;
  }): Promise<NotificationsResponse> => {
    const response = await apiClient.get<NotificationsResponse>('/auth/notifications/my', {
      params,
      timeout: 10000,
    });
    return response.data;
  },

  markAsRead: async (id: string): Promise<ApiResponse<BackendNotification>> => {
    const response = await apiClient.patch<ApiResponse<BackendNotification>>(
      `/auth/notifications/my/${encodeURIComponent(id)}/read`,
      undefined,
      { timeout: 10000 }
    );
    return response.data;
  },

  markAllAsRead: async (): Promise<ApiResponse<{ modifiedCount: number }>> => {
    const response = await apiClient.patch<ApiResponse<{ modifiedCount: number }>>(
      '/auth/notifications/my/read-all',
      undefined,
      { timeout: 10000 }
    );
    return response.data;
  },
};
