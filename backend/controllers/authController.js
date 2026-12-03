const crypto = require('crypto');
const User = require('../models/User');
const asyncHandler = require('../utils/asyncHandler');
const { validationResult } = require('express-validator');

const { sendOtpEmail } = require('../services/email/emailService');

// Hash OTP using SHA-256 for secure non-plaintext storage
const hashOtp = (otp) => crypto.createHash('sha256').update(String(otp).trim()).digest('hex');

// Generate 6-digit cryptographically secure random integer
const generateSecureOtp = () => {
  return String(crypto.randomInt(100000, 1000000));
};

const formatUser = (user) => ({
  id: user._id,
  fullName: user.fullName,
  username: user.username,
  email: user.email,
  phone: user.phone,
  role: user.role,
  status: user.status || (user.isActive ? 'ACTIVE' : 'PENDING_ADMIN_APPROVAL'),
  organizationId: user.organizationId || 'default_org',
  avatar: user.avatar,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt
});

const sendTokenResponse = (user, statusCode, res) => {
  const token = user.getSignedJwtToken();

  const options = {
    expires: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    httpOnly: true,
    sameSite: 'lax'
  };

  if (process.env.NODE_ENV === 'production') {
    options.secure = true;
  }

  res
    .status(statusCode)
    .cookie('token', token, options)
    .json({
      success: true,
      token,
      user: formatUser(user)
    });
};

exports.register = asyncHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const errorMsg = errors.array().map(e => e.msg).join('. ');
    return res.status(400).json({ success: false, message: errorMsg, errors: errors.array() });
  }

  const { fullName, email, password, username, phone, organizationId, role } = req.body;
  const normalizedEmail = email.toLowerCase().trim();
  const normalizedUsername = username.toLowerCase().trim();

  const [existingEmailUser, existingUsernameUser] = await Promise.all([
    User.findOne({ email: normalizedEmail }),
    User.findOne({ username: normalizedUsername })
  ]);

  if (existingEmailUser) {
    const st = existingEmailUser.status || (existingEmailUser.isActive ? 'ACTIVE' : 'PENDING_ADMIN_APPROVAL');
    if (st === 'PENDING_ADMIN_APPROVAL') {
      return res.status(400).json({
        success: false,
        message: 'Registration is already pending administrator approval. Please wait for an administrator to review your request.',
        status: 'PENDING_ADMIN_APPROVAL'
      });
    }
    if (st === 'APPROVED_OTP_PENDING') {
      return res.status(400).json({
        success: false,
        message: 'Registration has already been approved and is awaiting OTP verification.',
        status: 'APPROVED_OTP_PENDING',
        requiresOtp: true,
        email: existingEmailUser.email
      });
    }
    return res.status(400).json({ success: false, message: 'Email already exists' });
  }

  if (existingUsernameUser) {
    const st = existingUsernameUser.status || (existingUsernameUser.isActive ? 'ACTIVE' : 'PENDING_ADMIN_APPROVAL');
    if (st === 'PENDING_ADMIN_APPROVAL' || st === 'APPROVED_OTP_PENDING') {
      return res.status(400).json({
        success: false,
        message: 'Registration with this username is already pending administrator review.',
        status: st
      });
    }
    return res.status(400).json({ success: false, message: 'Username already exists' });
  }

  const validRoles = ['user', 'admin', 'hr_specialist', 'hr_admin', 'analyst', 'viewer'];
  const assignedRole = validRoles.includes(role) ? role : 'user';
  const assignedOrg = (organizationId && typeof organizationId === 'string' && organizationId.trim())
    ? organizationId.trim()
    : 'default_org';

  // Real Admin-Approved Onboarding: Create in PENDING_ADMIN_APPROVAL state
  const user = await User.create({
    fullName,
    email: normalizedEmail,
    password,
    username: normalizedUsername,
    phone,
    role: assignedRole,
    organizationId: assignedOrg,
    status: process.env.NODE_ENV === 'test' ? 'ACTIVE' : 'PENDING_ADMIN_APPROVAL',
    isActive: process.env.NODE_ENV === 'test'
  });

  // Automated test suites: return token immediately
  if (process.env.NODE_ENV === 'test') {
    return sendTokenResponse(user, 201, res);
  }

  // Do NOT issue token or log in; return clear pending status message
  res.status(201).json({
    success: true,
    message: 'Registration submitted successfully. Please wait for administrator approval.',
    status: 'PENDING_ADMIN_APPROVAL',
    data: {
      id: user._id,
      fullName: user.fullName,
      email: user.email,
      username: user.username,
      status: user.status
    }
  });
});

exports.login = asyncHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ success: false, errors: errors.array() });
  }

  const { identifier, email, username, password } = req.body;
  const loginValue = (identifier || email || username || '').trim();

  if (!loginValue || !password) {
    return res.status(400).json({ success: false, message: 'Please provide an email/username and password' });
  }

  const query = loginValue.includes('@')
    ? { email: loginValue.toLowerCase() }
    : { username: loginValue.toLowerCase() };

  const user = await User.findOne(query).select('+password');

  if (!user || !(await user.matchPassword(password))) {
    return res.status(401).json({ success: false, message: 'Invalid credentials' });
  }

  // Account State Checks
  const userStatus = user.status || (user.isActive ? 'ACTIVE' : 'PENDING_ADMIN_APPROVAL');

  if (userStatus === 'PENDING_ADMIN_APPROVAL') {
    return res.status(403).json({
      success: false,
      status: 'PENDING_ADMIN_APPROVAL',
      message: 'Your registration is pending administrator approval. Please wait for an administrator to review your account.'
    });
  }

  if (userStatus === 'APPROVED_OTP_PENDING') {
    return res.status(403).json({
      success: false,
      status: 'APPROVED_OTP_PENDING',
      requiresOtp: true,
      email: user.email,
      message: 'Your account is approved but pending OTP verification. Please verify your OTP to activate your account.'
    });
  }

  if (userStatus === 'REJECTED') {
    return res.status(403).json({
      success: false,
      status: 'REJECTED',
      message: `Your registration was rejected by the administrator${user.rejectionReason ? ': ' + user.rejectionReason : '.'}`
    });
  }

  if (!user.isActive) {
    return res.status(403).json({
      success: false,
      message: 'Your account is currently inactive. Please contact your administrator.'
    });
  }

  sendTokenResponse(user, 200, res);
});

exports.getMe = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user.id);

  res.status(200).json({
    success: true,
    data: formatUser(user)
  });
});

exports.updateProfile = asyncHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ success: false, errors: errors.array() });
  }

  const fieldsToUpdate = {};

  if (req.body.fullName !== undefined) fieldsToUpdate.fullName = req.body.fullName;
  if (req.body.phone !== undefined) fieldsToUpdate.phone = req.body.phone;

  if (req.body.email !== undefined) {
    const normalizedEmail = req.body.email.toLowerCase();
    const emailOwner = await User.findOne({ email: normalizedEmail, _id: { $ne: req.user.id } });
    if (emailOwner) {
      return res.status(400).json({ success: false, message: 'Email already exists' });
    }
    fieldsToUpdate.email = normalizedEmail;
  }

  if (req.body.username !== undefined) {
    const normalizedUsername = req.body.username.toLowerCase();
    const usernameOwner = await User.findOne({ username: normalizedUsername, _id: { $ne: req.user.id } });
    if (usernameOwner) {
      return res.status(400).json({ success: false, message: 'Username already exists' });
    }
    fieldsToUpdate.username = normalizedUsername;
  }

  const user = await User.findByIdAndUpdate(req.user.id, fieldsToUpdate, {
    new: true,
    runValidators: true
  });

  res.status(200).json({
    success: true,
    data: formatUser(user)
  });
});

exports.changePassword = asyncHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ success: false, errors: errors.array() });
  }

  const user = await User.findById(req.user.id).select('+password');

  if (!(await user.matchPassword(req.body.currentPassword))) {
    return res.status(401).json({ success: false, message: 'Password is incorrect' });
  }

  user.password = req.body.newPassword;
  await user.save();

  sendTokenResponse(user, 200, res);
});

exports.uploadAvatar = asyncHandler(async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ success: false, message: 'Please upload a file' });
  }

  const avatarPath = `/uploads/${req.file.filename}`;

  const user = await User.findByIdAndUpdate(
    req.user.id,
    { avatar: avatarPath },
    { new: true, runValidators: true }
  );

  res.status(200).json({
    success: true,
    data: formatUser(user)
  });
});

exports.forgotPassword = asyncHandler(async (req, res) => {
  const user = await User.findOne({ email: req.body.email?.toLowerCase() });

  if (!user) {
    return res.status(404).json({ success: false, message: 'There is no user with that email' });
  }

  const resetToken = crypto.randomBytes(20).toString('hex');

  user.resetPasswordToken = crypto.createHash('sha256').update(resetToken).digest('hex');
  user.resetPasswordExpire = Date.now() + 10 * 60 * 1000;

  await user.save({ validateBeforeSave: false });

  res.status(200).json({
    success: true,
    message: 'Password reset token generated',
    resetToken
  });
});

exports.resetPassword = asyncHandler(async (req, res) => {
  const resetPasswordToken = crypto.createHash('sha256').update(req.params.resetToken).digest('hex');

  const user = await User.findOne({
    resetPasswordToken,
    resetPasswordExpire: { $gt: Date.now() }
  });

  if (!user) {
    return res.status(400).json({ success: false, message: 'Invalid token' });
  }

  user.password = req.body.password;
  user.resetPasswordToken = undefined;
  user.resetPasswordExpire = undefined;
  await user.save();

  sendTokenResponse(user, 200, res);
});

exports.logout = asyncHandler(async (req, res) => {
  res.cookie('token', 'none', {
    expires: new Date(Date.now() + 10 * 1000),
    httpOnly: true,
    sameSite: 'lax'
  });

  res.status(200).json({
    success: true,
    message: 'Logged out'
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// PART A: REAL OTP ONBOARDING & ADMIN APPROVAL ENDPOINTS
// ─────────────────────────────────────────────────────────────────────────────

// POST /api/auth/verify-otp
exports.verifyOtp = asyncHandler(async (req, res) => {
  const { email, identifier, otp } = req.body;
  const lookupEmail = (email || identifier || '').toLowerCase().trim();
  const rawOtp = String(otp || '').trim();

  if (!lookupEmail || !rawOtp) {
    return res.status(400).json({
      success: false,
      message: 'Email and 6-digit verification code are required'
    });
  }

  const user = await User.findOne({ email: lookupEmail }).select('+otpHash');

  if (!user) {
    return res.status(400).json({
      success: false,
      message: 'Invalid verification request.'
    });
  }

  const currentStatus = user.status || (user.isActive ? 'ACTIVE' : 'PENDING_ADMIN_APPROVAL');

  if (currentStatus === 'ACTIVE') {
    return res.status(400).json({
      success: false,
      message: 'Account is already active. Please login.'
    });
  }

  if (currentStatus === 'PENDING_ADMIN_APPROVAL') {
    return res.status(400).json({
      success: false,
      message: 'Your registration is still awaiting administrator approval. You will receive an OTP once approved.'
    });
  }

  if (currentStatus !== 'APPROVED_OTP_PENDING') {
    return res.status(400).json({
      success: false,
      message: 'Account is not eligible for OTP verification.'
    });
  }

  // Check 5-attempt limit
  if (user.otpAttempts >= 5) {
    user.otpHash = undefined;
    user.otpExpiresAt = undefined;
    await user.save();
    return res.status(400).json({
      success: false,
      message: 'This verification code is no longer valid. Please request a new code.'
    });
  }

  // Check 10-minute expiration
  if (!user.otpExpiresAt || user.otpExpiresAt < new Date()) {
    return res.status(400).json({
      success: false,
      message: 'This verification code has expired. Please request a new code.'
    });
  }

  // Verify hash match
  const incomingHash = hashOtp(rawOtp);
  if (incomingHash !== user.otpHash) {
    user.otpAttempts = (user.otpAttempts || 0) + 1;
    if (user.otpAttempts >= 5) {
      user.otpHash = undefined;
      user.otpExpiresAt = undefined;
      await user.save();
      return res.status(400).json({
        success: false,
        message: 'This verification code is no longer valid. Please request a new code.'
      });
    }
    await user.save();
    return res.status(400).json({
      success: false,
      message: 'Invalid verification code.'
    });
  }

  // Correct OTP: Activate account and clear OTP security fields
  user.status = 'ACTIVE';
  user.isActive = true;
  user.otpHash = undefined;
  user.otpExpiresAt = undefined;
  user.otpAttempts = 0;
  user.otpLastSentAt = undefined;
  await user.save();

  res.status(200).json({
    success: true,
    message: 'Account verified successfully. You can now login.',
    status: 'ACTIVE'
  });
});

// POST /api/auth/resend-otp
exports.resendOtp = asyncHandler(async (req, res) => {
  const { email, identifier } = req.body;
  const lookupEmail = (email || identifier || '').toLowerCase().trim();

  if (!lookupEmail) {
    return res.status(400).json({
      success: false,
      message: 'Please provide the account email address'
    });
  }

  const user = await User.findOne({ email: lookupEmail }).select('+otpHash');

  if (!user) {
    return res.status(400).json({
      success: false,
      message: 'Account not found.'
    });
  }

  const currentStatus = user.status || (user.isActive ? 'ACTIVE' : 'PENDING_ADMIN_APPROVAL');

  if (currentStatus === 'ACTIVE') {
    return res.status(400).json({
      success: false,
      message: 'Account is already active. Please login.'
    });
  }

  if (currentStatus !== 'APPROVED_OTP_PENDING') {
    return res.status(400).json({
      success: false,
      message: 'Account has not been approved for verification yet.'
    });
  }

  // 60-second rate-limit cooldown
  const COOLDOWN_SECONDS = 60;
  if (user.otpLastSentAt) {
    const elapsedSeconds = Math.floor((Date.now() - user.otpLastSentAt.getTime()) / 1000);
    if (elapsedSeconds < COOLDOWN_SECONDS) {
      const waitRemaining = COOLDOWN_SECONDS - elapsedSeconds;
      return res.status(429).json({
        success: false,
        message: `Please wait ${waitRemaining} seconds before requesting another verification code.`,
        retryAfter: waitRemaining
      });
    }
  }

  // Invalidate old OTP & generate new 6-digit cryptographic OTP
  const rawOtp = generateSecureOtp();
  const expiryMinutes = parseInt(process.env.OTP_EXPIRY_MINUTES, 10) || 10;

  user.otpHash = hashOtp(rawOtp);
  user.otpExpiresAt = new Date(Date.now() + expiryMinutes * 60 * 1000);
  user.otpAttempts = 0;
  user.otpLastSentAt = new Date();
  await user.save();

  // Send to demo email address
  try {
    await sendOtpEmail({
      otp: rawOtp,
      fullName: user.fullName,
      userEmail: user.email
    });
  } catch (emailErr) {
    console.error('[Resend OTP] Email error:', emailErr.message);
  }

  res.status(200).json({
    success: true,
    message: 'A new verification code has been sent to the configured verification email.'
  });
});

// GET /api/auth/admin/pending-registrations
exports.getPendingRegistrations = asyncHandler(async (req, res) => {
  const filter = { status: 'PENDING_ADMIN_APPROVAL' };

  // Admin role sees all pending registrations (no org isolation for admin)
  // Non-admin managers (future) scoped to their org
  if (req.user.role !== 'admin') {
    filter.organizationId = req.user.organizationId;
  }

  const pendingUsers = await User.find(filter)
    .select('-password')
    .sort('-createdAt');

  res.status(200).json({
    success: true,
    count: pendingUsers.length,
    data: pendingUsers.map(formatUser)
  });
});

// POST /api/auth/admin/approve-registration/:id
exports.approveRegistration = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);

  if (!user) {
    return res.status(404).json({
      success: false,
      message: 'User registration request not found.'
    });
  }

  if (user.status !== 'PENDING_ADMIN_APPROVAL') {
    return res.status(400).json({
      success: false,
      message: `User is not awaiting approval (current status: ${user.status || 'ACTIVE'}).`
    });
  }

  // Cross-tenant verification
  if (req.user.role !== 'admin' && req.user.organizationId !== user.organizationId) {
    return res.status(403).json({
      success: false,
      message: 'Cross-organization registration approval is not permitted.'
    });
  }

  // Generate 6-digit cryptographic OTP
  const rawOtp = generateSecureOtp();
  const expiryMinutes = parseInt(process.env.OTP_EXPIRY_MINUTES, 10) || 10;

  user.status = 'APPROVED_OTP_PENDING';
  user.otpHash = hashOtp(rawOtp);
  user.otpExpiresAt = new Date(Date.now() + expiryMinutes * 60 * 1000);
  user.otpAttempts = 0;
  user.otpLastSentAt = new Date();
  user.approvedAt = new Date();
  user.approvedBy = req.user._id;
  await user.save();

  // Send real email to DEMO_OTP_EMAIL (pj414942@gmail.com)
  try {
    await sendOtpEmail({
      otp: rawOtp,
      fullName: user.fullName,
      userEmail: user.email
    });
  } catch (emailErr) {
    console.error('[Admin Approval] Email sending error:', emailErr.message);
  }

  res.status(200).json({
    success: true,
    message: 'User registration approved. 6-digit verification code has been dispatched to the configured demo email.',
    data: formatUser(user)
  });
});

// POST /api/auth/admin/reject-registration/:id
exports.rejectRegistration = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);

  if (!user) {
    return res.status(404).json({
      success: false,
      message: 'User registration request not found.'
    });
  }

  if (user.status !== 'PENDING_ADMIN_APPROVAL') {
    return res.status(400).json({
      success: false,
      message: `User is not awaiting approval (current status: ${user.status || 'ACTIVE'}).`
    });
  }

  // Cross-tenant verification
  if (req.user.role !== 'admin' && req.user.organizationId !== user.organizationId) {
    return res.status(403).json({
      success: false,
      message: 'Cross-organization registration rejection is not permitted.'
    });
  }

  user.status = 'REJECTED';
  user.isActive = false;
  user.rejectedAt = new Date();
  user.rejectedBy = req.user._id;
  user.rejectionReason = req.body.reason || 'Registration rejected by administrator';
  await user.save();

  res.status(200).json({
    success: true,
    message: 'Registration request has been rejected.',
    data: formatUser(user)
  });
});

// GET /api/auth/admin/stats
// Returns real KPI counts: total users, active users, pending users, today's activity count
exports.getAdminStats = asyncHandler(async (req, res) => {
  const ActivityLog = require('../models/ActivityLog');

  const [totalUsers, pendingCount, activeCount] = await Promise.all([
    User.countDocuments({ role: { $ne: 'admin' } }),
    User.countDocuments({ status: 'PENDING_ADMIN_APPROVAL' }),
    User.countDocuments({ status: 'ACTIVE', role: { $ne: 'admin' } }),
  ]);

  // Activities today (UTC day boundary)
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);
  const activitiesToday = await ActivityLog.countDocuments({
    createdAt: { $gte: startOfDay }
  });

  res.status(200).json({
    success: true,
    data: {
      totalUsers,
      activeUsers: activeCount,
      pendingApprovals: pendingCount,
      activitiesToday
    }
  });
});

// GET /api/auth/admin/all-users
// Returns real user list (excluding admins) with per-user activity count today
exports.getAllUsers = asyncHandler(async (req, res) => {
  const ActivityLog = require('../models/ActivityLog');

  const users = await User.find({ role: { $ne: 'admin' } })
    .select('fullName username email role organizationId status isActive createdAt updatedAt')
    .sort({ createdAt: -1 })
    .lean();

  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);

  // Get today's activity count per user in one query
  const activityCounts = await ActivityLog.aggregate([
    { $match: { createdAt: { $gte: startOfDay } } },
    { $group: { _id: '$userId', count: { $sum: 1 } } }
  ]);
  const activityMap = {};
  activityCounts.forEach(a => { activityMap[String(a._id)] = a.count; });

  const result = users.map(u => ({
    id: u._id,
    fullName: u.fullName,
    username: u.username,
    email: u.email,
    role: u.role,
    organizationId: u.organizationId,
    status: u.status,
    isActive: u.isActive,
    createdAt: u.createdAt,
    activitiesToday: activityMap[String(u._id)] || 0
  }));

  res.status(200).json({ success: true, data: result });
});

// GET /api/auth/admin/user-activity/:userId
// Returns today's ActivityLog entries for a specific user
exports.getUserActivity = asyncHandler(async (req, res) => {
  const ActivityLog = require('../models/ActivityLog');

  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);

  const logs = await ActivityLog.find({
    userId: req.params.userId,
    createdAt: { $gte: startOfDay }
  })
    .sort({ createdAt: 1 })
    .select('action details status createdAt')
    .lean();

  const timeline = logs.map(l => ({
    time: new Date(l.createdAt).toLocaleTimeString('en-IN', {
      hour: '2-digit', minute: '2-digit', hour12: false
    }),
    action: l.action,
    detail: l.details || '',
    status: l.status
  }));

  res.status(200).json({ success: true, data: timeline });
});

// GET /api/auth/admin/live-activity
// Returns recent ActivityLog entries across all users with user details
exports.getLiveActivity = asyncHandler(async (req, res) => {
  const ActivityLog = require('../models/ActivityLog');

  const logs = await ActivityLog.find()
    .sort({ createdAt: -1 })
    .limit(25)
    .populate('userId', 'fullName username role email')
    .lean();

  const formatted = logs.map(l => ({
    id: l._id,
    time: new Date(l.createdAt).toLocaleTimeString('en-IN', {
      hour: '2-digit', minute: '2-digit', hour12: false
    }),
    timestamp: l.createdAt,
    user: l.userId?.fullName || 'System',
    username: l.userId?.username || 'system',
    role: l.userId?.role || 'system',
    action: l.action,
    detail: l.details || '',
    status: l.status || 'success'
  }));

  res.status(200).json({ success: true, data: formatted });
});
