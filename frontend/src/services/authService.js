import api from './api'

export const authService = {
  login: (credentials) => api.post('/auth/login', credentials),
  register: (data) => api.post('/auth/register', data),
  getProfile: () => api.get('/auth/me'),
  updateProfile: (data) => api.put('/auth/profile', data),
  changePassword: (data) => api.put('/auth/change-password', data),
  uploadAvatar: (formData) => api.put('/auth/avatar', formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  }),
  forgotPassword: (email) => api.post('/auth/forgot-password', { email }),
  resetPassword: (resetToken, password) => api.put(`/auth/reset-password/${resetToken}`, { password }),
  logout: () => api.post('/auth/logout'),

  // OTP Verification & Resend
  verifyOtp: (data) => api.post('/auth/verify-otp', data),
  resendOtp: (data) => api.post('/auth/resend-otp', data),

  // Admin Registration Workflows
  getPendingRegistrations: () => api.get('/auth/admin/pending-registrations'),
  approveRegistration: (id) => api.post(`/auth/admin/approve-registration/${id}`),
  rejectRegistration: (id, reason) => api.post(`/auth/admin/reject-registration/${id}`, { reason }),

  // Admin Dashboard — Real Data
  getAdminStats: () => api.get('/auth/admin/stats'),
  getAllUsers: () => api.get('/auth/admin/all-users'),
  getUserActivity: (userId) => api.get(`/auth/admin/user-activity/${userId}`),
  getLiveActivity: () => api.get('/auth/admin/live-activity')
}
