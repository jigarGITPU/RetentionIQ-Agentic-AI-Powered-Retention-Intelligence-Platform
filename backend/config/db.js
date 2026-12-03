/**
 * MongoDB Connection — Production-Hardened
 * =========================================
 * - Validates MONGODB_URI presence before connecting
 * - Registers reconnection event handlers
 * - Logs connection state transitions with timestamps
 * - Does not crash the process on connection loss (MongoDB driver handles reconnect)
 */
const mongoose = require('mongoose');

const connectDB = async () => {
  const uri = process.env.MONGODB_URI;

  if (!uri) {
    console.error('[DB] MONGODB_URI is not defined. Cannot connect to database.');
    process.exit(1);
  }

  try {
    const conn = await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 30000,
      socketTimeoutMS: 45000,
      connectTimeoutMS: 30000,
      maxPoolSize: 10,
      minPoolSize: 2,
      heartbeatFrequencyMS: 10000
    });

    console.log(`[DB] MongoDB connected: ${conn.connection.host} [${conn.connection.name}]`);
  } catch (err) {
    console.error(`[DB] Initial connection failed: ${err.message}`);
    console.error('[DB] Retrying on next attempt via event system...');
    // Do not exit — let the reconnect logic handle it for short blips
    // But for a hard initial failure in production, exit after a delay
    setTimeout(() => {
      console.error('[DB] Could not connect to MongoDB. Exiting.');
      process.exit(1);
    }, 10000);
  }
};

// ── Connection event listeners ────────────────────────────────────────────────
mongoose.connection.on('connected', () => {
  console.log(`[DB] Mongoose connected at ${new Date().toISOString()}`);
});

mongoose.connection.on('disconnected', () => {
  console.warn(`[DB] Mongoose disconnected at ${new Date().toISOString()} — driver will attempt reconnect`);
});

mongoose.connection.on('reconnected', () => {
  console.log(`[DB] Mongoose reconnected at ${new Date().toISOString()}`);
});

mongoose.connection.on('error', (err) => {
  console.error(`[DB] Mongoose connection error: ${err.message}`);
});

module.exports = connectDB;
