const jwt = require('jsonwebtoken');
const User = require('../models/User');

// Protect routes
exports.protect = async (req, res, next) => {
  let token;
  const requestId = req.headers['x-request-id'];

  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    token = req.headers.authorization.split(' ')[1];
  } else if (req.cookies && req.cookies.token) {
    token = req.cookies.token;
  } else if (req.query && req.query.token) {
    token = req.query.token;
  }

  if (!token) {
    return res.status(401).json({ success: false, message: 'Not authorized to access this route', requestId });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id);

    if (!user || !user.isActive || user.status === 'REJECTED' || user.status === 'PENDING_ADMIN_APPROVAL' || user.status === 'APPROVED_OTP_PENDING') {
      return res.status(401).json({ success: false, message: 'User is inactive, pending approval, or pending verification', requestId });
    }

    if (!user.organizationId) {
      user.organizationId = decoded.organizationId || 'default_org';
    }

    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ success: false, message: 'Not authorized to access this route', requestId });
  }
};

exports.authorize = (...roles) => {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `User role ${req.user.role} is not authorized to access this route`,
        requestId: req.headers['x-request-id']
      });
    }
    next();
  };
};
