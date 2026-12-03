const express = require('express');
const {
  register,
  login,
  getMe,
  updateProfile,
  changePassword,
  uploadAvatar,
  forgotPassword,
  resetPassword,
  logout,
  verifyOtp,
  resendOtp,
  getPendingRegistrations,
  approveRegistration,
  rejectRegistration,
  getAdminStats,
  getAllUsers,
  getUserActivity,
  getLiveActivity
} = require('../controllers/authController');

const {
  registerValidation,
  loginValidation,
  updateProfileValidation,
  changePasswordValidation
} = require('../utils/validators');

const { protect, authorize } = require('../middleware/auth');
const { uploadAvatar: avatarUploadMiddleware } = require('../middleware/upload');

const router = express.Router();

router.post('/register', registerValidation, register);
router.post('/login', loginValidation, login);
router.post('/logout', logout);
router.get('/me', protect, getMe);
router.put('/profile', protect, updateProfileValidation, updateProfile);
router.put('/change-password', protect, changePasswordValidation, changePassword);
router.put('/avatar', protect, avatarUploadMiddleware.single('avatar'), uploadAvatar);
router.post('/forgot-password', forgotPassword);
router.put('/reset-password/:resetToken', resetPassword);

// OTP Verification & Resend
router.post('/verify-otp', verifyOtp);
router.post('/resend-otp', resendOtp);

// Admin Registration Approval Workflows
router.get('/admin/pending-registrations', protect, authorize('admin'), getPendingRegistrations);
router.post('/admin/approve-registration/:id', protect, authorize('admin'), approveRegistration);
router.post('/admin/reject-registration/:id', protect, authorize('admin'), rejectRegistration);

// Admin Dashboard — Real Stats & User Data
router.get('/admin/stats', protect, authorize('admin'), getAdminStats);
router.get('/admin/all-users', protect, authorize('admin'), getAllUsers);
router.get('/admin/user-activity/:userId', protect, authorize('admin'), getUserActivity);
router.get('/admin/live-activity', protect, authorize('admin'), getLiveActivity);

module.exports = router;
